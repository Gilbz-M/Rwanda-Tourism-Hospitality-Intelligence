export const instant = false;

import Link from "next/link";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import SiteHeader from "@/components/public/site-header";
import SiteFooter from "@/components/public/site-footer";

const INVESTMENT_PILLARS = [
  {
    number: "01",
    title: "Hospitality & Eco-Lodges",
    focus:
      "Secondary-city hotels, sustainable eco-lodges near Volcanoes, Nyungwe and Akagera, and mid-scale business accommodation serving growing regional travel.",
    diligence: "Occupancy evidence, land-use regulation, seasonality & ADR trends",
  },
  {
    number: "02",
    title: "MICE & Events Infrastructure",
    focus:
      "Conference services, event production, corporate hospitality, and integrated venues positioning Kigali and regional hubs as pan-African meeting destinations.",
    diligence: "Event calendar pipelines, delegate spend, venue utilisation",
  },
  {
    number: "03",
    title: "Aviation & Regional Connectivity",
    focus:
      "Airport-adjacent logistics, feeder connectivity, ground-handling ecosystems, and multi-destination East African tour packaging.",
    diligence: "Route economics, passenger throughput, regulatory agreements",
  },
  {
    number: "04",
    title: "Hospitality Skills & Digital Services",
    focus:
      "Vocational training academies, property-management technology, sustainable supply chains, and destination analytics services.",
    diligence: "Workforce demand gaps, digital adoption, institutional partnerships",
  },
];

export default async function OpportunitiesPage() {
  await connection();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("opportunities")
    .select("*")
    .limit(12);

  const liveOpportunities = error ? [] : (data ?? []);

  return (
    <main className="min-h-screen bg-[#f7f5ef] text-[#252b27]">
      <SiteHeader />

      <section className="bg-[#173d32] px-[7%] py-16 text-white">
        <div className="eyebrow">
          <span className="eyebrow-line" />
          INVESTMENT INTELLIGENCE
        </div>
        <h1 className="mt-4 font-['Playfair_Display',Georgia,serif] text-4xl font-medium sm:text-5xl">
          Opportunities &amp; <em className="text-[#b89a5b]">Market Gaps</em>
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#d5ddd7]">
          Research-backed perspectives on Rwanda&apos;s tourism, hospitality
          and aviation investment landscape. We distinguish evidence-supported
          conditions from unverified market speculation.
        </p>
      </section>

      <section className="space-y-12 px-[7%] py-12">
        <div className="grid gap-6 md:grid-cols-2">
          {INVESTMENT_PILLARS.map((pillar) => (
            <article
              key={pillar.number}
              className="border border-[#e5e2d8] bg-white p-7"
            >
              <span className="text-xs font-bold tracking-[0.2em] text-[#9a7b3e]">
                {pillar.number} / 04
              </span>
              <h2 className="mt-3 font-['Playfair_Display',Georgia,serif] text-2xl text-[#173d32]">
                {pillar.title}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#5e675e]">
                {pillar.focus}
              </p>
              <p className="mt-4 border-t border-[#eeece4] pt-3 text-xs text-[#777d75]">
                <strong className="text-[#173d32]">Due-diligence lens:</strong>{" "}
                {pillar.diligence}
              </p>
            </article>
          ))}
        </div>

        <section className="border border-[#e5e2d8] bg-white p-8">
          <h2 className="font-['Playfair_Display',Georgia,serif] text-2xl text-[#173d32]">
            Verified Opportunity Briefs
            {error ? " (unavailable)" : ` (${liveOpportunities.length})`}
          </h2>
          {error ? (
            <p role="status" className="mt-3 text-sm leading-relaxed text-amber-800">
              Live opportunity records could not be loaded. No zero-record
              conclusion is being inferred from this database error.
            </p>
          ) : liveOpportunities.length === 0 ? (
            <p className="mt-3 text-sm leading-relaxed text-[#777d75]">
              Opportunity dossiers are published only after human verification
              of primary regulatory, market and financial evidence. Contact our
              research desk via the{" "}
              <Link href="/portal" className="font-semibold text-[#173d32] underline">
                Research Request Portal
              </Link>{" "}
              to commission a tailored feasibility briefing.
            </p>
          ) : (
            <p className="mt-3 text-sm text-[#5e675e]">
              {liveOpportunities.length} opportunity record(s) registered.
            </p>
          )}
        </section>
      </section>

      <SiteFooter />
    </main>
  );
}
