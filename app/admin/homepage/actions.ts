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
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function writeImageEvent(admin: ReturnType<typeof createAdminClient>, event: {
  image_id?: string; attempt_id?: string; event_type: string; actor_id?: string; details?: Record<string, unknown>;
}) {
  const { error } = await admin.from("homepage_image_events").insert({ ...event, details: event.details ?? {} });
  if (error) console.error("[HOMEPAGE IMAGES] Could not write an image workflow event.", { eventType: event.event_type, code: error.code });
}

async function supersedeAttempt(admin: ReturnType<typeof createAdminClient>, attemptId: string | null, reason: string) {
  if (!attemptId) return;
  const { error } = await admin
    .from("homepage_image_classification_attempts")
    .update({
      status: "superseded",
      finished_at: new Date().toISOString(),
      error_code: reason,
    })
    .eq("attempt_id", attemptId)
    .in("status", ["queued", "processing"]);
  if (error) {
    console.error("[HOMEPAGE IMAGES] Could not supersede a deleted image classification attempt.", { code: error.code });
  }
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
  const replacementFor = formString(formData, "replacement_for");
  if (replacementFor && !uuidPattern.test(replacementFor)) {
    return { submitted: true, message: "The image selected for replacement is invalid.", items: [] };
  }
  if (replacementFor) {
    const { data: original, error: originalError } = await admin.from("homepage_images")
      .select("id,classification_status").eq("id", replacementFor).maybeSingle();
    if (originalError || !original || original.classification_status === "deleted") {
      return { submitted: true, message: "The existing homepage image could not be found for replacement.", items: [] };
    }
  }
  if (formString(formData, "rights_confirmed") !== "yes") {
    return { submitted: true, message: "Confirm that you have the rights or permission to use every selected photograph.", items: [] };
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
  if (replacementFor && files.length !== 1) {
    return { submitted: true, message: "Choose exactly one photograph when replacing an existing image.", items: [] };
  }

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
    const attemptId = crypto.randomUUID();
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
        sector: null,
        ...(replacementFor ? { replacement_for: replacementFor } : {}),
        classification_method: null,
        classification_reasoning: null,
        classification_status: "uploaded",
        classified_at: null,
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
        event_type: "image_uploaded", actor_id: user.id, details: { sector: null, replacementFor: replacementFor || null, sanitized: true } });
      items.push({
        fileName: safeFilename(file.name),
        status: "uploaded",
        message: replacementFor
          ? "Replacement received. It will be classified and published automatically when it passes the required checks."
          : "Uploaded. AI classification is running and publication will happen automatically when all checks pass.",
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

async function isActiveSector(admin: ReturnType<typeof createAdminClient>, sector: string) {
  const { data, error } = await admin.from("homepage_image_sectors")
    .select("sector").eq("sector", sector).eq("is_active", true).maybeSingle();
  if (error) showActionError("Homepage sector configuration could not be checked.");
  return Boolean(data);
}

export async function setHomepageImageEnabled(formData: FormData) {
  const { user, admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));
  const enabledValue = formString(formData, "enabled");
  if (enabledValue !== "true" && enabledValue !== "false") {
    showActionError("A valid homepage visibility value is required.");
  }
  const enabled = enabledValue === "true";
  const { data: current, error: readError } = await admin.from("homepage_images")
    .select("classification_status,sector,alt_text,storage_path,mime_type,usage_rights_confirmed,classification_suitable,classification_privacy_flags,classification_safety_flags,classification_confidence")
    .eq("id", id).maybeSingle();
  if (readError || !current || current.classification_status === "deleted") {
    showActionError("Homepage image could not be found.");
  }
  const now = new Date().toISOString();
  if (!enabled) {
    const { data, error } = await admin.from("homepage_images").update({
      is_enabled: false, publication_method: null, publication_decision_at: now,
      publication_decision_by: user.id,
      publication_decision_reason: "An administrator deactivated this photograph; it remains private.",
      updated_at: now,
    }).eq("id", id).select("id").maybeSingle();
    if (error || !data) showActionError("Homepage image could not be deactivated.");
    await writeImageEvent(admin, { image_id: id, event_type: "image_disabled_manually", actor_id: user.id });
    revalidatePath("/"); revalidatePath("/admin/homepage");
    redirect("/admin/homepage?visibility=updated");
  }

  if (current.classification_status !== "classified" || !current.sector) {
    showActionError("Only successfully classified photographs can be activated.");
  }
  if (!current.usage_rights_confirmed || current.classification_suitable !== true ||
      (current.classification_privacy_flags ?? []).length !== 0 ||
      (current.classification_safety_flags ?? []).length !== 0) {
    showActionError("This photograph did not pass the required rights, suitability, privacy and safety checks. It must remain private.");
  }
  if (!(await isActiveSector(admin, current.sector))) {
    showActionError("The assigned sector is inactive, so this photograph cannot be activated.");
  }
  const [{ data: settings, error: settingsError }] = await Promise.all([
    admin.from("homepage_image_settings").select("automatic_publication_enabled,confidence_threshold").eq("id", true).maybeSingle(),
  ]);
  if (settingsError || settings?.automatic_publication_enabled !== true) {
    showActionError("Automatic publication is currently suspended. This photograph cannot be activated.");
  }
  const threshold = Number(settings.confidence_threshold ?? 0.85);
  if (!Number.isFinite(Number(current.classification_confidence)) || Number(current.classification_confidence) < threshold) {
    showActionError("This photograph is below the configured AI confidence threshold and must remain private.");
  }
  const { data: file, error: fileError } = await admin.storage.from(bucketName).download(current.storage_path);
  if (fileError || !file || file.type !== current.mime_type) {
    showActionError("The private image file is unavailable or has a MIME mismatch.");
  }
  try {
    await sanitizeHomepageImage(new Uint8Array(await file.arrayBuffer()), current.mime_type as "image/jpeg" | "image/png" | "image/webp");
  } catch {
    showActionError("The image file failed decoding and safety validation.");
  }
  const { data, error } = await admin.from("homepage_images").update({
    is_enabled: true, publication_method: "manual", publication_decision_at: now,
    publication_decision_by: user.id,
    publication_decision_reason: "Administrator activated after all automated rights, AI confidence, suitability, privacy, safety, sector and file checks passed.",
    updated_at: now,
  }).eq("id", id).eq("classification_status", "classified").select("id").maybeSingle();
  if (error || !data) showActionError("The photograph could not be activated. Refresh and try again.");
  await writeImageEvent(admin, { image_id: id, event_type: "image_enabled_after_safety_checks", actor_id: user.id });
  revalidatePath("/"); revalidatePath("/admin/homepage");
  redirect("/admin/homepage?visibility=updated");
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



export async function manuallyClassifyAndPublishHomepageImage(formData: FormData) {
  const { user, admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));
  const sector = formString(formData, "sector");
  const destination = formString(formData, "destination");
  if (!["tourism", "hospitality", "aviation"].includes(sector)) {
    showActionError("Choose Tourism, Hospitality, or Aviation.");
  }
  if (destination !== "hero" && destination !== "categories") {
    showActionError("Choose a homepage publishing destination.");
  }

  const { data: image, error } = await admin.from("homepage_images")
    .select("id,title,original_filename,storage_path,mime_type,classification_status,classification_attempt_id,usage_rights_confirmed")
    .eq("id", id).maybeSingle();
  if (error || !image || image.classification_status === "deleted") {
    showActionError("The photograph could not be found.");
  }
  if (image.usage_rights_confirmed !== true) {
    showActionError("Confirm usage permission for this photograph before publishing it.");
  }

  const { data: file, error: fileError } = await admin.storage.from(bucketName).download(image.storage_path);
  if (fileError || !file || file.type !== image.mime_type) {
    showActionError("The photograph file could not be opened.");
  }
  try {
    await sanitizeHomepageImage(
      new Uint8Array(await file.arrayBuffer()),
      image.mime_type as "image/jpeg" | "image/png" | "image/webp",
    );
  } catch {
    showActionError("The photograph file is invalid and cannot be published.");
  }

  const now = new Date().toISOString();
  await supersedeAttempt(admin, image.classification_attempt_id, "administrator_manually_classified");
  const { data: updated, error: updateError } = await admin.from("homepage_images").update({
    title: image.title || image.original_filename,
    sector,
    alt_text: image.title || image.original_filename,
    display_order: destination === "hero" ? -1 : -2,
    classification_method: "manual",
    classification_reasoning: "Manually classified and placed by a homepage administrator.",
    classification_uncertain: false,
    classification_suitable: true,
    classification_privacy_flags: [],
    classification_safety_flags: [],
    classification_status: "classified",
    classification_error: null,
    is_enabled: true,
    publication_method: "manual",
    publication_decision_at: now,
    publication_decision_by: user.id,
    publication_decision_reason: "Manually classified and published by an administrator.",
    classified_at: now,
    updated_at: now,
  }).eq("id", id).neq("classification_status", "deleted").select("id").maybeSingle();
  if (updateError || !updated) {
    console.error("[HOMEPAGE IMAGES] Manual classification/publication failed.", {
      imageId: id,
      code: updateError?.code ?? null,
      message: updateError?.message ?? "The update matched no image row.",
      details: updateError?.details ?? null,
      hint: updateError?.hint ?? null,
    });
    const reason = updateError
      ? updateError.message + (updateError.code ? " (code " + updateError.code + ")" : "")
      : "The image record was not updated. Refresh the page and try again.";
    showActionError("Could not publish this photograph: " + reason);
  }
  await writeImageEvent(admin, {
    image_id: id,
    event_type: "image_manually_classified_and_published",
    actor_id: user.id,
    details: { sector, destination },
  });
  revalidatePath("/");
  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?visibility=updated");
}
