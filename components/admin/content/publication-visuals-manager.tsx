"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  addPublicationVisual,
  reorderPublicationVisual,
  setPublicationVisualStatus,
  updatePublicationVisual,
} from "@/app/admin/content/[id]/visual-actions";

export type PublicationVisualItem = {
  id: string;
  publication_id: string;
  image_url: string;
  source_url: string | null;
  provider: string;
  photographer: string | null;
  license_name: string;
  license_url: string | null;
  attribution_text: string;
  alt_text: string;
  caption: string | null;
  relevance_note: string | null;
  display_order: number;
  status: string;
};

export default function PublicationVisualsManager({
  publicationId,
  locked,
  migrationMissing,
  visuals,
}: {
  publicationId: string;
  locked: boolean;
  migrationMissing: boolean;
  visuals: PublicationVisualItem[];
}) {
  const router = useRouter();
  const [discovering, setDiscovering] = useState(false);
  const [discoverMessage, setDiscoverMessage] = useState("");
  const [discoverError, setDiscoverError] = useState("");

  async function handleDiscover() {
    setDiscovering(true);
    setDiscoverMessage("");
    setDiscoverError("");

    try {
      const response = await fetch(
        `/api/admin/publications/${publicationId}/visuals/discover`,
        { method: "POST" }
      );
      const data = await response.json();

      if (!response.ok || !data.success) {
        setDiscoverError(data.error || "Visual discovery failed.");
        return;
      }

      setDiscoverMessage(data.message || "Visual evaluation completed.");
      router.refresh();
    } catch (err) {
      setDiscoverError(
        err instanceof Error ? err.message : "Network error during discovery."
      );
    } finally {
      setDiscovering(false);
    }
  }

  return (
    <section className="mt-8 rounded-xl border border-gray-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
            Visuals &amp; Attribution
          </p>
          <h2 className="mt-1 text-xl font-bold text-gray-900">
            Publication Photography &amp; Visuals
          </h2>
          <p className="mt-1 max-w-2xl text-xs text-gray-600">
            Only relevant, legitimately licensed visuals with preserved
            attribution appear in the published article. Approved visuals render
            in order below.
          </p>
        </div>

        {!locked && (
          <button
            type="button"
            disabled={discovering}
            onClick={() => void handleDiscover()}
            className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {discovering
              ? "Evaluating & searching..."
              : "Evaluate & Discover Licensed Visuals"}
          </button>
        )}
      </div>

      {migrationMissing && (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
          Run{" "}
          <code>supabase/migrations/20261229_publication_visuals.sql</code> in
          Supabase SQL Editor to persist and reorder publication visuals.
        </div>
      )}

      {discoverError && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          {discoverError}
        </div>
      )}
      {discoverMessage && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
          {discoverMessage}
        </div>
      )}

      {/* Existing visuals */}
      {visuals.length === 0 ? (
        <div className="mt-5 rounded-lg bg-gray-50 p-6 text-center text-xs text-gray-500">
          No visuals attached yet. Click &ldquo;Evaluate &amp; Discover Licensed
          Visuals&rdquo; or add an authorized visual below.
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {visuals.map((visual, idx) => (
            <article
              key={visual.id}
              className="grid gap-4 rounded-xl border border-gray-200 p-4 md:grid-cols-[240px_1fr]"
            >
              <div className="overflow-hidden rounded-lg bg-gray-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={visual.image_url}
                  alt={visual.alt_text}
                  className="h-44 w-full object-cover"
                />
                <div className="p-2 text-[11px] text-gray-600">
                  <div>
                    <strong>Provider:</strong> {visual.provider}
                  </div>
                  <div>
                    <strong>License:</strong> {visual.license_name}
                  </div>
                  {visual.source_url && (
                    <a
                      href={visual.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-800 underline"
                    >
                      Original source ↗
                    </a>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-gray-500">
                    Position #{idx + 1}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      visual.status === "approved"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {visual.status}
                  </span>
                </div>

                {!locked && (
                  <form action={updatePublicationVisual} className="space-y-2">
                    <input
                      type="hidden"
                      name="publication_id"
                      value={publicationId}
                    />
                    <input type="hidden" name="visual_id" value={visual.id} />

                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="block text-xs">
                        <span className="font-semibold text-gray-700">
                          Image URL (replace)
                        </span>
                        <input
                          name="image_url"
                          defaultValue={visual.image_url}
                          required
                          className="mt-1 w-full rounded border border-gray-300 px-2.5 py-1.5 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        <span className="font-semibold text-gray-700">
                          Source URL
                        </span>
                        <input
                          name="source_url"
                          defaultValue={visual.source_url || ""}
                          className="mt-1 w-full rounded border border-gray-300 px-2.5 py-1.5 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        <span className="font-semibold text-gray-700">
                          Photographer
                        </span>
                        <input
                          name="photographer"
                          defaultValue={visual.photographer || ""}
                          className="mt-1 w-full rounded border border-gray-300 px-2.5 py-1.5 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        <span className="font-semibold text-gray-700">
                          License
                        </span>
                        <input
                          name="license_name"
                          defaultValue={visual.license_name}
                          required
                          className="mt-1 w-full rounded border border-gray-300 px-2.5 py-1.5 text-xs"
                        />
                      </label>
                    </div>

                    <label className="block text-xs">
                      <span className="font-semibold text-gray-700">
                        Attribution text
                      </span>
                      <input
                        name="attribution_text"
                        defaultValue={visual.attribution_text}
                        required
                        className="mt-1 w-full rounded border border-gray-300 px-2.5 py-1.5 text-xs"
                      />
                    </label>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="block text-xs">
                        <span className="font-semibold text-gray-700">
                          Descriptive alt text
                        </span>
                        <input
                          name="alt_text"
                          defaultValue={visual.alt_text}
                          required
                          className="mt-1 w-full rounded border border-gray-300 px-2.5 py-1.5 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        <span className="font-semibold text-gray-700">
                          Caption
                        </span>
                        <input
                          name="caption"
                          defaultValue={visual.caption || ""}
                          className="mt-1 w-full rounded border border-gray-300 px-2.5 py-1.5 text-xs"
                        />
                      </label>
                    </div>

                    <button
                      type="submit"
                      className="rounded border border-gray-300 px-3 py-1 text-xs font-semibold text-gray-800 hover:bg-gray-50"
                    >
                      Save edits / replace
                    </button>
                  </form>
                )}

                {!locked && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-2">
                    <form action={setPublicationVisualStatus}>
                      <input
                        type="hidden"
                        name="publication_id"
                        value={publicationId}
                      />
                      <input type="hidden" name="visual_id" value={visual.id} />
                      <input
                        type="hidden"
                        name="status"
                        value={
                          visual.status === "approved" ? "draft" : "approved"
                        }
                      />
                      <button
                        type="submit"
                        className="rounded bg-emerald-800 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-900"
                      >
                        {visual.status === "approved"
                          ? "Revert to draft"
                          : "Approve for publication"}
                      </button>
                    </form>

                    {idx > 0 && (
                      <form action={reorderPublicationVisual}>
                        <input
                          type="hidden"
                          name="publication_id"
                          value={publicationId}
                        />
                        <input
                          type="hidden"
                          name="visual_id"
                          value={visual.id}
                        />
                        <input type="hidden" name="direction" value="up" />
                        <button
                          type="submit"
                          className="rounded border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50"
                        >
                          ↑ Move up
                        </button>
                      </form>
                    )}

                    {idx < visuals.length - 1 && (
                      <form action={reorderPublicationVisual}>
                        <input
                          type="hidden"
                          name="publication_id"
                          value={publicationId}
                        />
                        <input
                          type="hidden"
                          name="visual_id"
                          value={visual.id}
                        />
                        <input type="hidden" name="direction" value="down" />
                        <button
                          type="submit"
                          className="rounded border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50"
                        >
                          ↓ Move down
                        </button>
                      </form>
                    )}

                    <form action={setPublicationVisualStatus}>
                      <input
                        type="hidden"
                        name="publication_id"
                        value={publicationId}
                      />
                      <input type="hidden" name="visual_id" value={visual.id} />
                      <input type="hidden" name="status" value="removed" />
                      <button
                        type="submit"
                        className="rounded border border-red-200 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50"
                      >
                        Remove
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Manual addition form */}
      {!locked && !migrationMissing && (
        <details className="mt-6 rounded-lg border border-gray-200 bg-gray-50 p-4">
          <summary className="cursor-pointer text-xs font-semibold text-emerald-900">
            + Add authorized visual manually
          </summary>
          <form action={addPublicationVisual} className="mt-4 space-y-3">
            <input type="hidden" name="publication_id" value={publicationId} />
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                name="image_url"
                required
                placeholder="Direct Image URL (https://...)"
                className="rounded border border-gray-300 bg-white px-3 py-2 text-xs"
              />
              <input
                name="source_url"
                placeholder="Original Source Page URL"
                className="rounded border border-gray-300 bg-white px-3 py-2 text-xs"
              />
              <input
                name="photographer"
                placeholder="Photographer / Creator"
                className="rounded border border-gray-300 bg-white px-3 py-2 text-xs"
              />
              <input
                name="license_name"
                required
                placeholder="License (e.g. CC BY 4.0, CC0, Public Domain)"
                className="rounded border border-gray-300 bg-white px-3 py-2 text-xs"
              />
              <input
                name="alt_text"
                required
                placeholder="Descriptive alt text (accessibility)"
                className="rounded border border-gray-300 bg-white px-3 py-2 text-xs"
              />
              <input
                name="caption"
                placeholder="Caption (optional)"
                className="rounded border border-gray-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <input
              name="attribution_text"
              placeholder="Attribution line (optional; auto-generated if omitted)"
              className="w-full rounded border border-gray-300 bg-white px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
            >
              Attach Draft Visual
            </button>
          </form>
        </details>
      )}
    </section>
  );
}
