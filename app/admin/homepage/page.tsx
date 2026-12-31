import Image from "next/image";
import { createAdminClient } from "@/lib/supabase/admin";
import DeleteHomepageImageButton from "@/components/admin/homepage/delete-image-button";
import {
  deleteHomepageImage,
  moveHomepageImage,
  retryHomepageImageClassification,
  setHomepageImageEnabled,
  updateHomepageImageDetails,
  uploadHomepageImages,
} from "./actions";

type HomepageImageRow = {
  id: string;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  sector: string | null;
  alt_text: string;
  caption: string | null;
  classification_confidence: number | null;
  classification_reasoning: string | null;
  classification_uncertain: boolean;
  classification_status: string;
  classification_error: string | null;
  is_enabled: boolean;
  display_order: number;
  created_at: string;
};

const fieldClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900";
const labelClass = "mb-1 block text-sm font-medium text-gray-700";
const buttonClass =
  "rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900";
const secondaryClass =
  "rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50";

function noticeFor(params: Record<string, string | string[] | undefined>) {
  if (typeof params.uploaded === "string") {
    return `${params.uploaded} image${params.uploaded === "1" ? "" : "s"} uploaded. Automatic classification has been queued.`;
  }
  if (params.updated === "1") return "Image details were updated.";
  if (params.visibility === "updated") return "Homepage visibility was updated.";
  if (params.retry === "queued") return "Classification retry has been queued.";
  if (params.deleted === "1") return "The image and its stored file were deleted.";
  if (params.order === "updated") return "Homepage image order was updated.";
  return null;
}

