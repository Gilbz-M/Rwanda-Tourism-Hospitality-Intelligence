"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isAcceptableVisualLicense } from "@/lib/research/images";

async function requireEditablePublication(publicationId: string) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("Authentication required.");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || profile?.role !== "admin") {
    throw new Error("Administrator access required.");
  }

  const { data: publication, error: pubError } = await supabase
    .from("publications")
    .select("id,status,slug")
    .eq("id", publicationId)
    .maybeSingle();

  if (pubError || !publication) {
    redirect("/admin/content?error=Publication+not+found");
  }

  if (publication.status === "published" || publication.status === "archived") {
    redirect(
      `/admin/content/${publicationId}?error=Visuals+are+locked+for+published+or+archived+content`
    );
  }

  return { supabase, user, publication };
}

function validHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export async function addPublicationVisual(formData: FormData) {
  const publicationId = String(formData.get("publication_id") ?? "").trim();
  const { supabase, user } = await requireEditablePublication(publicationId);

  const imageUrl = String(formData.get("image_url") ?? "").trim();
  const sourceUrl = String(formData.get("source_url") ?? "").trim();
  const photographer = String(formData.get("photographer") ?? "").trim() || null;
  const licenseName = String(formData.get("license_name") ?? "").trim();
  const licenseUrl = String(formData.get("license_url") ?? "").trim() || null;
  const attributionText = String(formData.get("attribution_text") ?? "").trim();
  const altText = String(formData.get("alt_text") ?? "").trim();
  const caption = String(formData.get("caption") ?? "").trim() || null;

  if (!validHttpUrl(imageUrl)) {
    redirect(`/admin/content/${publicationId}?error=Enter+a+valid+image+URL`);
  }
  if (sourceUrl && !validHttpUrl(sourceUrl)) {
    redirect(`/admin/content/${publicationId}?error=Enter+a+valid+source+URL`);
  }
  if (!isAcceptableVisualLicense(licenseName)) {
    redirect(
      `/admin/content/${publicationId}?error=Specify+a+valid+open+or+authorized+license+(e.g.+CC+BY+4.0,+CC0,+Public+Domain)`
    );
  }
  if (altText.length < 5) {
    redirect(
      `/admin/content/${publicationId}?error=Descriptive+alt+text+is+required`
    );
  }

  const { data: existing } = await supabase
    .from("publication_visuals")
    .select("display_order")
    .eq("publication_id", publicationId);

  const maxOrder = (existing ?? []).reduce(
    (max, item) => Math.max(max, item.display_order ?? 0),
    -1
  );

  const { error } = await supabase.from("publication_visuals").insert({
    publication_id: publicationId,
    image_url: imageUrl,
    source_url: sourceUrl || imageUrl,
    provider: "manual",
    photographer,
    license_name: licenseName,
    license_url: licenseUrl,
    attribution_text:
      attributionText ||
      (photographer ? `Photo: ${photographer} (${licenseName})` : licenseName),
    alt_text: altText.slice(0, 300),
    caption: caption ? caption.slice(0, 300) : null,
    display_order: maxOrder + 1,
    status: "draft",
    created_by: user.id,
  });

  if (error) {
    redirect(
      `/admin/content/${publicationId}?error=${encodeURIComponent(error.message)}`
    );
  }

  revalidatePath(`/admin/content/${publicationId}`);
  redirect(`/admin/content/${publicationId}?visual_saved=1`);
}

