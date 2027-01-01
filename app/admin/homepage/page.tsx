import { createAdminClient } from "@/lib/supabase/admin";
import SectorImageSlideshow from "@/components/public/sector-image-slideshow";
import DeleteHomepageImageButton from "@/components/admin/homepage/delete-image-button";
import HomepageImageUploadForm from "@/components/admin/homepage/image-upload-form";
import HomepageImagePreview from "@/components/admin/homepage/image-preview";
import RefreshButton from "@/components/admin/homepage/refresh-button";
import { inspectHomepageImageReadiness } from "@/lib/homepage-images/readiness";
import {
  assignHomepageImageSector,
  deleteHomepageImage,
  moveHomepageImage,
  rejectHomepageImage,
  retryHomepageImageClassification,
  setHomepageSectorActive,
  setHomepageImageEnabled,
  updateHomepageAutomaticPublicationSettings,
  updateHomepageImageDetails,
} from "./actions";

type HomepageImageRow = {
  id: string;
  original_filename: string;
  title: string;
  description: string | null;
  mime_type: string;
  file_size_bytes: number;
  sector: string | null;
  alt_text: string;
  caption: string | null;
  classification_confidence: number | null;
  classification_reasoning: string | null;
  classification_uncertain: boolean;
  classification_method: string | null;
  classification_provider: string | null;
  classification_model: string | null;
  classification_status: string;
  classification_error: string | null;
  is_enabled: boolean;
  usage_rights_confirmed: boolean;
  classification_suitable: boolean | null;
  classification_privacy_flags: string[];
  classification_safety_flags: string[];
  publication_method: string | null;
  publication_decision_at: string | null;
  publication_decision_by: string | null;
  publication_decision_reason: string | null;
  classification_attempt_id: string | null;
  usage_rights_confirmed_at: string | null;
  usage_rights_confirmed_by: string | null;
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
    return `${params.uploaded} image${params.uploaded === "1" ? "" : "s"} uploaded.${typeof params.failed === "string" ? ` ${params.failed} batch item(s) failed.` : " Classification is queued and will be recovered automatically if initial delivery fails."}`;
  }
  if (params.updated === "1") return "Image details were updated.";
  if (params.sector === "updated") return "The image was assigned to the selected sector.";
  if (params.visibility === "updated") return "Homepage visibility was updated.";
  if (params.retry === "queued") return "Classification retry has been queued.";
  if (params.deleted === "1") return "The image and its stored file were deleted.";
  if (params.order === "updated") return "Homepage image order was updated.";
  if (params.settings === "updated") return "Automatic homepage publication settings were updated.";
  if (params.sectorStatus === "updated") return "Tourism sector availability was updated.";
  if (params.rejected === "1") return "The image was rejected and remains private.";
  return null;
}

