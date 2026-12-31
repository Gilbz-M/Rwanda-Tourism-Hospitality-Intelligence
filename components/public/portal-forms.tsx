"use client";

import { useState } from "react";

type PlanResult = {
  title: string;
  method: string;
  chapters: string[];
  recommendedSources: Array<{ name: string; url: string; note: string }>;
  integrityChecklist: string[];
};

const SOURCE_DIRECTORY = [
  {
    name: "Rwanda Development Board (RDB)",
    url: "https://rdb.rw",
    note: "Official tourism annual reports, licensing & investment briefings.",
  },
  {
    name: "National Institute of Statistics of Rwanda (NISR)",
    url: "https://www.statistics.gov.rw",
    note: "GDP contribution, employment, trade-in-services & macro indicators.",
  },
  {
    name: "National Bank of Rwanda (BNR)",
    url: "https://www.bnr.rw",
    note: "Balance of payments, travel receipts & foreign exchange data.",
  },
  {
    name: "World Bank Open Data",
    url: "https://data.worldbank.org",
    note: "Cross-country East Africa comparative indicators.",
  },
  {
    name: "UN Tourism (UNWTO)",
    url: "https://www.unwto.org",
    note: "Global & regional tourism barometer and statistical definitions.",
  },
];

function buildDissertationPlan(topic: string, level: string, method: string): PlanResult {
  const cleanTopic = topic.trim();

  const methodGuidance =
    method === "quantitative"
      ? "Quantitative Secondary Data Analysis (time-series indicators, descriptive & regression testing using verified RDB/NISR/BNR/World Bank tables)"
      : method === "qualitative"
        ? "Qualitative Case Study & Institutional Policy Review (document analysis & ethical semi-structured interviews with verified consent)"
        : "Mixed-Methods Design (combining official macro indicators with contextual stakeholder interviews or institutional document coding)";

  return {
    title: `${cleanTopic} (${level})`,
    method: methodGuidance,
    chapters: [
      `Chapter 1 — Introduction: Background on Rwanda's tourism/hospitality context, problem statement for "${cleanTopic}", research objectives, questions, scope, and significance.`,
      "Chapter 2 — Literature Review: Conceptual framework, peer-reviewed empirical studies (verify DOIs directly), Rwanda & East Africa policy landscape, and identified research gap.",
      `Chapter 3 — Research Methodology: Justification for ${method} approach, data sources, sampling/inclusion criteria, analytical techniques, validity/reliability, and ethics.`,
      "Chapter 4 — Findings & Evidence Presentation: Report ONLY verified primary or secondary data with exact tables, units, years, and source citations.",
      "Chapter 5 — Discussion, Recommendations & Limitations: Link findings back to Chapter 2 literature, acknowledge missing data or contradictions, and state actionable institutional implications.",
    ],
    recommendedSources: SOURCE_DIRECTORY,
    integrityChecklist: [
      "Every statistic must cite the exact original institutional publication, year, and table/page.",
      "Never cite a secondary summary in place of a primary official publication.",
      "Verify all DOIs, URLs, and author names directly in the original source.",
      "Clearly separate observed empirical evidence from your interpretation or recommendations.",
    ],
  };
}

