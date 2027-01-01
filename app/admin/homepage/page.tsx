import { createAdminClient } from "@/lib/supabase/admin";
import DeleteHomepageImageButton from "@/components/admin/homepage/delete-image-button";
import HomepageImageUploadForm from "@/components/admin/homepage/image-upload-form";
import HomepageImagePreview from "@/components/admin/homepage/image-preview";
import { inspectHomepageImageReadiness } from "@/lib/homepage-images/readiness";
import {
  deleteHomepageImage,
  setHomepageImageEnabled,
} from "./actions";

type HomepageImageRow = {
  id: string;
  original_filename: string;
  title: string;
  sector: string | null;
  alt_text: string;
  classification_status: string;
  is_enabled: boolean;
  publication_decision_reason: string | null;
  classification_error: string | null;
};

const actionClass =
  "rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50";
const dangerClass =
  "rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-50";

function noticeFor(params: Record<string, string | string[] | undefined>) {
  if (typeof params.uploaded === "string") {
    return `${params.uploaded} image${params.uploaded === "1" ? "" : "s"} uploaded. AI classification will publish each photo automatically when all required checks pass.`;
  }
  if (params.visibility === "updated") return "Image visibility updated.";
  if (params.deleted === "1") return "Image removed.";
  return null;
}

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function imageStatus(image: HomepageImageRow) {
  if (image.classification_status === "deleted") return "Removed";
  if (image.classification_status === "uploaded" || image.classification_status === "processing") return "AI checking";
  if (image.classification_status === "failed") return "Check failed";
  if (image.is_enabled) return "Active on homepage";
  return "Private";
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
    .select("id,original_filename,title,sector,alt_text,classification_status,is_enabled")
    .eq("classification_status", "classified")\n    .eq("is_enabled", true)\n    .order("created_at", { ascending: false });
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
          Upload and manage the photographs shown on the homepage.
        </p>
      </header>

      {notice && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </p>
      )}
      {actionError && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-900">
          {actionError}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-900">
          Images could not be loaded: {error.message}
        </p>
      )}
      {!readiness.ready && (
        <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-950">
          Uploads are temporarily unavailable because storage is not ready: {unavailableReason || "Check storage configuration."}
        </p>
      )}

      <HomepageImageUploadForm
        replacementFor={firstParam(params.replace)}
        ready={readiness.ready}
        unavailableReason={unavailableReason}
      />

      <section aria-labelledby="image-list-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="image-list-heading" className="text-lg font-semibold text-gray-900">Uploaded images</h2>
          <span className="text-sm text-gray-500">{images.filter((image) => image.classification_status !== "deleted").length} images</span>
        </div>

        {images.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
            No images uploaded yet.
          </p>
        ) : (
          <div className="space-y-3">
            {images.map((image) => {
              const removed = image.classification_status === "deleted";
              const reason = image.classification_error || image.publication_decision_reason;
              return (
                <article key={image.id} className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-4 sm:flex-row">
                  <div className="w-full shrink-0 sm:w-40">
                    {removed ? (
                      <div className="flex h-28 items-center justify-center rounded-lg bg-gray-100 text-xs text-gray-500">Image removed</div>
                    ) : (
                      <HomepageImagePreview id={image.id} alt={image.alt_text || image.original_filename} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="break-all font-semibold text-gray-900">{image.title || image.original_filename}</h3>
                      <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700">{imageStatus(image)}</span>
                      {image.sector && <span className="text-xs capitalize text-gray-500">{image.sector}</span>}
                    </div>
                    {!removed && reason && (
                      <p className="mt-2 text-sm leading-5 text-gray-600">{reason}</p>
                    )}
                    {!removed && !reason && image.classification_status === "processing" && (
                      <p className="mt-2 text-sm text-gray-500">AI checks are running. This image is not visible to visitors yet.</p>
                    )}
                    {!removed && image.classification_status === "classified" && !image.is_enabled && (
                      <p className="mt-2 text-sm text-gray-500">This image is private and is not currently shown on the homepage.</p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {!removed && image.classification_status === "classified" && (
                        <form action={setHomepageImageEnabled}>
                          <input type="hidden" name="id" value={image.id} />
                          <input type="hidden" name="enabled" value={image.is_enabled ? "false" : "true"} />
                          <button type="submit" className={actionClass}>{image.is_enabled ? "Deactivate" : "Activate"}</button>
                        </form>
                      )}
                      {!removed && (
                        <a href={`/admin/homepage?replace=${image.id}#upload-photographs`} className={actionClass}>Replace Image</a>
                      )}
                      <form action={deleteHomepageImage}>
                        <input type="hidden" name="id" value={image.id} />
                        <DeleteHomepageImageButton retryCleanup={removed} />
                      </form>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
