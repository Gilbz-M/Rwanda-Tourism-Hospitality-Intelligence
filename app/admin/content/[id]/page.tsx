import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updatePublication } from "../actions";
import PublicationForm from "@/components/admin/content/publication-form";
import { normalizePublicationContent } from "@/lib/content/publication-html";
import PublicationVisualsManager, {
  type PublicationVisualItem,
} from "@/components/admin/content/publication-visuals-manager";

export default async function EditPublicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const supabase = await createClient();

  const [
    { data: publication },
    { data: topics },
    { data: relation },
    { data: visuals, error: visualsError },
  ] = await Promise.all([
    supabase.from("publications").select("*").eq("id", id).maybeSingle(),
    supabase.from("topics").select("id,name").eq("is_active", true).order("name"),
    supabase.from("publication_topics").select("topic_id").eq("publication_id", id).maybeSingle(),
    supabase
      .from("publication_visuals")
      .select("*")
      .eq("publication_id", id)
      .order("display_order", { ascending: true }),
  ]);

  if (!publication) notFound();

  const locked = publication.status === "published" || publication.status === "archived";

  return (
    <div>
      <Link href="/admin/content" style={{ color: "#286044", fontSize: 13 }}>← Back to Content Management</Link>
      <h1 style={{ color: "#173f31", fontSize: 28, margin: "18px 0 8px" }}>Edit Publication</h1>
      <p style={{ color: "#718077", fontSize: 13 }}>Current status: <strong>{publication.status.replace("_", " ")}</strong></p>

      {query.error && <div style={{ background: "#fff0ef", color: "#a32b22", padding: 12, borderRadius: 6, margin: "15px 0" }}>{query.error}</div>}

      {locked ? (
        <div style={{ background: "white", padding: 24, borderRadius: 9, marginTop: 20 }}>
          Published and archived publications are locked in this editor.
        </div>
      ) : (
        <PublicationForm
          mode="edit"
          action={updatePublication}
          topics={topics ?? []}
          previewVisuals={(visualsError ? [] : visuals ?? []) as PublicationVisualItem[]}
          initial={{
            id: publication.id,
            title: publication.title,
            category: publication.category,
            topicId: relation?.topic_id ?? "",
            excerpt: publication.excerpt ?? "",
            content: normalizePublicationContent(publication.content),
            seoTitle: publication.seo_title ?? "",
            seoDescription: publication.seo_description ?? "",
            status: publication.status,
          }}
        />
      )}

      <PublicationVisualsManager
        publicationId={publication.id}
        locked={locked}
        migrationMissing={Boolean(visualsError)}
        visuals={(visualsError ? [] : visuals ?? []) as PublicationVisualItem[]}
      />
    </div>
  );
}
