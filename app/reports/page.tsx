export const instant = false;

import Link from "next/link";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import SiteHeader from "@/components/public/site-header";
import SiteFooter from "@/components/public/site-footer";

const EAST_AFRICA_INDICATORS = [
  {
    dimension: "International visitor arrivals",
    sources: "RDB, NISR, Kenya KNBS, Tanzania NBS, Uganda UBOS, UN Tourism",
    status: "Framework only — no live indicator displayed",
  },
  {
    dimension: "Tourism receipts & export earnings",
    sources: "National Bank of Rwanda (BNR), World Bank, UN Tourism",
    status: "Framework only — no live indicator displayed",
  },
  {
    dimension: "Hotel occupancy & accommodation supply",
    sources: "RDB Tourism Licensing, NISR, WTTC",
    status: "Framework only — no live indicator displayed",
  },
  {
    dimension: "Aviation connectivity & seat capacity",
    sources: "ICAO, IATA, RCAA, RwandAir disclosures",
    status: "Framework only — no live indicator displayed",
  },
  {
    dimension: "MICE & business tourism performance",
    sources: "Rwanda Convention Bureau (RCB), RDB annual reports",
    status: "Framework only — no live indicator displayed",
  },
];

const OFFICIAL_INSTITUTIONS = [
  { name: "Rwanda Development Board (RDB)", url: "https://rdb.rw" },
  {
    name: "National Institute of Statistics of Rwanda (NISR)",
    url: "https://www.statistics.gov.rw",
  },
  { name: "National Bank of Rwanda (BNR)", url: "https://www.bnr.rw" },
  { name: "World Bank Open Data", url: "https://data.worldbank.org" },
  { name: "UN Tourism (UNWTO)", url: "https://www.unwto.org" },
  { name: "African Development Bank (AfDB)", url: "https://www.afdb.org" },
];

export default async function ReportsPage() {
  await connection();
  const supabase = await createClient();

  const reportsRes = await supabase
    .from("reports")
    .select("id", { count: "exact", head: true })
    .eq("status", "published")
    .eq("access_level", "public");

  const reportCount = reportsRes.error ? null : (reportsRes.count ?? 0);

  return (
    <main className="min-h-screen bg-[#f7f5ef] text-[#252b27]">
      <SiteHeader />

      <section className="bg-[#173d32] px-[7%] py-16 text-white">
        <div className="eyebrow">
          <span className="eyebrow-line" />
          EVIDENCE &amp; BENCHMARKS
        </div>
        <h1 className="mt-4 font-['Playfair_Display',Georgia,serif] text-4xl font-medium sm:text-5xl">
          Data &amp; <em className="text-[#b89a5b]">Reports</em>
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#d5ddd7]">
          Structured tourism, hospitality and aviation indicators for Rwanda
          and East Africa. We never publish placeholder or unverified figures.
        </p>
      </section>

      <section className="space-y-12 px-[7%] py-12">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="border border-[#e5e2d8] bg-white p-6">
            <div className="text-xs font-bold uppercase tracking-wider text-[#9a7b3e]">
              Report records
            </div>
            <div className="mt-2 font-['Playfair_Display',Georgia,serif] text-3xl text-[#173d32]">
              {reportCount ?? "—"}
            </div>
          </div>
          <div className="border border-[#e5e2d8] bg-white p-6">
            <div className="text-xs font-bold uppercase tracking-wider text-[#9a7b3e]">
              Evidence standard
            </div>
            <div className="mt-2 font-['Playfair_Display',Georgia,serif] text-2xl text-[#173d32]">
              Human review
            </div>
          </div>
          <div className="border border-[#e5e2d8] bg-white p-6">
            <div className="text-xs font-bold uppercase tracking-wider text-[#9a7b3e]">
              Benchmark markets
            </div>
            <div className="mt-2 font-['Playfair_Display',Georgia,serif] text-3xl text-[#173d32]">
              Rwanda · EAC
            </div>
          </div>
        </div>

        {reportsRes.error && (
          <p role="status" className="-mt-8 text-sm text-amber-800">
            The public report count could not be loaded. A dash means the
            value is unavailable, not zero.
          </p>
        )}

        {/* Regional benchmark tracker */}
        <section className="border border-[#e5e2d8] bg-white p-8">
          <h2 className="font-['Playfair_Display',Georgia,serif] text-3xl text-[#173d32]">
            East Africa Comparative Indicator Framework
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#777d75]">
            Comparative datasets across Rwanda, Kenya, Tanzania and Uganda are
            displayed only after source excerpts are verified by a human
            reviewer. No synthetic or estimated statistics are substituted.
          </p>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#e5e2d8] text-xs uppercase tracking-wider text-[#777d75]">
                  <th className="py-3 pr-4">Indicator Dimension</th>
                  <th className="py-3 pr-4">Primary Official Sources</th>
                  <th className="py-3">Verification Status</th>
                </tr>
              </thead>
              <tbody>
                {EAST_AFRICA_INDICATORS.map((row) => (
                  <tr
                    key={row.dimension}
                    className="border-b border-[#eeece4] last:border-b-0"
                  >
                    <td className="py-4 pr-4 font-semibold text-[#173d32]">
                      {row.dimension}
                    </td>
                    <td className="py-4 pr-4 text-[#5e675e]">{row.sources}</td>
                    <td className="py-4">
                      <span className="inline-block bg-[#eeece4] px-2.5 py-1 text-xs font-medium text-[#515950]">
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Primary institutional directory */}
        <section>
          <h2 className="font-['Playfair_Display',Georgia,serif] text-2xl text-[#173d32]">
            Core Primary Source Institutions
          </h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {OFFICIAL_INSTITUTIONS.map((inst) => (
              <a
                key={inst.url}
                href={inst.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between border border-[#e5e2d8] bg-white p-4 text-sm font-semibold text-[#173d32] transition hover:border-[#b89a5b]"
              >
                <span>{inst.name}</span>
                <span aria-hidden="true" className="text-[#b89a5b]">
                  ↗
                </span>
              </a>
            ))}
          </div>
        </section>

        {/* Premium reports roadmap notice */}
        <section className="border-l-4 border-[#b89a5b] bg-[#eeece4] p-7">
          <h2 className="font-['Playfair_Display',Georgia,serif] text-2xl text-[#173d32]">
            Institutional Subscriptions &amp; Premium Reports
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#515950]">
            Custom sector briefings, investment dossiers and quarterly datasets
            are prepared on request. Commercial subscriptions and online
            payments will launch once verified report editions are published.
          </p>
          <Link
            href="/portal"
            className="mt-4 inline-block bg-[#173d32] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#102d25]"
          >
            Request a custom briefing ↗
          </Link>
        </section>
      </section>

      <SiteFooter />
    </main>
  );
}