function formatBytes(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function isPubliclyEligible(
  image: HomepageImageRow,
  activeSectors: Set<string>,
) {
  return image.classification_status === "classified" &&
    image.is_enabled &&
    Boolean(image.sector && activeSectors.has(image.sector)) &&
    image.usage_rights_confirmed &&
    image.classification_suitable === true &&
    image.classification_privacy_flags.length === 0 &&
    image.classification_safety_flags.length === 0 &&
    Boolean(image.publication_method) &&
    Boolean(image.alt_text?.trim());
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
    .select("id,original_filename,title,description,mime_type,file_size_bytes,sector,alt_text,caption,classification_confidence,classification_reasoning,classification_uncertain,classification_method,classification_provider,classification_model,classification_status,classification_error,is_enabled,display_order,created_at,usage_rights_confirmed,usage_rights_confirmed_at,usage_rights_confirmed_by,classification_suitable,classification_privacy_flags,classification_safety_flags,publication_method,publication_decision_at,publication_decision_by,publication_decision_reason,classification_attempt_id")
    .order("created_at", { ascending: false });
  const [settingsResult, sectorsResult, attemptsResult, eventsResult] = await Promise.all([
    supabase.from("homepage_image_settings").select("automatic_publication_enabled,confidence_threshold").eq("id", true).maybeSingle(),
    supabase.from("homepage_image_sectors").select("sector,is_active").order("sector"),
    supabase.from("homepage_image_classification_attempts").select("attempt_id,image_id,status,requested_by,provider,model,confidence,sector,suitable,privacy_flags,safety_flags,reasoning,decision_reason,error_code,created_at,started_at,finished_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("homepage_image_events").select("id,image_id,event_type,details,actor_id,created_at").order("created_at", { ascending: false }).limit(100),
  ]);
  const settings = settingsResult.data;
  const sectors = sectorsResult.data;
  const attempts = attemptsResult.data;
  const events = eventsResult.data;
  const images = (data || []) as HomepageImageRow[];
  const actorIds = Array.from(new Set([
    ...(attempts ?? []).map((attempt) => attempt.requested_by).filter(Boolean),
    ...(events ?? []).map((event) => event.actor_id).filter(Boolean),
    ...images.flatMap((image) => [image.publication_decision_by, image.usage_rights_confirmed_by]).filter(Boolean),
  ]));
  const actorResult = actorIds.length
    ? await supabase.from("profiles").select("id,display_name").in("id", actorIds)
    : { data: [], error: null };
  const actorNames = new Map((actorResult.data ?? []).map((profile) => [profile.id, profile.display_name || "Administrator"]));
  const dataLoadError = [error, settingsResult.error, sectorsResult.error, attemptsResult.error, eventsResult.error, actorResult.error]
    .find((item) => item !== null);
  const sectorRows = sectors ?? [];
  const activeSectors = new Set(sectorRows.filter((row) => row.is_active).map((row) => row.sector));
  const notice = noticeFor(params);
  const actionError = typeof params.error === "string" ? params.error : null;
  const search = firstParam(params.q).trim().toLocaleLowerCase();
  const selectedSector = firstParam(params.sector);
  const selectedStatus = firstParam(params.status);
  const selectedMethod = firstParam(params.method);
  const visibleImages = images.filter((image) => {
    if (image.classification_status === "deleted" && selectedStatus && selectedStatus !== "deleted") return false;
    if (selectedStatus === "deleted" && image.classification_status !== "deleted") return false;
    if (selectedSector && image.sector !== selectedSector) return false;
    if (selectedMethod && (image.classification_method ?? "none") !== selectedMethod) return false;
    if (selectedStatus === "visible" && !isPubliclyEligible(image, activeSectors)) return false;
    if (selectedStatus === "disabled" && image.is_enabled) return false;
    if (selectedStatus === "pending" && !["uploaded", "processing"].includes(image.classification_status)) return false;
    if (selectedStatus === "review" && !(image.classification_status === "classified" && !image.is_enabled)) return false;
    if (selectedStatus === "failed" && image.classification_status !== "failed") return false;
    if (search) {
      const searchable = [
        image.title,
        image.original_filename,
        image.description,
        image.alt_text,
        image.caption,
        image.classification_reasoning,
        image.classification_error,
        image.sector,
        image.classification_provider,
        image.classification_model,
      ].filter(Boolean).join(" ").toLocaleLowerCase();
      if (!searchable.includes(search)) return false;
    }
    return true;
  });
  const liveImages = images.filter((image) => image.classification_status !== "deleted");
  const statistics = [
    { label: "Total photographs", value: liveImages.length },
    { label: "Published photographs", value: liveImages.filter((image) => isPubliclyEligible(image, activeSectors)).length },
    { label: "Awaiting AI classification", value: liveImages.filter((image) => ["uploaded", "processing"].includes(image.classification_status)).length },
    { label: "Awaiting administrator review", value: liveImages.filter((image) => image.classification_status === "classified" && !image.is_enabled).length },
    { label: "Failed classifications", value: liveImages.filter((image) => image.classification_status === "failed").length },
    { label: "Disabled photographs", value: liveImages.filter((image) => !image.is_enabled).length },
  ];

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
            Manage the photographs used in the homepage sector slideshows. AI
            classification never guarantees publication: images must meet the
            configured safeguards, and administrators can review, edit, hide,
            or remove them at any time.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <a href="#upload-photographs" className={buttonClass}>Upload photographs</a>
          <RefreshButton />
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${readiness.ready ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-950"}`}>
            Storage {readiness.ready ? "ready" : "not ready"}
          </span>
        </div>
      </header>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}
      {actionError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {actionError}
        </div>
      )}

      {(error || !readiness.ready) && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950" aria-labelledby="readiness-heading">
          <h2 id="readiness-heading" className="font-semibold">Storage readiness requirements</h2>
          <p className="mt-2 leading-6">
            The homepage continues to use its existing sector illustrations whenever no eligible image is available. Uploads and automatic visibility remain unavailable until each requirement below is verified against the configured Supabase project.
          </p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {readiness.checks.map((check) => (
              <li key={check.key} className="rounded-lg border border-amber-200 bg-white/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{check.label}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold capitalize ${
                    check.status === "ready" ? "bg-emerald-100 text-emerald-900" :
                      check.status === "missing" || check.status === "misconfigured" ? "bg-red-100 text-red-900" :
                        "bg-amber-100 text-amber-950"
                  }`}>{check.status}</span>
                </div>
                <p className="mt-1 text-xs leading-5">{check.detail}</p>
                {check.status !== "ready" && <p className="mt-1 text-xs font-medium leading-5">{check.action}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {dataLoadError && readiness.schemaReady && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          Homepage image data could not be fully loaded: {dataLoadError.message}
        </div>
      )}

      <HomepageImageUploadForm
        activeSectors={Array.from(activeSectors) as ("tourism" | "hospitality" | "aviation")[]}
        ready={readiness.ready}
        unavailableReason={readiness.checks.filter((check) => check.status !== "ready").map((check) => check.label).join(", ")}
      />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {statistics.map((statistic) => (
          <article key={statistic.label} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-gray-600">{statistic.label}</p>
            <p className="mt-2 text-2xl font-semibold text-gray-900">{readiness.schemaReady ? statistic.value : "—"}</p>
          </article>
        ))}
      </section>

          <section className="grid gap-5 lg:grid-cols-2">
            <form action={updateHomepageAutomaticPublicationSettings} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-gray-900">Automatic publication safeguards</h2>
              <p className="mt-1 text-sm text-gray-600">Suspending this setting affects future AI decisions only. Existing photographs stay as they are until an administrator disables them.</p>
              <label className="mt-4 block"><span className={labelClass}>Minimum confidence (85–100%)</span>
                <input className={fieldClass} name="confidence_threshold" type="number" min="85" max="100" step="1" defaultValue={Math.round(Number(settings?.confidence_threshold ?? 0.85) * 100)} required disabled={!readiness.schemaReady || Boolean(settingsResult.error)} />
              </label>
              <label className="mt-4 flex items-center gap-2 text-sm text-gray-800">
                <input type="checkbox" name="automatic_publication_enabled" value="yes" defaultChecked={settings?.automatic_publication_enabled === true} disabled={!readiness.schemaReady || Boolean(settingsResult.error)} />
                Allow eligible AI-classified homepage photographs to appear publicly
              </label>
              <button className={`${buttonClass} mt-4 disabled:cursor-not-allowed disabled:opacity-50`} type="submit" disabled={!readiness.schemaReady || Boolean(settingsResult.error)}>Save safeguards</button>
            </form>
            <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-gray-900">Tourism sectors</h2>
              <p className="mt-1 text-sm text-gray-600">Inactive sectors cannot receive automatic publication. Existing images remain stored and hidden by the public eligibility check.</p>
              <div className="mt-3 space-y-2">
                {sectorRows.map((row) => <form key={row.sector} action={setHomepageSectorActive} className="flex items-center justify-between gap-3 rounded-lg border border-gray-100 px-3 py-2">
                  <span className="font-medium capitalize">{row.sector}</span><input type="hidden" name="sector" value={row.sector} /><input type="hidden" name="active" value={row.is_active ? "false" : "true"} />
                  <button className={`${secondaryClass} disabled:cursor-not-allowed disabled:opacity-50`} type="submit" disabled={!readiness.schemaReady || Boolean(sectorsResult.error)}>{row.is_active ? "Deactivate" : "Activate"}</button>
                </form>)}
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Slideshow preview</h2>
            <p className="mt-1 text-sm text-gray-600">Preview enabled, successfully classified photographs in each public sector panel.</p>
            <div className="mt-4 grid gap-5 md:grid-cols-3">
              {(["tourism", "hospitality", "aviation"] as const).map((sector) => (
                <div key={sector}>
                  <h3 className="font-semibold capitalize text-gray-900">{sector}</h3>
                  <SectorImageSlideshow
                    sector={sector}
                    images={images
                      .filter((image) => image.sector === sector && isPubliclyEligible(image, activeSectors))
                      .map((image) => ({ id: image.id, sector, alt_text: image.alt_text, caption: image.caption }))}
                    fallbackSrc={`/images/sector-${sector}.svg`}
                  />
                </div>
              ))}
            </div>
          </section>

          <section id="image-library" className="space-y-4 scroll-mt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-gray-900">
                Image library
              </h2>
              <span className="text-sm text-gray-500">{visibleImages.length} shown · {liveImages.length} photographs</span>
            </div>

            <form method="get" action="/admin/homepage" className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:grid-cols-2 xl:grid-cols-5">
              <label className="xl:col-span-2">
                <span className={labelClass}>Search images</span>
                <input className={fieldClass} type="search" name="q" defaultValue={firstParam(params.q)} placeholder="Title, filename, sector, or classification" />
              </label>
              <label>
                <span className={labelClass}>Sector</span>
                <select className={fieldClass} name="sector" defaultValue={selectedSector}>
                  <option value="">All sectors</option>
                  {(["tourism", "hospitality", "aviation"] as const).map((sector) => <option key={sector} value={sector}>{sector[0].toUpperCase() + sector.slice(1)}</option>)}
                </select>
              </label>
              <label>
                <span className={labelClass}>Status</span>
                <select className={fieldClass} name="status" defaultValue={selectedStatus}>
                  <option value="">All statuses</option>
                  <option value="visible">Publicly eligible</option>
                  <option value="disabled">Disabled / private</option>
                  <option value="pending">Awaiting classification</option>
                  <option value="review">Administrator review</option>
                  <option value="failed">Classification failed</option>
                  <option value="deleted">Deleted; cleanup pending</option>
                </select>
              </label>
              <label>
                <span className={labelClass}>Classification method</span>
                <select className={fieldClass} name="method" defaultValue={selectedMethod}>
                  <option value="">All methods</option>
                  <option value="ai">AI classified</option>
                  <option value="manual">Administrator assigned</option>
                  <option value="none">Not classified</option>
                </select>
              </label>
              <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-5">
                <button type="submit" className={buttonClass}>Apply filters</button>
                <a href="/admin/homepage#image-library" className={secondaryClass}>Clear filters</a>
              </div>
            </form>

            {visibleImages.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
                {liveImages.length === 0 ? "No homepage images have been uploaded." : "No images match these search and filter settings."}
              </div>
            ) : (
              <div className="grid gap-5 xl:grid-cols-2">
                {visibleImages.map((image) => (
                  <article
                    id={`image-${image.id}`}
                    className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm"
                    key={image.id}
                  >
                    <div className="grid gap-4 p-4 sm:grid-cols-[180px_1fr]">
                      {image.classification_status === "deleted" ? (
                        <div className="flex h-36 items-center justify-center rounded-lg bg-gray-100 px-4 text-center text-xs text-gray-600">
                          Hidden; file cleanup is pending.
                        </div>
                      ) : (
                        <HomepageImagePreview id={image.id} alt={image.alt_text || image.original_filename} />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h3 className="break-all font-semibold text-gray-900">
                            {image.title || image.original_filename}
                            </h3>
                            <p className="mt-1 text-xs text-gray-500">
                              {formatBytes(image.file_size_bytes)} · {image.mime_type}
                            </p>
                          </div>
                          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${image.publication_decision_reason?.startsWith("Rejected by administrator:") ? "bg-red-100 text-red-900" : "bg-gray-100 text-gray-700"}`}>
                            {image.publication_decision_reason?.startsWith("Rejected by administrator:") ? "rejected" : image.classification_status}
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
                          {image.classification_method && (
                            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                              {image.classification_method === "ai" ? "AI assigned" : "Admin assigned"}
                            </span>
                          )}
                          <span className={`rounded-full px-2.5 py-1 font-semibold ${isPubliclyEligible(image, activeSectors) ? "bg-green-100 text-green-900" : "bg-gray-100 text-gray-700"}`}>
                            {isPubliclyEligible(image, activeSectors) ? "Publicly eligible" : "Private / not eligible"}
                          </span>
                        </div>
                        {image.classification_reasoning && (
                          <p className="mt-3 text-sm leading-5 text-gray-600">
                            <span className="font-semibold text-gray-800">Classification note:</span>{" "}
                            {image.classification_reasoning}
                          </p>
                        )}
                        {image.classification_suitable === false && (
                          <span className="rounded-full bg-red-100 px-2.5 py-1 font-semibold text-red-900">Unsuitable image</span>
                        )}
                        {image.classification_privacy_flags.map((flag) => (
                          <span key={`privacy-${flag}`} className="rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-900">Privacy review: {flag}</span>
                        ))}
                        {image.classification_safety_flags.map((flag) => (
                          <span key={`safety-${flag}`} className="rounded-full bg-red-100 px-2.5 py-1 font-semibold text-red-900">Safety review: {flag}</span>
                        ))}
                        {image.classification_provider && image.classification_model && (
                          <p className="mt-2 text-xs text-gray-500">
                            AI model: {image.classification_provider} / {image.classification_model}
                          </p>
                        )}
                        <p className="mt-2 text-xs text-gray-600">
                          Rights confirmed: {image.usage_rights_confirmed ? "yes" : "no"} · Publication: {isPubliclyEligible(image, activeSectors) ? `${image.publication_method} and public` : "private"}
                        </p>
                        {image.usage_rights_confirmed_at && (
                          <p className="mt-1 text-xs text-gray-500">
                            Rights confirmed {new Date(image.usage_rights_confirmed_at).toLocaleString()}
                            {image.usage_rights_confirmed_by ? ` by ${actorNames.get(image.usage_rights_confirmed_by) || "an administrator"}` : ""}
                          </p>
                        )}
                        {image.publication_decision_at && (
                          <p className="mt-1 text-xs text-gray-500">
                            Decision {new Date(image.publication_decision_at).toLocaleString()}
                            {image.publication_decision_by ? ` by ${actorNames.get(image.publication_decision_by) || "an administrator"}` : ""}
                          </p>
                        )}
                        {image.publication_decision_reason && (
                          <p className="mt-2 text-xs leading-5 text-gray-600">Decision: {image.publication_decision_reason}</p>
                        )}
                        {image.classification_attempt_id && (
                          <p className="mt-1 break-all font-mono text-[11px] text-gray-500">
                            Attempt: {image.classification_attempt_id}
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
                      {image.classification_status !== "deleted" && (
                        <form action={updateHomepageImageDetails} className="grid gap-3 sm:grid-cols-2">
                          <input type="hidden" name="id" value={image.id} />
                          <label>
                            <span className={labelClass}>Image title</span>
                            <input className={fieldClass} name="title" defaultValue={image.title || image.original_filename} maxLength={180} required />
                          </label>
                          <label>
                            <span className={labelClass}>Description</span>
                            <input className={fieldClass} name="description" defaultValue={image.description || ""} maxLength={1000} />
                          </label>
                          <label>
                            <span className={labelClass}>Alternative text</span>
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
                            Save image details
                          </button>
                        </form>
                      )}

                      {image.classification_status !== "deleted" && (
                        <form action={assignHomepageImageSector} className="flex flex-wrap items-end gap-3">
                          <input type="hidden" name="id" value={image.id} />
                          <label className="min-w-48 flex-1">
                            <span className={labelClass}>Assign or change sector manually</span>
                            <select className={fieldClass} name="sector" defaultValue={image.sector || ""} required>
                              <option value="" disabled>Choose a sector</option>
                              {sectorRows.filter((row) => row.is_active).map((row) => <option key={row.sector} value={row.sector}>{row.sector[0].toUpperCase() + row.sector.slice(1)}</option>)}
                            </select>
                          </label>
                          <button type="submit" className={secondaryClass}>Save sector</button>
                        </form>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {["uploaded", "processing", "failed"].includes(image.classification_status) &&
                          (image.classification_status === "failed" || !image.classification_uncertain) && (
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
                              {!image.is_enabled && !(
                                image.classification_suitable === true && image.classification_privacy_flags.length === 0 && image.classification_safety_flags.length === 0
                              ) && (
                                <div className="mb-2 grid gap-2 text-xs text-gray-700 sm:grid-cols-2">
                                  <label className="flex gap-2"><input type="checkbox" name="manual_suitability_confirmed" value="yes" required />I reviewed this image and confirm it is suitable.</label>
                                  <label className="flex gap-2"><input type="checkbox" name="manual_safety_confirmed" value="yes" required />I confirm there are no unresolved privacy or safety concerns.</label>
                                </div>
                              )}
                              {!image.is_enabled && !image.usage_rights_confirmed && (
                                <label className="mb-2 flex gap-2 text-xs text-gray-700"><input type="checkbox" name="rights_confirmed" value="yes" required />I confirm rights or permission for public use.</label>
                              )}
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
                        {image.classification_status !== "deleted" && (
                          <form action={rejectHomepageImage} className="flex min-w-56 flex-1 items-end gap-2">
                            <input type="hidden" name="id" value={image.id} />
                            <label className="min-w-0 flex-1">
                              <span className="mb-1 block text-xs font-medium text-gray-700">Reject / keep private</span>
                              <input className={fieldClass} name="reason" maxLength={500} required placeholder="Reason for rejection" />
                            </label>
                            <button type="submit" className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-50">Reject</button>
                          </form>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-gray-900">Classification and publication history</h2>
            <p className="mt-1 text-sm text-gray-600">Recent administrator-visible events contain status and decision metadata, not image bytes or provider credentials.</p>
            <div className="mt-4 grid gap-5 lg:grid-cols-2">
              <div><h3 className="font-semibold">AI attempts</h3><ul className="mt-2 max-h-72 space-y-2 overflow-auto text-sm">
                {(attempts ?? []).map((attempt) => <li key={attempt.attempt_id} className="rounded-md bg-gray-50 p-2">
                  <span className="font-medium capitalize">{attempt.status}</span>{attempt.sector ? ` · ${attempt.sector}` : ""}{attempt.confidence !== null ? ` · ${Math.round(Number(attempt.confidence) * 100)}%` : ""}
                  <span className="block text-xs text-gray-500">{new Date(attempt.created_at).toLocaleString()} · {attempt.provider || "not started"}{attempt.model ? ` / ${attempt.model}` : ""}{attempt.requested_by ? ` · requested by ${actorNames.get(attempt.requested_by) || "administrator"}` : ""}</span>
                  {(attempt.started_at || attempt.finished_at) && <span className="block text-xs text-gray-500">{attempt.started_at ? `Started ${new Date(attempt.started_at).toLocaleString()}` : ""}{attempt.started_at && attempt.finished_at ? " · " : ""}{attempt.finished_at ? `Finished ${new Date(attempt.finished_at).toLocaleString()}` : ""}</span>}
                  {attempt.image_id && <a className="text-xs font-medium text-emerald-900 underline" href={`#image-${attempt.image_id}`}>Open image record</a>}
                  <span className="block break-all font-mono text-[11px] text-gray-500">Attempt {attempt.attempt_id}</span>
                  {attempt.decision_reason && <span className="block text-xs text-gray-600">{attempt.decision_reason}</span>}
                  {attempt.reasoning && <span className="block text-xs text-gray-600">{attempt.reasoning}</span>}
                  {(attempt.suitable === false || attempt.privacy_flags?.length || attempt.safety_flags?.length) && <span className="block text-xs font-medium text-amber-900">Suitability: {attempt.suitable === false ? "failed" : "passed"} · Privacy flags: {attempt.privacy_flags?.join(", ") || "none"} · Safety flags: {attempt.safety_flags?.join(", ") || "none"}</span>}
                  {attempt.error_code && <span className="block text-xs font-medium text-amber-800">Recovery state: {attempt.error_code.replaceAll("_", " ")}</span>}
                </li>)}
                {!attempts?.length && <li className="text-sm text-gray-500">No classification attempts recorded.</li>}
              </ul></div>
              <div><h3 className="font-semibold">Administrator actions</h3><ul className="mt-2 max-h-72 space-y-2 overflow-auto text-sm">
                {(events ?? []).map((event) => <li key={event.id} className="rounded-md bg-gray-50 p-2">
                  <span className="font-medium">{event.event_type.replaceAll("_", " ")}</span>
                  <span className="block text-xs text-gray-500">{new Date(event.created_at).toLocaleString()}{event.actor_id ? ` · ${actorNames.get(event.actor_id) || "administrator"}` : ""}</span>
                  {event.image_id && <a className="text-xs font-medium text-emerald-900 underline" href={`#image-${event.image_id}`}>Open image record</a>}
                  {event.details?.reason && <span className="block text-xs text-gray-600">{String(event.details.reason)}</span>}
                </li>)}
                {!events?.length && <li className="text-sm text-gray-500">No administrator events recorded.</li>}
              </ul></div>
            </div>
          </section>
    </div>
  );
}
