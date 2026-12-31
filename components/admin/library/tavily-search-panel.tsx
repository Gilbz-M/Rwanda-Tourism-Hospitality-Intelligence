"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type SearchSourceItem = {
  title: string;
  url: string;
  organisation: string | null;
  publicationDate: string | null;
  quality: "primary_official" | "reputable_secondary" | "other";
  relevance: number | null;
  saved: boolean;
};

type SearchResponse = {
  success: boolean;
  message?: string;
  error?: string;
  retrieved?: number;
  saved?: number;
  duplicatesSkipped?: number;
  creditsUsed?: number | null;
  sources?: SearchSourceItem[];
};

function qualityBadge(quality: SearchSourceItem["quality"]) {
  switch (quality) {
    case "primary_official":
      return {
        label: "Primary official",
        className: "bg-emerald-100 text-emerald-900",
      };
    case "reputable_secondary":
      return {
        label: "Reputable secondary",
        className: "bg-blue-100 text-blue-900",
      };
    default:
      return {
        label: "Other source",
        className: "bg-gray-100 text-gray-700",
      };
  }
}

export default function TavilySearchPanel() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SearchResponse | null>(null);

  async function handleSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmed = query.trim();
    if (!trimmed) {
      setError("Enter a Rwanda tourism research query.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const response = await fetch("/api/admin/research/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed }),
      });

      const data = (await response.json()) as SearchResponse;

      if (!response.ok || !data.success) {
        setError(data.error || "External research search failed.");
        return;
      }

      setResult(data);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error while searching external sources."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-xl border border-emerald-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">
            Discover external research sources (Tavily)
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Prioritises official primary institutions (RDB, NISR, BNR, World
            Bank, UN Tourism) and excludes social media. All newly saved sources
            remain <span className="font-semibold">unverified</span> until human
            review.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSearch}
        className="mt-4 flex flex-col gap-3 sm:flex-row"
      >
        <input
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          maxLength={1200}
          placeholder="e.g. Rwanda tourism revenue and international arrivals 2024 2025 RDB NISR"
          className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
          aria-label="External research search query"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Searching..." : "Search & save sources"}
        </button>
      </form>

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-4 space-y-3 rounded-lg border border-emerald-100 bg-emerald-50/50 p-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-emerald-950">
            <span>
              Retrieved: <strong>{result.retrieved ?? 0}</strong>
            </span>
            <span>
              New saved: <strong>{result.saved ?? 0}</strong>
            </span>
            <span>
              Duplicates skipped:{" "}
              <strong>{result.duplicatesSkipped ?? 0}</strong>
            </span>
            {typeof result.creditsUsed === "number" && (
              <span>
                Tavily credits: <strong>{result.creditsUsed}</strong>
              </span>
            )}
          </div>

          {result.sources && result.sources.length > 0 && (
            <ul className="space-y-2">
              {result.sources.map((item) => {
                const badge = qualityBadge(item.quality);
                return (
                  <li
                    key={item.url}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-gray-200 bg-white p-3 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-emerald-900 underline"
                      >
                        {item.title}
                      </a>
                      <p className="mt-1 text-xs text-gray-600">
                        {item.organisation || "Organisation not identified"}
                        {" · "}
                        Published: {item.publicationDate || "Not supplied"}
                        {typeof item.relevance === "number"
                          ? ` · Relevance: ${item.relevance.toFixed(2)}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          item.saved
                            ? "bg-amber-100 text-amber-800"
                            : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {item.saved ? "Saved (unverified)" : "Already in library"}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