export default function PortalForms() {
  // Research request form state
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [organisation, setOrganisation] = useState("");
  const [sector, setSector] = useState("tourism");
  const [topicTitle, setTopicTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [targetTimeline, setTargetTimeline] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState("");
  const [submitError, setSubmitError] = useState("");

  // Dissertation assistant state
  const [dissTopic, setDissTopic] = useState("");
  const [dissLevel, setDissLevel] = useState("Master's Dissertation");
  const [dissMethod, setDissMethod] = useState("mixed");
  const [plan, setPlan] = useState<PlanResult | null>(null);

  async function handleRequestSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitMessage("");
    setSubmitError("");

    try {
      const response = await fetch("/api/public/research-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          email,
          organisation,
          sector,
          topicTitle,
          brief,
          targetTimeline,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        setSubmitError(data.error || "Could not submit your request.");
        return;
      }

      setSubmitMessage(
        data.message || "Research request submitted for human review."
      );
      setFullName("");
      setEmail("");
      setOrganisation("");
      setTopicTitle("");
      setBrief("");
      setTargetTimeline("");
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Network error submitting request."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleGeneratePlan(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (dissTopic.trim().length < 5) return;
    setPlan(buildDissertationPlan(dissTopic, dissLevel, dissMethod));
  }

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      {/* Commissioned Research Request Form */}
      <section className="border border-[#e5e2d8] bg-white p-7">
        <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#9a7b3e]">
          Research Desk Intake
        </div>
        <h2 className="mt-2 font-['Playfair_Display',Georgia,serif] text-3xl text-[#173d32]">
          Submit a Research Request
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#777d75]">
          Request an evidence-based market briefing, investment assessment, or
          dataset compilation. All submissions are reviewed by our human team.
        </p>

        <form onSubmit={handleRequestSubmit} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#173d32]">
                Full name *
              </span>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full border border-[#c8c4b7] px-3 py-2 text-sm text-[#252b27]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#173d32]">
                Email address *
              </span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-[#c8c4b7] px-3 py-2 text-sm text-[#252b27]"
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#173d32]">
                Organisation / Institution
              </span>
              <input
                type="text"
                value={organisation}
                onChange={(e) => setOrganisation(e.target.value)}
                className="w-full border border-[#c8c4b7] px-3 py-2 text-sm text-[#252b27]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#173d32]">
                Sector
              </span>
              <select
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                className="w-full border border-[#c8c4b7] bg-white px-3 py-2 text-sm text-[#252b27]"
              >
                <option value="tourism">Tourism</option>
                <option value="hospitality">Hospitality</option>
                <option value="aviation">Aviation</option>
                <option value="investment">Investment intelligence</option>
                <option value="dissertation">Academic / Dissertation</option>
                <option value="other">Other</option>
              </select>
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#173d32]">
              Research topic or question *
            </span>
            <input
              type="text"
              required
              minLength={5}
              value={topicTitle}
              onChange={(e) => setTopicTitle(e.target.value)}
              placeholder="e.g. Kigali MICE hotel capacity outlook 2025–2027"
              className="w-full border border-[#c8c4b7] px-3 py-2 text-sm text-[#252b27]"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#173d32]">
              Scope &amp; objectives *
            </span>
            <textarea
              required
              minLength={20}
              rows={4}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder="Describe the research scope, target geography, decisions supported, and expected deliverable format."
              className="w-full border border-[#c8c4b7] px-3 py-2 text-sm text-[#252b27]"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#173d32]">
              Target timeline (optional)
            </span>
            <input
              type="text"
              value={targetTimeline}
              onChange={(e) => setTargetTimeline(e.target.value)}
              placeholder="e.g. 4 weeks"
              className="w-full border border-[#c8c4b7] px-3 py-2 text-sm text-[#252b27]"
            />
          </label>

          {submitError && (
            <div className="border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {submitError}
            </div>
          )}
          {submitMessage && (
            <div className="border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              {submitMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="bg-[#173d32] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#102d25] disabled:opacity-60"
          >
            {submitting ? "Submitting..." : "Submit research request"}
          </button>
        </form>
      </section>

      {/* AI Dissertation Planning Assistant */}
      <section className="border border-[#e5e2d8] bg-white p-7">
        <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#9a7b3e]">
          Academic Research Support
        </div>
        <h2 className="mt-2 font-['Playfair_Display',Georgia,serif] text-3xl text-[#173d32]">
          Dissertation Structure Planner
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#777d75]">
          Generate an evidence-first chapter structure, methodology plan, and
          verified primary-source checklist. This planner never fabricates
          citations, statistics, or fieldwork.
        </p>

        <form onSubmit={handleGeneratePlan} className="mt-6 space-y-4">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[#173d32]">
              Dissertation topic *
            </span>
            <input
              type="text"
              required
              minLength={5}
              value={dissTopic}
              onChange={(e) => setDissTopic(e.target.value)}
              placeholder="e.g. Service quality and repeat visitation in Kigali boutique hotels"
              className="w-full border border-[#c8c4b7] px-3 py-2 text-sm text-[#252b27]"
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#173d32]">
                Academic level
              </span>
              <select
                value={dissLevel}
                onChange={(e) => setDissLevel(e.target.value)}
                className="w-full border border-[#c8c4b7] bg-white px-3 py-2 text-sm text-[#252b27]"
              >
                <option>Undergraduate Thesis</option>
                <option>Master&apos;s Dissertation</option>
                <option>Doctoral Proposal</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#173d32]">
                Methodology
              </span>
              <select
                value={dissMethod}
                onChange={(e) => setDissMethod(e.target.value)}
                className="w-full border border-[#c8c4b7] bg-white px-3 py-2 text-sm text-[#252b27]"
              >
                <option value="mixed">Mixed methods</option>
                <option value="quantitative">Quantitative</option>
                <option value="qualitative">Qualitative</option>
              </select>
            </label>
          </div>

          <button
            type="submit"
            className="border border-[#173d32] bg-[#f7f5ef] px-6 py-2.5 text-sm font-semibold text-[#173d32] hover:bg-[#173d32] hover:text-white"
          >
            Build dissertation structure
          </button>
        </form>

        {plan && (
          <div className="mt-6 space-y-5 border-t border-[#e5e2d8] pt-5 text-sm">
            <div>
              <h3 className="font-semibold text-[#173d32]">{plan.title}</h3>
              <p className="mt-1 text-xs text-[#5e675e]">
                <strong>Approach:</strong> {plan.method}
              </p>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#9a7b3e]">
                Recommended Chapters
              </h4>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-[#252b27]">
                {plan.chapters.map((chapter) => (
                  <li key={chapter}>{chapter}</li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#9a7b3e]">
                Verified Primary Source Starting Points
              </h4>
              <ul className="mt-2 space-y-1.5 text-xs">
                {plan.recommendedSources.map((src) => (
                  <li key={src.url}>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#173d32] underline"
                    >
                      {src.name} ↗
                    </a>{" "}
                    — <span className="text-[#5e675e]">{src.note}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-[#eeece4] p-4 text-xs text-[#515950]">
              <strong className="text-[#173d32]">Academic Integrity Rules:</strong>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                {plan.integrityChecklist.map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