function formatBytes(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default async function HomepageImageManagementPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("homepage_images")
    .select("id,original_filename,mime_type,file_size_bytes,sector,alt_text,caption,classification_confidence,classification_reasoning,classification_uncertain,classification_status,classification_error,is_enabled,display_order,created_at")
    .order("created_at", { ascending: false });
  const images = (data || []) as HomepageImageRow[];
  const notice = noticeFor(params);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-[0.18em] text-emerald-800">
            HOMEPAGE CONTENT
          </p>
          <h1 className="mt-2 text-3xl font-semibold text-gray-900">
            Sector image management
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-600">
            Upload tourism, hospitality or aviation photographs. Zeus analyzes
            each image and places it into the best-matching homepage slideshow.
            Successfully classified images are enabled automatically.
          </p>
        </div>
      </header>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      {error ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950">
          <h2 className="font-semibold">Homepage image storage is not available</h2>
          <p className="mt-2 leading-6">
            The homepage will continue using its existing sector illustrations.
            The database and private Storage setup must be approved and applied
            before uploads can be enabled.
          </p>
        </div>
      ) : (
        <>
          <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Upload photographs</h2>
            <p className="mt-1 text-sm text-gray-600">
              JPEG, PNG or WebP; up to 10 MB per image and two images per upload.
            </p>
            <form action={uploadHomepageImages} className="mt-4 flex flex-wrap items-end gap-4">
              <label className="min-w-60 flex-1">
                <span className={labelClass}>Select images</span>
                <input
                  className={`${fieldClass} file:mr-3 file:rounded-md file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-emerald-900`}
                  type="file"
                  name="images"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  required
                />
              </label>
              <button type="submit" className={buttonClass}>
                Upload and classify
              </button>
            </form>
          </section>

          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-gray-900">
                Uploaded images
              </h2>
              <span className="text-sm text-gray-500">{images.length} total</span>
            </div>

            {images.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
                No homepage images have been uploaded.
              </div>
            ) : (
              <div className="grid gap-5 xl:grid-cols-2">
                {images.map((image) => (
                  <article
                    className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm"
                    key={image.id}
                  >
                    <div className="grid gap-4 p-4 sm:grid-cols-[180px_1fr]">
                      {image.classification_status === "deleted" ? (
                        <div className="flex h-36 items-center justify-center rounded-lg bg-gray-100 px-4 text-center text-xs text-gray-600">
                          Hidden; file cleanup is pending.
                        </div>
                      ) : (
                        <Image
                          src={`/api/homepage-images/${image.id}`}
                          alt={image.alt_text || image.original_filename}
                          width={640}
                          height={360}
                          unoptimized
                          className="h-36 w-full rounded-lg bg-gray-100 object-cover"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h3 className="break-all font-semibold text-gray-900">
                              {image.original_filename}
                            </h3>
                            <p className="mt-1 text-xs text-gray-500">
                              {formatBytes(image.file_size_bytes)} · {image.mime_type}
                            </p>
                          </div>
                          <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold capitalize text-gray-700">
                            {image.classification_status}
                          </span>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2 text-xs">
                          {image.sector && (
                            <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold capitalize text-emerald-900">
                              {image.sector}
                            </span>
                          )}
                          {image.classification_confidence !== null && (
                            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-blue-900">
                              {Math.round(Number(image.classification_confidence) * 100)}% confidence
                            </span>
                          )}
                          {image.classification_uncertain && (
                            <span className="rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-900">
                              Low confidence
                            </span>
                          )}
                          <span className={`rounded-full px-2.5 py-1 font-semibold ${image.is_enabled ? "bg-green-100 text-green-900" : "bg-gray-100 text-gray-700"}`}>
                            {image.is_enabled ? "Visible on homepage" : "Hidden"}
                          </span>
                        </div>
                        {image.classification_reasoning && (
                          <p className="mt-3 text-sm leading-5 text-gray-600">
                            <span className="font-semibold text-gray-800">Zeus rationale:</span>{" "}
                            {image.classification_reasoning}
                          </p>
                        )}
                        {image.classification_error && (
                          <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                            {image.classification_error}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-4 border-t border-gray-100 p-4">
                      {image.classification_status === "classified" && (
                        <form action={updateHomepageImageDetails} className="grid gap-3 sm:grid-cols-2">
                          <input type="hidden" name="id" value={image.id} />
                          <label>
                            <span className={labelClass}>Accessible alt text</span>
                            <input
                              className={fieldClass}
                              name="alt_text"
                              defaultValue={image.alt_text}
                              maxLength={300}
                              required
                            />
                          </label>
                          <label>
                            <span className={labelClass}>Caption (optional)</span>
                            <input
                              className={fieldClass}
                              name="caption"
                              defaultValue={image.caption || ""}
                              maxLength={240}
                            />
                          </label>
                          <button type="submit" className={`${secondaryClass} sm:col-span-2 sm:justify-self-start`}>
                            Save text
                          </button>
                        </form>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {["uploaded", "processing", "failed"].includes(image.classification_status) && (
                          <form action={retryHomepageImageClassification}>
                            <input type="hidden" name="id" value={image.id} />
                            <button type="submit" className={secondaryClass}>
                              {image.classification_status === "processing" ? "Requeue classification" : "Retry classification"}
                            </button>
                          </form>
                        )}
                        {image.classification_status === "classified" && (
                          <>
                            <form action={setHomepageImageEnabled}>
                              <input type="hidden" name="id" value={image.id} />
                              <input
                                type="hidden"
                                name="enabled"
                                value={image.is_enabled ? "false" : "true"}
                              />
                              <button type="submit" className={secondaryClass}>
                                {image.is_enabled ? "Hide from homepage" : "Show on homepage"}
                              </button>
                            </form>
                            {image.is_enabled && (
                              <>
                                <form action={moveHomepageImage}>
                                  <input type="hidden" name="id" value={image.id} />
                                  <input type="hidden" name="direction" value="up" />
                                  <button type="submit" className={secondaryClass} aria-label="Move image earlier in slideshow">
                                    Move up
                                  </button>
                                </form>
                                <form action={moveHomepageImage}>
                                  <input type="hidden" name="id" value={image.id} />
                                  <input type="hidden" name="direction" value="down" />
                                  <button type="submit" className={secondaryClass} aria-label="Move image later in slideshow">
                                    Move down
                                  </button>
                                </form>
                              </>
                            )}
                          </>
                        )}
                        <form action={deleteHomepageImage}>
                          <input type="hidden" name="id" value={image.id} />
                          <DeleteHomepageImageButton
                            retryCleanup={image.classification_status === "deleted"}
                          />
                        </form>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