export async function updatePublicationVisual(formData: FormData) {
  const publicationId = String(formData.get("publication_id") ?? "").trim();
  const visualId = String(formData.get("visual_id") ?? "").trim();
  const { supabase } = await requireEditablePublication(publicationId);

  const imageUrl = String(formData.get("image_url") ?? "").trim();
  const sourceUrl = String(formData.get("source_url") ?? "").trim();
  const photographer = String(formData.get("photographer") ?? "").trim() || null;
  const licenseName = String(formData.get("license_name") ?? "").trim();
  const attributionText = String(formData.get("attribution_text") ?? "").trim();
  const altText = String(formData.get("alt_text") ?? "").trim();
  const caption = String(formData.get("caption") ?? "").trim() || null;

  if (!validHttpUrl(imageUrl) || altText.length < 5) {
    redirect(
      `/admin/content/${publicationId}?error=Valid+image+URL+and+alt+text+are+required`
    );
  }

  if (!isAcceptableVisualLicense(licenseName)) {
    redirect(
      `/admin/content/${publicationId}?error=Valid+open+or+authorized+license+is+required`
    );
  }

  const { error } = await supabase
    .from("publication_visuals")
    .update({
      image_url: imageUrl,
      source_url: sourceUrl && validHttpUrl(sourceUrl) ? sourceUrl : imageUrl,
      photographer,
      license_name: licenseName,
      attribution_text:
        attributionText ||
        (photographer ? `Photo: ${photographer} (${licenseName})` : licenseName),
      alt_text: altText.slice(0, 300),
      caption: caption ? caption.slice(0, 300) : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", visualId)
    .eq("publication_id", publicationId);

  if (error) {
    redirect(
      `/admin/content/${publicationId}?error=${encodeURIComponent(error.message)}`
    );
  }

  revalidatePath(`/admin/content/${publicationId}`);
  redirect(`/admin/content/${publicationId}?visual_saved=1`);
}

export async function setPublicationVisualStatus(formData: FormData) {
  const publicationId = String(formData.get("publication_id") ?? "").trim();
  const visualId = String(formData.get("visual_id") ?? "").trim();
  const nextStatus = String(formData.get("status") ?? "").trim();

  if (!["draft", "approved", "removed"].includes(nextStatus)) {
    redirect(`/admin/content/${publicationId}?error=Invalid+visual+status`);
  }

  const { supabase } = await requireEditablePublication(publicationId);

  if (nextStatus === "removed") {
    const { error } = await supabase
      .from("publication_visuals")
      .delete()
      .eq("id", visualId)
      .eq("publication_id", publicationId);

    if (error) {
      redirect(
        `/admin/content/${publicationId}?error=${encodeURIComponent(error.message)}`
      );
    }
  } else {
    const { error } = await supabase
      .from("publication_visuals")
      .update({
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", visualId)
      .eq("publication_id", publicationId);

    if (error) {
      redirect(
        `/admin/content/${publicationId}?error=${encodeURIComponent(error.message)}`
      );
    }
  }

  revalidatePath(`/admin/content/${publicationId}`);
  redirect(`/admin/content/${publicationId}?visual_saved=1`);
}

export async function reorderPublicationVisual(formData: FormData) {
  const publicationId = String(formData.get("publication_id") ?? "").trim();
  const visualId = String(formData.get("visual_id") ?? "").trim();
  const direction = String(formData.get("direction") ?? "").trim();

  const { supabase } = await requireEditablePublication(publicationId);

  const { data: items, error } = await supabase
    .from("publication_visuals")
    .select("id,display_order")
    .eq("publication_id", publicationId)
    .order("display_order", { ascending: true });

  if (error || !items?.length) {
    redirect(`/admin/content/${publicationId}`);
  }

  const index = items.findIndex((item) => item.id === visualId);
  const swapIndex = direction === "up" ? index - 1 : index + 1;

  if (index === -1 || swapIndex < 0 || swapIndex >= items.length) {
    redirect(`/admin/content/${publicationId}`);
  }

  const current = items[index];
  const target = items[swapIndex];

  await Promise.all([
    supabase
      .from("publication_visuals")
      .update({ display_order: target.display_order })
      .eq("id", current.id),
    supabase
      .from("publication_visuals")
      .update({ display_order: current.display_order })
      .eq("id", target.id),
  ]);

  revalidatePath(`/admin/content/${publicationId}`);
  redirect(`/admin/content/${publicationId}?visual_saved=1`);
}
