"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isValidOptionalIsoDate } from "@/lib/validation/date";

async function getAdminClient() {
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

  return { supabase, user };
}

function value(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function nullable(value: string) {
  return value || null;
}

function validUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function ensureSourceNotUsedByLockedPublication(
  supabase: Awaited<ReturnType<typeof createClient>>,
  sourceId: string
) {
  const { data: links, error } = await supabase
    .from("publication_sources")
    .select("publication_id")
    .eq("source_id", sourceId);
  if (error) throw new Error(`Could not verify source usage: ${error.message}`);
  if (!links?.length) return;

  const { data: publications, error: publicationError } = await supabase
    .from("publications")
    .select("status")
    .in("id", links.map((link) => link.publication_id));
  if (publicationError) {
    throw new Error(`Could not verify publication status: ${publicationError.message}`);
  }
  if ((publications || []).some((publication) => publication.status !== "draft")) {
    throw new Error("This source is linked to a publication beyond draft. Return the publication to draft before changing its evidence.");
  }
}

async function requireDraftPublication(
  supabase: Awaited<ReturnType<typeof createClient>>,
  publicationId: string
) {
  const { data, error } = await supabase
    .from("publications")
    .select("status")
    .eq("id", publicationId)
    .single();
  if (error || !data) throw new Error("Publication not found or unavailable.");
  if (data.status !== "draft") {
    throw new Error("Sources can only be linked or unlinked while a publication is a draft.");
  }
}

async function uploadDocument(
  supabase: Awaited<ReturnType<typeof createClient>>,
  file: File,
  userId: string
) {
  if (!file || file.size === 0) return null;

  const allowedTypes = [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "text/plain",
    "text/csv",
  ];

  if (!allowedTypes.includes(file.type)) {
    throw new Error("Unsupported document type. Upload PDF, DOC, DOCX, XLSX, TXT or CSV.");
  }

  if (file.size > 20 * 1024 * 1024) {
    throw new Error("Maximum document size is 20 MB.");
  }

  const extension = file.name.split(".").pop()?.toLowerCase() || "pdf";
  const path = `${userId}/${crypto.randomUUID()}.${extension}`;

  const { error } = await supabase.storage
    .from("research-documents")
    .upload(path, file, {
      contentType: file.type,
      upsert: false,
    });

  if (error) {
    throw new Error(`Document upload failed: ${error.message}`);
  }

  return path;
}

export async function createResearchSource(formData: FormData) {
  const { supabase, user } = await getAdminClient();

  const title = value(formData, "title");
  const organisation = value(formData, "organisation");
  const sourceUrl = value(formData, "source_url");
  const publicationDate = value(formData, "publication_date");
  const accessDate = value(formData, "access_date");
  const sourceType = value(formData, "source_type");
  const country = value(formData, "country");
  const language = value(formData, "language");
  const notes = value(formData, "notes");
  const verificationStatus = value(formData, "verification_status") || "unverified";

  if (!title) throw new Error("Source title is required.");

  if (sourceUrl && !/^https?:\/\/.+/i.test(sourceUrl)) {
    throw new Error("Enter a valid HTTP or HTTPS source URL.");
  }

  if (!isValidOptionalIsoDate(publicationDate) || !isValidOptionalIsoDate(accessDate)) {
    throw new Error("Enter valid dates.");
  }

  if (!["unverified", "verified", "rejected"].includes(verificationStatus)) {
    throw new Error("Invalid verification status.");
  }

  const file = formData.get("document");
  let filePath: string | null = null;

  if (file instanceof File && file.size > 0) {
    filePath = await uploadDocument(supabase, file, user.id);
  }

  const { data: source, error } = await supabase
    .from("research_sources")
    .insert({
      title,
      organisation: nullable(organisation),
      source_url: nullable(sourceUrl),
      publication_date: nullable(publicationDate),
      access_date: nullable(accessDate),
      source_type: nullable(sourceType),
      country: nullable(country),
      language: nullable(language),
      notes: nullable(notes),
      verification_status: verificationStatus,
      file_path: filePath,
      created_by: user.id,
      publication_id: null,
    })
    .select("id")
    .single();

  if (error) {
    if (filePath) {
      await supabase.storage.from("research-documents").remove([filePath]);
    }
    throw new Error(`Could not create research source: ${error.message}`);
  }

  revalidatePath("/admin/library");
  redirect(`/admin/library?created=${source.id}`);
}

export async function updateResearchSource(formData: FormData) {
  const { supabase } = await getAdminClient();

  const id = value(formData, "id");
  const title = value(formData, "title");
  const sourceUrl = value(formData, "source_url");
  const publicationDate = value(formData, "publication_date");
  const accessDate = value(formData, "access_date");

  if (!validUuid(id) || !title) throw new Error("A valid source ID and title are required.");

  if (sourceUrl && !/^https?:\/\/.+/i.test(sourceUrl)) {
    throw new Error("Enter a valid HTTP or HTTPS source URL.");
  }

  if (!isValidOptionalIsoDate(publicationDate) || !isValidOptionalIsoDate(accessDate)) {
    throw new Error("Enter valid dates.");
  }

  await ensureSourceNotUsedByLockedPublication(supabase, id);

  const { data, error } = await supabase
    .from("research_sources")
    .update({
      title,
      organisation: nullable(value(formData, "organisation")),
      source_url: nullable(sourceUrl),
      publication_date: nullable(publicationDate),
      access_date: nullable(accessDate),
      source_type: nullable(value(formData, "source_type")),
      country: nullable(value(formData, "country")),
      language: nullable(value(formData, "language")),
      notes: nullable(value(formData, "notes")),
    })
    .eq("id", id)
    .select("id");

  if (error) throw new Error(`Update failed: ${error.message}`);
  if (!data?.length) throw new Error("Source was not updated; it may no longer be available.");

  revalidatePath("/admin/library");
  redirect("/admin/library?updated=1");
}

export async function updateVerificationStatus(formData: FormData) {
  const { supabase } = await getAdminClient();

  const id = value(formData, "id");
  const status = value(formData, "verification_status");

  if (!validUuid(id) || !["unverified", "verified", "rejected"].includes(status)) {
    throw new Error("Invalid verification status.");
  }

  await ensureSourceNotUsedByLockedPublication(supabase, id);

  const { data, error } = await supabase
    .from("research_sources")
    .update({ verification_status: status })
    .eq("id", id)
    .select("id");

  if (error) throw new Error(`Verification update failed: ${error.message}`);
  if (!data?.length) throw new Error("Verification status was not updated; source may no longer be available.");

  revalidatePath("/admin/library");
  redirect("/admin/library?verified=1");
}

export async function linkSourceToPublication(formData: FormData) {
  const { supabase, user } = await getAdminClient();

  const sourceId = value(formData, "source_id");
  const publicationId = value(formData, "publication_id");

  if (!validUuid(sourceId) || !validUuid(publicationId)) {
    throw new Error("Select both a source and a publication.");
  }

  await requireDraftPublication(supabase, publicationId);

  const { error } = await supabase
    .from("publication_sources")
    .insert({
      source_id: sourceId,
      publication_id: publicationId,
      created_by: user.id,
    });

  if (error && error.code !== "23505") {
    throw new Error(`Could not link source: ${error.message}`);
  }

  revalidatePath("/admin/library");
  revalidatePath("/admin/content");
  redirect("/admin/library?linked=1");
}

export async function unlinkSourceFromPublication(formData: FormData) {
  const { supabase } = await getAdminClient();

  const sourceId = value(formData, "source_id");
  const publicationId = value(formData, "publication_id");
  if (!validUuid(sourceId) || !validUuid(publicationId)) {
    throw new Error("Select a valid source and publication.");
  }
  await requireDraftPublication(supabase, publicationId);

  const { data, error } = await supabase
    .from("publication_sources")
    .delete()
    .eq("source_id", sourceId)
    .eq("publication_id", publicationId)
    .select("source_id");

  if (error) throw new Error(`Could not unlink source: ${error.message}`);
  if (!data?.length) throw new Error("No matching source link was found.");

  revalidatePath("/admin/library");
  redirect("/admin/library?unlinked=1");
}

export async function deleteResearchSource(formData: FormData) {
  const { supabase } = await getAdminClient();

  const id = value(formData, "id");
  if (!validUuid(id)) throw new Error("A valid source ID is required.");

  const { data: links, error: linkError } = await supabase
    .from("publication_sources")
    .select("publication_id")
    .eq("source_id", id)
    .limit(1);
  if (linkError) throw new Error(`Could not verify source links: ${linkError.message}`);
  if (links?.length) throw new Error("Unlink this source from its draft publications before deleting it.");

  const { data: source, error: readError } = await supabase
    .from("research_sources")
    .select("file_path")
    .eq("id", id)
    .single();

  if (readError) throw new Error(readError.message);

  const { data: deleted, error } = await supabase
    .from("research_sources")
    .delete()
    .eq("id", id)
    .select("id");

  if (error) throw new Error(`Delete failed: ${error.message}`);
  if (!deleted?.length) throw new Error("Source was not deleted; it may no longer be available.");

  if (source?.file_path) {
    const { error: storageError } = await supabase.storage
      .from("research-documents")
      .remove([source.file_path]);

    if (storageError) {
      throw new Error(
        `Source deleted, but its document could not be removed: ${storageError.message}`
      );
    }
  }

  revalidatePath("/admin/library");
  redirect("/admin/library?deleted=1");
}

export async function createSignedDocumentUrl(formData: FormData) {
  const { supabase } = await getAdminClient();

  const path = value(formData, "file_path");
  if (!path) throw new Error("Document path is missing.");

  const { data, error } = await supabase.storage
    .from("research-documents")
    .createSignedUrl(path, 300);

  if (error) throw new Error(`Could not open document: ${error.message}`);

  redirect(data.signedUrl);
}
