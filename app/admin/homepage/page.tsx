import { createAdminClient } from "@/lib/supabase/admin";
import DeleteHomepageImageButton from "@/components/admin/homepage/delete-image-button";
import HomepageImageUploadForm from "@/components/admin/homepage/image-upload-form";
import HomepageImagePreview from "@/components/admin/homepage/image-preview";
import { inspectHomepageImageReadiness } from "@/lib/homepage-images/readiness";
import { deleteHomepageImage, manuallyClassifyAndPublishHomepageImage } from "./actions";

type HomepageImageRow = {
  id: string;
  original_filename: string;
  title: string;
  sector: string | null;
  alt_text: string;
  classification_status: string;
  is_enabled: boolean;
  description: string | null;
};

const actionClass = "rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50";

function noticeFor(params: Record<string, string | string[] | undefined>) {
  if (params.visibility === "updated") return "Photo classification and homepage placement saved.";
  if (params.deleted === "1") return "Image removed.";
  return null;
}

function imageStatus(image: HomepageImageRow) {
  if (image.classification_status === "deleted") return "Removed";
  if (image.is_enabled) return "Published";
  if (image.classification_status === "processing") return "Ready for manual classification";
  if (image.classification_status === "failed") return "Ready for manual classification";
  return "Ready for manual classification";
}

export default async function HomepageImageManagementPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const supabase = createAdminClient();
  const readiness = await inspectHomepageImageReadiness(supabase);
  const { data, error } = await supabase
    .from("homepage_images")
    .select("id,original_filename,title,sector,alt_text,classification_status,is_enabled,description")
    .neq("classification_status", "deleted")
    .order("created_at", { ascending: false });
  const images = (data ?? []) as HomepageImageRow[];
  const notice = noticeFor(params);
  const actionError = typeof params.error === "string" ? params.error : null;
  const unavailableReason = readiness.checks
    .filter((check) => check.status !== "ready")
    .map((check) => check.label)
    .join(", ");

  return (
    <main className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-gray-900">Homepage images</h1>
        <p className="mt-1 text-sm text-gray-600">
          Classify each photograph manually and choose where it appears on the homepage.
        </p>
      </header>

      {notice && <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{notice}</p>}
      {actionError && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-900">{actionError}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-900">Images could not be loaded: {error.message}</p>}
      {!readiness.ready && (
        <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Uploads are temporarily unavailable because storage is not ready: {unavailableReason || "Check storage configuration."}
        </p>
      )}

      <HomepageImageUploadForm
        replacementFor={Array.isArray(params.replace) ? params.replace[0] : params.replace || ""}
        ready={readiness.ready}
        unavailableReason={unavailableReason}
      />

      <section aria-labelledby="image-list-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="image-list-heading" className="text-lg font-semibold text-gray-900">All uploaded photographs</h2>
          <span className="text-sm text-gray-500">{images.length} photographs</span>
        </div>
        {images.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">No photographs uploaded yet.</p>
        ) : (
          <div className="space-y-3">
            {images.map((image) => (
              <article key={image.id} className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-4 sm:flex-row">
                <div className="w-full shrink-0 sm:w-40">
                  <HomepageImagePreview id={image.id} alt={image.alt_text || image.original_filename} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="break-all font-semibold text-gray-900">{image.title || image.original_filename}</h3>
                    <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700">{imageStatus(image)}</span>
                    {image.sector && <span className="text-xs capitalize text-gray-500">{image.sector}</span>}
                  </div>
                  <form action={manuallyClassifyAndPublishHomepageImage} className="mt-3 flex flex-wrap items-end gap-3">
                    <input type="hidden" name="id" value={image.id} />
                    <label className="grid gap-1 text-xs font-semibold text-gray-600">
                      Classify as
                      <select name="sector" defaultValue={image.sector || "tourism"} className="min-w-36 rounded-lg border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900">
                        <option value="tourism">Tourism</option>
                        <option value="hospitality">Hospitality</option>
                        <option value="aviation">Aviation</option>
                      </select>
                    </label>
                    <label className="grid gap-1 text-xs font-semibold text-gray-600">
                      Publish to
                      <select name="destination" defaultValue={image.description === "homepage-placement:hero" ? "hero" : "categories"} className="min-w-44 rounded-lg border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900">
                        <option value="hero">Homepage slideshow</option>
                        <option value="categories">Category section below</option>
                      </select>
                    </label>
                    <button type="submit" className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900">
                      {image.is_enabled ? "Save placement" : "Classify & publish"}
                    </button>
                  </form>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a href={`/admin/homepage?replace=${image.id}#upload-photographs`} className={actionClass}>Replace Image</a>
                    <form action={deleteHomepageImage}>
                      <input type="hidden" name="id" value={image.id} />
                      <DeleteHomepageImageButton retryCleanup={false} />
                    </form>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
