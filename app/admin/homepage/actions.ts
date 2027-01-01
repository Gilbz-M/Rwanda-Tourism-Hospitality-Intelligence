"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { inngest } from "@/lib/inngest/client";
import {
  detectHomepageImageMime,
  sanitizeHomepageImage,
  validateHomepageUploadBatch,
} from "@/lib/homepage-images/upload-validation.mjs";
import { inspectHomepageImageReadiness } from "@/lib/homepage-images/readiness";
import type { HomepageUploadActionState } from "@/lib/homepage-images/types";

const bucketName = "homepage-images";
const validSectors = new Set(["tourism", "hospitality", "aviation"]);
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function writeImageEvent(admin: ReturnType<typeof createAdminClient>, event: {
  image_id?: string; attempt_id?: string; event_type: string; actor_id?: string; details?: Record<string, unknown>;
}) {
  const { error } = await admin.from("homepage_image_events").insert({ ...event, details: event.details ?? {} });
  if (error) console.error("[HOMEPAGE IMAGES] Could not write an image workflow event.", { eventType: event.event_type, code: error.code });
}

async function supersedeAttempt(
  admin: ReturnType<typeof createAdminClient>,
  attemptId: string | null,
  errorCode: string,
) {
  if (!attemptId) return;
  const { error } = await admin.from("homepage_image_classification_attempts")
    .update({
      status: "superseded",
      finished_at: new Date().toISOString(),
      error_code: errorCode,
    })
    .eq("attempt_id", attemptId)
    .in("status", ["queued", "processing"]);
  if (error) showActionError("The active classification attempt could not be safely stopped.");
}

async function isActiveSector(admin: ReturnType<typeof createAdminClient>, sector: string) {
  const { data, error } = await admin.from("homepage_image_sectors")
    .select("sector").eq("sector", sector).eq("is_active", true).maybeSingle();
  if (error) showActionError("Homepage sector configuration could not be checked.");
  return Boolean(data);
}

async function requireHomepageAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (error || profile?.role !== "admin") {
    redirect("/login");
  }

  return { user, admin: createAdminClient() };
}

function formString(formData: FormData, key: string): string {
  return String(formData.get(key) || "").trim();
}

function showActionError(message: string): never {
  redirect(`/admin/homepage?error=${encodeURIComponent(message.slice(0, 400))}`);
}

function assertImageId(value: string): string {
  if (!uuidPattern.test(value)) {
    showActionError("A valid homepage image ID is required.");
  }
  return value;
}

function safeFilename(filename: string): string {
  const leaf = filename.split(/[\\/]/).pop() || "homepage-image";
  return leaf.replace(/[\u0000-\u001f\u007f]/g, "_").slice(0, 180);
}

