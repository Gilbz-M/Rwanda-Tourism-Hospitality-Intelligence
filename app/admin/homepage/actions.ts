"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { inngest } from "@/lib/inngest/client";

const bucketName = "homepage-images";
const maxFileSize = 10 * 1024 * 1024;
const maxBatchSize = 20 * 1024 * 1024;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function requireHomepageAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("Authentication required.");
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (error || profile?.role !== "admin") {
    throw new Error("Administrator access required.");
  }

  return { user, admin: createAdminClient() };
}

function formString(formData: FormData, key: string): string {
  return String(formData.get(key) || "").trim();
}

function assertImageId(value: string): string {
  if (!uuidPattern.test(value)) {
    throw new Error("A valid homepage image ID is required.");
  }
  return value;
}

function safeFilename(filename: string): string {
  const leaf = filename.split(/[\\/]/).pop() || "homepage-image";
  return leaf.replace(/[\u0000-\u001f\u007f]/g, "_").slice(0, 180);
}

async function detectImageMime(file: File): Promise<"image/jpeg" | "image/png" | "image/webp"> {
  if (!file.size || file.size > maxFileSize) {
    throw new Error("Each image must be between 1 byte and 10 MB.");
  }

  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  let detected: "image/jpeg" | "image/png" | "image/webp" | null = null;

  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detected = "image/jpeg";
  } else if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    detected = "image/png";
  } else if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    detected = "image/webp";
  }

  if (!detected || file.type !== detected) {
    throw new Error("Unsupported or mismatched image format. Use a valid JPEG, PNG or WebP image.");
  }

  return detected;
}

export async function uploadHomepageImages(formData: FormData) {
  const { user, admin } = await requireHomepageAdmin();
  const files = formData.getAll("images").filter((entry): entry is File => entry instanceof File && entry.size > 0);

  if (!files.length) {
    throw new Error("Choose at least one image to upload.");
  }
  if (files.length > 2) {
    throw new Error("Upload at most two images at a time.");
  }
  if (files.reduce((total, file) => total + file.size, 0) > maxBatchSize) {
    throw new Error("The combined upload size cannot exceed 20 MB.");
  }

  const validatedFiles = await Promise.all(
    files.map(async (file) => ({ file, mimeType: await detectImageMime(file) }))
  );
  let uploadedCount = 0;

  for (const { file, mimeType } of validatedFiles) {
    const imageId = crypto.randomUUID();
    const extension = mimeType === "image/jpeg" ? "jpg" : mimeType.slice("image/".length);
    const storagePath = `${imageId}.${extension}`;

    const { error: uploadError } = await admin.storage
      .from(bucketName)
      .upload(storagePath, file, {
        contentType: mimeType,
        cacheControl: "60",
        upsert: false,
      });

    if (uploadError) {
      throw new Error(`Homepage image upload failed: ${uploadError.message}`);
    }

    const { error: insertError } = await admin
      .from("homepage_images")
      .insert({
        id: imageId,
        storage_path: storagePath,
        original_filename: safeFilename(file.name),
        mime_type: mimeType,
        file_size_bytes: file.size,
        classification_status: "uploaded",
        is_enabled: false,
        created_by: user.id,
      });

    if (insertError) {
      const { error: cleanupError } = await admin.storage
        .from(bucketName)
        .remove([storagePath]);
      if (cleanupError) {
        throw new Error(
          `Image metadata could not be saved, and its temporary file could not be removed: ${cleanupError.message}`
        );
      }
      throw new Error(`Image metadata could not be saved: ${insertError.message}`);
    }

    const attemptId = crypto.randomUUID();
    await inngest.send({
      name: "homepage/image.uploaded",
      data: { imageId, attemptId },
    });
    uploadedCount += 1;
  }

  revalidatePath("/");
  revalidatePath("/admin/homepage");
  redirect(`/admin/homepage?uploaded=${uploadedCount}`);
}

export async function updateHomepageImageDetails(formData: FormData) {
  const { admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));
  const altText = formString(formData, "alt_text");
  const caption = formString(formData, "caption");

  if (!altText || altText.length > 300 || caption.length > 240) {
    throw new Error("Alt text is required (maximum 300 characters); captions may be at most 240 characters.");
  }

  const { data, error } = await admin
    .from("homepage_images")
    .update({
      alt_text: altText,
      caption: caption || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .neq("classification_status", "deleted")
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error(`Homepage image details could not be updated${error ? `: ${error.message}` : "."}`);
  }

  revalidatePath("/");
  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?updated=1");
}

export async function setHomepageImageEnabled(formData: FormData) {
  const { admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));
  const enabledValue = formString(formData, "enabled");
  if (enabledValue !== "true" && enabledValue !== "false") {
    throw new Error("A valid homepage visibility value is required.");
  }
  const enabled = enabledValue === "true";

  const { data: current, error: readError } = await admin
    .from("homepage_images")
    .select("classification_status,sector")
    .eq("id", id)
    .maybeSingle();
  if (readError || !current) {
    throw new Error("Homepage image could not be found.");
  }
  if (enabled && (current.classification_status !== "classified" || !current.sector)) {
    throw new Error("Only successfully classified images can be enabled.");
  }

  const { data, error } = await admin
    .from("homepage_images")
    .update({ is_enabled: enabled, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    throw new Error(`Homepage image visibility could not be updated${error ? `: ${error.message}` : "."}`);
  }

  revalidatePath("/");
  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?visibility=updated");
}

export async function retryHomepageImageClassification(formData: FormData) {
  const { admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));
  const { data: image, error: readError } = await admin
    .from("homepage_images")
    .select("classification_status")
    .eq("id", id)
    .maybeSingle();

  if (readError || !image) {
    throw new Error("Homepage image could not be found.");
  }
  if (!["uploaded", "processing", "failed"].includes(image.classification_status)) {
    throw new Error("Only pending, processing, or failed images can be retried.");
  }

  const { data: updated, error: updateError } = await admin
    .from("homepage_images")
    .update({
      classification_status: "uploaded",
      classification_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .in("classification_status", ["uploaded", "processing", "failed"])
    .select("id")
    .maybeSingle();
  if (updateError || !updated) {
    throw new Error(
      updateError
        ? `Image retry could not be prepared: ${updateError.message}`
        : "Image retry could not be prepared because its status changed."
    );
  }

  await inngest.send({
    name: "homepage/image.uploaded",
    data: { imageId: id, attemptId: crypto.randomUUID() },
  });

  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?retry=queued");
}

export async function deleteHomepageImage(formData: FormData) {
  const { admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));

  const { data: image, error: readError } = await admin
    .from("homepage_images")
    .select("storage_path,classification_status")
    .eq("id", id)
    .maybeSingle();
  if (readError || !image) {
    throw new Error("Homepage image could not be found.");
  }

  const { error: hideError } = await admin
    .from("homepage_images")
    .update({
      is_enabled: false,
      classification_status: "deleted",
      classification_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (hideError) {
    throw new Error(`Homepage image could not be hidden: ${hideError.message}`);
  }

  revalidatePath("/");

  const { error: storageError } = await admin.storage
    .from(bucketName)
    .remove([image.storage_path]);
  if (storageError) {
    throw new Error(`Image is hidden but its private file could not be deleted: ${storageError.message}`);
  }

  const { error: deleteError } = await admin
    .from("homepage_images")
    .delete()
    .eq("id", id);
  if (deleteError) {
    throw new Error(`Image file was deleted, but its metadata could not be removed: ${deleteError.message}`);
  }

  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?deleted=1");
}

export async function moveHomepageImage(formData: FormData) {
  const { admin } = await requireHomepageAdmin();
  const id = assertImageId(formString(formData, "id"));
  const direction = formString(formData, "direction");
  if (direction !== "up" && direction !== "down") {
    throw new Error("A valid image ordering direction is required.");
  }

  const { data: image, error: imageError } = await admin
    .from("homepage_images")
    .select("id,sector,display_order,created_at")
    .eq("id", id)
    .eq("classification_status", "classified")
    .eq("is_enabled", true)
    .maybeSingle();
  if (imageError || !image || !image.sector) {
    throw new Error("Enabled, classified homepage image could not be found.");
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
    throw new Error("Homepage image order could not be loaded.");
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
      throw new Error(`Homepage image order could not be saved: ${error.message}`);
    }
  }

  revalidatePath("/");
  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?order=updated");
}