export async function uploadHomepageImages(
  previousState: HomepageUploadActionState,
  formData: FormData,
): Promise<HomepageUploadActionState> {
  void previousState;
  const { user, admin } = await requireHomepageAdmin();
  const selectedSector = formString(formData, "sector");
  if (selectedSector && !validSectors.has(selectedSector)) {
    return { submitted: true, message: "Choose a valid homepage sector or select automatic classification.", items: [] };
  }
  if (formString(formData, "rights_confirmed") !== "yes") {
    return { submitted: true, message: "Confirm that you have the rights or permission to use every selected photograph.", items: [] };
  }
  if (selectedSector && !(await isActiveSector(admin, selectedSector))) {
    return { submitted: true, message: "The selected tourism sector is inactive. Choose an active sector.", items: [] };
  }
  let readiness;
  try {
    readiness = await inspectHomepageImageReadiness(admin);
  } catch {
    return {
      submitted: true,
      message: "Storage readiness could not be verified. No photographs were uploaded.",
      items: [],
    };
  }
  if (!readiness.ready) {
    const blocking = readiness.checks
      .filter((check) => check.status !== "ready")
      .map((check) => check.label);
    return {
      submitted: true,
      message: `Uploads are disabled until these requirements are verified: ${blocking.join(", ")}.`,
      items: [],
    };
  }
  const files = formData.getAll("images").filter((entry): entry is File => entry instanceof File && entry.size > 0);

  let validatedFiles: Array<{ file: File; mimeType: "image/jpeg" | "image/png" | "image/webp" }>;
  try {
    validateHomepageUploadBatch(files.length, files.reduce((total, file) => total + file.size, 0));
    validatedFiles = await Promise.all(
      files.map(async (file) => ({
        file,
        mimeType: detectHomepageImageMime(
          new Uint8Array(await file.slice(0, 12).arrayBuffer()),
          file.type,
          file.size,
        ) as "image/jpeg" | "image/png" | "image/webp",
      }))
    );
  } catch (error) {
    return {
      submitted: true,
      message: error instanceof Error ? error.message : "The image upload did not pass validation.",
      items: [],
    };
  }
  const items: HomepageUploadActionState["items"] = [];

  for (const { file, mimeType } of validatedFiles) {
    const imageId = crypto.randomUUID();
    const attemptId = selectedSector ? null : crypto.randomUUID();
    const extension = mimeType === "image/jpeg" ? "jpg" : mimeType.slice("image/".length);
    const storagePath = `homepage/${imageId}.${extension}`;
    const title = safeFilename(file.name).replace(/\.[^.]+$/, "").slice(0, 180) || "Homepage image";
    try {
      const sanitized = await sanitizeHomepageImage(new Uint8Array(await file.arrayBuffer()), mimeType);
      const { error: uploadError } = await admin.storage.from(bucketName).upload(storagePath, sanitized.bytes, {
        contentType: mimeType, cacheControl: "60", upsert: false,
      });
      if (uploadError) {
        const { error: cleanupError } = await admin.storage.from(bucketName).remove([storagePath]);
        if (cleanupError) {
          await writeImageEvent(admin, {
            image_id: imageId,
            event_type: "orphan_storage_cleanup_pending",
            actor_id: user.id,
            details: { storage_path: storagePath, reason: "upload_error", error_code: cleanupError.name },
          });
        }
        throw new Error("The private Storage upload failed; no public image was created.");
      }

      const { error: insertError } = await admin.from("homepage_images").insert({
        id: imageId,
        storage_path: storagePath,
        original_filename: safeFilename(file.name),
        title,
        mime_type: mimeType,
        file_size_bytes: sanitized.bytes.length,
        sector: selectedSector || null,
        classification_method: selectedSector ? "manual" : null,
        classification_reasoning: selectedSector ? "Sector assigned manually by an administrator during upload." : null,
        classification_status: selectedSector ? "classified" : "uploaded",
        classified_at: selectedSector ? new Date().toISOString() : null,
        is_enabled: false,
        usage_rights_confirmed: true,
        usage_rights_confirmed_at: new Date().toISOString(),
        usage_rights_confirmed_by: user.id,
        classification_attempt_id: attemptId,
        created_by: user.id,
      });
      if (insertError) {
        const { error: cleanupError } = await admin.storage.from(bucketName).remove([storagePath]);
        if (cleanupError) {
          await writeImageEvent(admin, {
            image_id: imageId,
            event_type: "orphan_storage_cleanup_pending",
            actor_id: user.id,
            details: { storage_path: storagePath, reason: "metadata_insert_failed", error_code: cleanupError.name },
          });
        }
        throw new Error(cleanupError
          ? "Image metadata could not be saved, and its private file is logged for cleanup."
          : "Image metadata could not be saved; its temporary private file was removed.");
      }
      if (attemptId) {
        const { error: attemptError } = await admin.from("homepage_image_classification_attempts").insert({
          attempt_id: attemptId, image_id: imageId, status: "queued", requested_by: user.id,
        });
        if (attemptError) {
          await admin.from("homepage_images").update({
            classification_status: "failed",
            classification_error: "The classification attempt could not be recorded. Retry from the image library.",
            updated_at: new Date().toISOString(),
          }).eq("id", imageId).eq("classification_attempt_id", attemptId);
          throw new Error("Stored privately, but classification could not be queued. Retry it from the image library.");
        }
        try {
          await inngest.send({
            id: `homepage-image-${attemptId}`,
            name: "homepage/image.uploaded",
            data: { imageId, attemptId },
          });
        } catch {
          await admin.from("homepage_image_classification_attempts").update({
            error_code: "dispatch_pending_recovery",
          }).eq("attempt_id", attemptId).eq("status", "queued");
        }
      }
      await writeImageEvent(admin, { image_id: imageId, attempt_id: attemptId || undefined,
        event_type: "image_uploaded", actor_id: user.id, details: { sector: selectedSector || null, sanitized: true } });
      items.push({
        fileName: safeFilename(file.name),
        status: "uploaded",
        message: selectedSector
          ? "Uploaded to private Storage and assigned to the selected sector. It remains hidden until an administrator enables it."
          : "Uploaded to private Storage. Classification is queued and will be recovered automatically if initial delivery fails.",
      });
    } catch (error) {
      console.error("[HOMEPAGE IMAGES] One batch item could not be completed.", {
        imageId, reason: error instanceof Error ? error.message.slice(0, 180) : "unknown_error",
      });
      items.push({
        fileName: safeFilename(file.name),
        status: "failed",
        message: error instanceof Error ? error.message : "This photograph could not be uploaded.",
      });
    }
  }

  const uploadedCount = items.filter((item) => item.status === "uploaded").length;
  const failedCount = items.length - uploadedCount;
  if (items.length) revalidatePath("/admin/homepage");
  if (!uploadedCount) {
    return {
      submitted: true,
      message: "No photographs completed upload. Review each result and try again.",
      items,
    };
  }

  revalidatePath("/");
  return {
    submitted: true,
    message: `${uploadedCount} photograph${uploadedCount === 1 ? "" : "s"} uploaded${failedCount ? `; ${failedCount} item${failedCount === 1 ? "" : "s"} failed` : ""}.`,
    items,
  };
}

export async function updateHomepageImageDetails(formData: FormData) {
  const { user, admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));
  const title = formString(formData, "title");
  const description = formString(formData, "description");
  const altText = formString(formData, "alt_text");
  const caption = formString(formData, "caption");

  if (!title || title.length > 180 || description.length > 1000 || !altText || altText.length > 300 || caption.length > 240) {
    showActionError("Enter a title (maximum 180), description (maximum 1,000), alt text (maximum 300), and caption (maximum 240) characters.");
  }

  const { data, error } = await admin
    .from("homepage_images")
    .update({
      title,
      description: description || null,
      alt_text: altText,
      caption: caption || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .neq("classification_status", "deleted")
    .select("id")
    .maybeSingle();

  if (error || !data) {
    showActionError(`Homepage image details could not be updated${error ? `: ${error.message}` : "."}`);
  }
  await writeImageEvent(admin, { image_id: id, event_type: "image_metadata_updated", actor_id: user.id,
    details: { fields: ["title", "description", "alt_text", "caption"] } });

  revalidatePath("/");
  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?updated=1");
}

export async function assignHomepageImageSector(formData: FormData) {
  const { user, admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));
  const sector = formString(formData, "sector");
  if (!validSectors.has(sector)) {
    showActionError("Choose Tourism, Hospitality or Aviation.");
  }
  if (!(await isActiveSector(admin, sector))) showActionError("That sector is inactive.");

  const { data: current, error: readError } = await admin.from("homepage_images")
    .select("classification_attempt_id,classification_status")
    .eq("id", id)
    .maybeSingle();
  if (readError || !current || current.classification_status === "deleted") {
    showActionError("Homepage image could not be found.");
  }
  let updateQuery = admin
    .from("homepage_images")
    .update({
      sector,
      classification_method: "manual",
      classification_reasoning: "Sector assigned manually by an administrator.",
      classification_confidence: null,
      classification_uncertain: false,
      classification_suitable: null,
      classification_privacy_flags: [],
      classification_safety_flags: [],
      classification_status: "classified",
      classification_error: null,
      is_enabled: false,
      classification_attempt_id: null,
      publication_method: null,
      publication_decision_at: new Date().toISOString(),
      publication_decision_by: user.id,
      publication_decision_reason: "Sector reassigned by an administrator; explicit safety review and enable action are required.",
      classified_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("classification_status", current.classification_status);
  updateQuery = current.classification_attempt_id
    ? updateQuery.eq("classification_attempt_id", current.classification_attempt_id)
    : updateQuery.is("classification_attempt_id", null);
  const { data, error } = await updateQuery.select("id").maybeSingle();

  if (error || !data) {
    showActionError(error
      ? `Homepage image sector could not be assigned: ${error.message}`
      : "Homepage image changed while the sector was being assigned. Refresh and retry.");
  }

  await supersedeAttempt(admin, current.classification_attempt_id, "administrator_assigned_sector");
  await writeImageEvent(admin, {
    image_id: id,
    attempt_id: current.classification_attempt_id || undefined,
    event_type: "sector_assigned_manually",
    actor_id: user.id,
    details: { sector },
  });

  revalidatePath("/");
  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?sector=updated");
}

export async function setHomepageImageEnabled(formData: FormData) {
  const { user, admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));
  const enabledValue = formString(formData, "enabled");
  if (enabledValue !== "true" && enabledValue !== "false") {
    showActionError("A valid homepage visibility value is required.");
  }
  const enabled = enabledValue === "true";

  const { data: current, error: readError } = await admin
    .from("homepage_images")
    .select("classification_status,sector,alt_text,storage_path,mime_type,usage_rights_confirmed,classification_suitable,classification_privacy_flags,classification_safety_flags,is_enabled")
    .eq("id", id)
    .maybeSingle();
  if (readError || !current) {
    showActionError("Homepage image could not be found.");
  }
  if (enabled && (current.classification_status !== "classified" || !current.sector)) {
    showActionError("Only successfully classified images can be enabled.");
  }
  if (enabled && !current.alt_text?.trim()) {
    showActionError("Add descriptive alternative text before enabling this image.");
  }
  if (!enabled) {
    const now = new Date().toISOString();
    const { data, error } = await admin.from("homepage_images")
      .update({
        is_enabled: false,
        publication_method: null,
        publication_decision_at: now,
        publication_decision_by: user.id,
        publication_decision_reason: "An administrator disabled public display; the image remains private.",
        updated_at: now,
      }).eq("id", id).select("id").maybeSingle();
    if (error || !data) showActionError("Homepage image could not be hidden.");
    await writeImageEvent(admin, {
      image_id: id,
      event_type: "image_disabled_manually",
      actor_id: user.id,
      details: { reason: "An administrator disabled public display." },
    });
    revalidatePath("/"); revalidatePath("/admin/homepage");
    redirect("/admin/homepage?visibility=updated");
  }
  if (!(await isActiveSector(admin, current.sector))) showActionError("The assigned sector is inactive, so this image cannot be public.");
  if (!current.usage_rights_confirmed && formString(formData, "rights_confirmed") !== "yes") {
    showActionError("Confirm that this image is licensed or otherwise permitted for public use.");
  }
  const { data: file, error: fileError } = await admin.storage.from(bucketName).download(current.storage_path);
  if (fileError || !file || file.type !== current.mime_type) showActionError("The private image file is unavailable or has a MIME mismatch.");
  try {
    await sanitizeHomepageImage(new Uint8Array(await file.arrayBuffer()), current.mime_type as "image/jpeg" | "image/png" | "image/webp");
  } catch {
    showActionError("The image file failed decoding and safety validation.");
  }
  const aiSafe = current.classification_suitable === true && current.classification_privacy_flags.length === 0 && current.classification_safety_flags.length === 0;
  const manualAttestation = formString(formData, "manual_safety_confirmed") === "yes" &&
    formString(formData, "manual_suitability_confirmed") === "yes";
  if (!aiSafe && !manualAttestation) {
    showActionError("Complete the administrator suitability and privacy/safety confirmations before enabling this image.");
  }
  const confirmedRights = current.usage_rights_confirmed || formString(formData, "rights_confirmed") === "yes";
  const decisionReason = aiSafe
    ? "Administrator explicitly enabled an image that passed AI suitability, privacy and safety checks."
    : "Administrator explicitly confirmed image suitability and no unresolved privacy or safety concerns.";

  const { data, error } = await admin
    .from("homepage_images")
    .update({ is_enabled: true, usage_rights_confirmed: confirmedRights,
      usage_rights_confirmed_at: current.usage_rights_confirmed ? undefined : new Date().toISOString(),
      usage_rights_confirmed_by: current.usage_rights_confirmed ? undefined : user.id,
      classification_suitable: true, classification_privacy_flags: [], classification_safety_flags: [],
      publication_method: "manual", publication_decision_at: new Date().toISOString(),
      publication_decision_by: user.id, publication_decision_reason: decisionReason,
      updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    showActionError(`Homepage image visibility could not be updated${error ? `: ${error.message}` : "."}`);
  }

  await writeImageEvent(admin, { image_id: id, event_type: "image_enabled_manually", actor_id: user.id,
    details: {
      sector: current.sector,
      reason: decisionReason,
      original_ai_suitability: current.classification_suitable,
      original_ai_privacy_flags: current.classification_privacy_flags ?? [],
      original_ai_safety_flags: current.classification_safety_flags ?? [],
      administrator_confirmed_suitability: formString(formData, "manual_suitability_confirmed") === "yes",
      administrator_confirmed_privacy_and_safety: formString(formData, "manual_safety_confirmed") === "yes",
      usage_rights_confirmed: confirmedRights,
    } });

  revalidatePath("/");
  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?visibility=updated");
}

export async function rejectHomepageImage(formData: FormData) {
  const { user, admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));
  const reason = formString(formData, "reason");
  if (!reason || reason.length > 500) {
    showActionError("Enter a rejection reason of no more than 500 characters.");
  }
  const { data: current, error: readError } = await admin.from("homepage_images")
    .select("classification_attempt_id,classification_status")
    .eq("id", id)
    .maybeSingle();
  if (readError || !current || current.classification_status === "deleted") {
    showActionError("Homepage image could not be found.");
  }
  const now = new Date().toISOString();
  let updateQuery = admin.from("homepage_images")
    .update({
      is_enabled: false,
      classification_status: ["uploaded", "processing"].includes(current.classification_status) ? "failed" : current.classification_status,
      classification_attempt_id: ["uploaded", "processing"].includes(current.classification_status) ? null : current.classification_attempt_id,
      classification_error: "Rejected by an administrator; the image remains private.",
      publication_method: null,
      publication_decision_at: now,
      publication_decision_by: user.id,
      publication_decision_reason: `Rejected by administrator: ${reason}`,
      updated_at: now,
    })
    .eq("id", id)
    .eq("classification_status", current.classification_status);
  updateQuery = current.classification_attempt_id
    ? updateQuery.eq("classification_attempt_id", current.classification_attempt_id)
    : updateQuery.is("classification_attempt_id", null);
  const { data, error } = await updateQuery.select("id").maybeSingle();
  if (error || !data) {
    showActionError(error
      ? `The homepage image could not be rejected: ${error.message}`
      : "Homepage image changed before rejection. Refresh and retry.");
  }
  await supersedeAttempt(admin, current.classification_attempt_id, "administrator_rejected_image");
  await writeImageEvent(admin, {
    image_id: id,
    attempt_id: current.classification_attempt_id || undefined,
    event_type: "image_rejected_manually",
    actor_id: user.id,
    details: { reason },
  });
  revalidatePath("/");
  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?rejected=1");
}

export async function retryHomepageImageClassification(formData: FormData) {
  const { user, admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));
  const { data: image, error: readError } = await admin
    .from("homepage_images")
    .select("classification_status,classification_attempt_id")
    .eq("id", id)
    .maybeSingle();

  if (readError || !image) {
    showActionError("Homepage image could not be found.");
  }
  if (!["uploaded", "processing", "failed"].includes(image.classification_status)) {
    showActionError("Only pending, processing, or failed images can be retried.");
  }
  const attemptId = crypto.randomUUID();

  const { error: attemptError } = await admin.from("homepage_image_classification_attempts").insert({
    attempt_id: attemptId, image_id: id, status: "queued", requested_by: user.id,
  });
  if (attemptError) showActionError("A retry attempt could not be recorded.");

  let updateQuery = admin
    .from("homepage_images")
    .update({
      classification_status: "uploaded",
      sector: null,
      classification_method: null,
      classification_provider: null,
      classification_model: null,
      classification_attempt_id: attemptId,
      classification_confidence: null,
      classification_reasoning: null,
      classification_uncertain: false,
      classified_at: null,
      is_enabled: false,
      classification_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .in("classification_status", ["uploaded", "processing", "failed"]);
  updateQuery = image.classification_attempt_id
    ? updateQuery.eq("classification_attempt_id", image.classification_attempt_id)
    : updateQuery.is("classification_attempt_id", null);
  const { data: updated, error: updateError } = await updateQuery.select("id").maybeSingle();
  if (updateError || !updated) {
    await admin.from("homepage_image_classification_attempts")
      .update({ status: "superseded", finished_at: new Date().toISOString(), error_code: "retry_race_lost" })
      .eq("attempt_id", attemptId).eq("status", "queued");
    showActionError(
      updateError
        ? `Image retry could not be prepared: ${updateError.message}`
        : "Image retry could not be prepared because its status changed."
    );
  }

  if (image.classification_attempt_id) {
    await admin.from("homepage_image_classification_attempts")
      .update({ status: "superseded", finished_at: new Date().toISOString(), error_code: "newer_attempt_started" })
      .eq("attempt_id", image.classification_attempt_id).in("status", ["queued", "processing"]);
  }
  await writeImageEvent(admin, { image_id: id, attempt_id: attemptId, event_type: "classification_retry_queued", actor_id: user.id });
  await inngest.send({ id: `homepage-image-${attemptId}`, name: "homepage/image.uploaded", data: { imageId: id, attemptId } }).catch(async () => {
    await admin.from("homepage_image_classification_attempts").update({ error_code: "dispatch_pending_recovery" })
      .eq("attempt_id", attemptId).eq("status", "queued");
  });

  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?retry=queued");
}

export async function deleteHomepageImage(formData: FormData) {
  const { user, admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));

  const { data: image, error: readError } = await admin
    .from("homepage_images")
    .select("storage_path,classification_status,classification_attempt_id")
    .eq("id", id)
    .maybeSingle();
  if (readError || !image) {
    showActionError("Homepage image could not be found.");
  }

  let hideQuery = admin
    .from("homepage_images")
    .update({
      is_enabled: false,
      publication_method: null,
      classification_status: "deleted",
      classification_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("classification_status", image.classification_status);
  hideQuery = image.classification_attempt_id
    ? hideQuery.eq("classification_attempt_id", image.classification_attempt_id)
    : hideQuery.is("classification_attempt_id", null);
  const { data: hidden, error: hideError } = await hideQuery.select("id").maybeSingle();
  if (hideError) {
    showActionError(`Homepage image could not be hidden: ${hideError.message}`);
  }
  if (!hidden) showActionError("Homepage image changed while deletion was starting. Refresh and retry.");
  await supersedeAttempt(admin, image.classification_attempt_id, "administrator_deleted_image");
  await writeImageEvent(admin, {
    image_id: id,
    attempt_id: image.classification_attempt_id || undefined,
    event_type: "image_deletion_requested",
    actor_id: user.id,
  });

  revalidatePath("/");

  const lastSlash = image.storage_path.lastIndexOf("/");
  const folder = lastSlash >= 0 ? image.storage_path.slice(0, lastSlash) : "";
  const fileName = lastSlash >= 0 ? image.storage_path.slice(lastSlash + 1) : image.storage_path;
  const { data: objects, error: listError } = await admin.storage
    .from(bucketName)
    .list(folder, { search: fileName, limit: 10 });
  if (listError) {
    showActionError(`Image is hidden but its private file could not be checked for cleanup: ${listError.message}`);
  }
  const objectExists = (objects ?? []).some((object) => object.name === fileName);
  if (objectExists) {
    const { error: storageError } = await admin.storage
      .from(bucketName)
      .remove([image.storage_path]);
    if (storageError) {
      showActionError(`Image is hidden but its private file could not be deleted: ${storageError.message}`);
    }
  }

  const { error: deleteError } = await admin
    .from("homepage_images")
    .delete()
    .eq("id", id);
  if (deleteError) {
    showActionError(`Image file was deleted, but its metadata could not be removed: ${deleteError.message}`);
  }

  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?deleted=1");
}

export async function updateHomepageAutomaticPublicationSettings(formData: FormData) {
  const { user, admin } = await requireHomepageAdmin();
  const readiness = await inspectHomepageImageReadiness(admin);
  if (!readiness.schemaReady) {
    showActionError("Homepage settings are unavailable until their database tables and columns are verified.");
  }
  const enabled = formString(formData, "automatic_publication_enabled") === "yes";
  const thresholdPercent = Number(formString(formData, "confidence_threshold"));
  if (!Number.isFinite(thresholdPercent) || thresholdPercent < 85 || thresholdPercent > 100) {
    showActionError("The automatic publication confidence threshold must be between 85% and 100%.");
  }
  const thresholdValue = thresholdPercent / 100;
  const { error } = await admin.from("homepage_image_settings").upsert({
    id: true, automatic_publication_enabled: enabled, confidence_threshold: thresholdValue,
    updated_at: new Date().toISOString(), updated_by: user.id,
  }, { onConflict: "id" });
  if (error) showActionError("Homepage automatic-publication settings could not be saved.");
  await writeImageEvent(admin, { event_type: "automatic_publication_settings_changed", actor_id: user.id,
    details: { enabled, confidenceThreshold: thresholdValue } });
  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?settings=updated");
}

export async function setHomepageSectorActive(formData: FormData) {
  const { user, admin } = await requireHomepageAdmin();
  const sector = formString(formData, "sector");
  const activeValue = formString(formData, "active");
  if (!validSectors.has(sector) || !["true", "false"].includes(activeValue)) {
    showActionError("A valid homepage sector setting is required.");
  }
  const active = activeValue === "true";
  const { error } = await admin.from("homepage_image_sectors").upsert({
    sector, is_active: active, updated_at: new Date().toISOString(), updated_by: user.id,
  }, { onConflict: "sector" });
  if (error) showActionError("Homepage sector status could not be saved.");
  await writeImageEvent(admin, { event_type: "homepage_sector_status_changed", actor_id: user.id, details: { sector, active } });
  revalidatePath("/"); revalidatePath("/admin/homepage");
  redirect("/admin/homepage?sectorStatus=updated");
}

export async function moveHomepageImage(formData: FormData) {
  const { admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));
  const direction = formString(formData, "direction");
  if (direction !== "up" && direction !== "down") {
    showActionError("A valid image ordering direction is required.");
  }

  const { data: image, error: imageError } = await admin
    .from("homepage_images")
    .select("id,sector,display_order,created_at")
    .eq("id", id)
    .eq("classification_status", "classified")
    .eq("is_enabled", true)
    .maybeSingle();
  if (imageError || !image || !image.sector) {
    showActionError("Enabled, classified homepage image could not be found.");
  }

  const { data: images, error: listError } = await admin
    .from("homepage_images")
    .select("id,display_order,created_at")
    .eq("sector", image.sector)
    .eq("classification_status", "classified")
    .eq("is_enabled", true)
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: false })
    .order("id", { ascending: true });
  if (listError || !images) {
    showActionError("Homepage image order could not be loaded.");
  }

  const reordered = [...images];
  const currentIndex = reordered.findIndex((entry) => entry.id === id);
  const targetIndex = currentIndex + (direction === "up" ? -1 : 1);
  if (currentIndex < 0 || targetIndex < 0 || targetIndex >= reordered.length) {
    redirect("/admin/homepage");
  }

  [reordered[currentIndex], reordered[targetIndex]] = [
    reordered[targetIndex],
    reordered[currentIndex],
  ];

  for (const [index, entry] of reordered.entries()) {
    const { error } = await admin
      .from("homepage_images")
      .update({
        display_order: index,
        updated_at: new Date().toISOString(),
      })
      .eq("id", entry.id);
    if (error) {
      showActionError(`Homepage image order could not be saved: ${error.message}`);
    }
  }

  revalidatePath("/");
  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?order=updated");
}
