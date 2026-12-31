import Link from "next/link";
import SiteHeader from "@/components/public/site-header";
import SiteFooter from "@/components/public/site-footer";

const PILLARS = [
  {
    name: "Primary Source Research",
    role: "Retrieves official national statistics, institutional reports and regulatory datasets.",
  },
  {
    name: "Industry & Market Analysis",
    role: "Examines sector performance, demand trends and East African regional positioning.",
  },
  {
    name: "Investment & Feasibility Review",
    role: "Evaluates market conditions, commercial opportunities, constraints and risk factors.",
  },
  {
    name: "Critical Methodological Review",
    role: "Challenges weak assumptions, data gaps and unsupported conclusions.",
  },
  {
    name: "Fact & Citation Verification",
    role: "Checks every factual claim against exact source excerpts and flags contradictions.",
  },
  {
    name: "Editorial Governance",
    role: "Structures verified findings into institutional publications subject to human approval.",
  },
];

export default function AboutPage() {
  return (
    <main className="min-h-screen bg-[#f7f5ef] text-[#252b27]">
      <SiteHeader />

      <section className="bg-[#173d32] px-[7%] py-16 text-white">
        <div className="eyebrow">
          <span className="eyebrow-line" />
          INSTITUTIONAL MANDATE
        </div>
        <h1 className="mt-4 font-['Playfair_Display',Georgia,serif] text-4xl font-medium sm:text-5xl">
          Evidence Before <em className="text-[#b89a5b]">Opinion.</em>
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#d5ddd7]">
          Rwanda Tourism &amp; Hospitality Intelligence is an independent
          research and market intelligence institution serving researchers,
          policymakers, investors, operators and development partners.
        </p>
      </section>

      <section className="space-y-12 px-[7%] py-14">
        <div className="grid gap-8 md:grid-cols-2">
          <div className="border border-[#e5e2d8] bg-white p-7">
            <h2 className="font-['Playfair_Display',Georgia,serif] text-2xl text-[#173d32]">
              What We Are
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#5e675e]">
              An institutional intelligence hub covering tourism, hospitality
              and aviation in Rwanda with regional comparison across East
              Africa and the African continent. Every published claim is
              traceable to an exact excerpt from a registered source.
            </p>
          </div>
          <div className="border border-[#e5e2d8] bg-white p-7">
            <h2 className="font-['Playfair_Display',Georgia,serif] text-2xl text-[#173d32]">
              Non-Negotiable Standards
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-[#5e675e]">
              <li>Zero fabricated statistics, quotations, or citations.</li>
              <li>Unverified sources never establish supported claims.</li>
              <li>Rejected sources are excluded from all analysis.</li>
              <li>All drafts require explicit human editorial approval.</li>
            </ul>
          </div>
        </div>

        <section className="border border-[#e5e2d8] bg-white p-8">
          <div className="text-xs font-bold uppercase tracking-[0.2em] text-[#9a7b3e]">
            Research &amp; Editorial Methodology
          </div>
          <h2 className="mt-2 font-['Playfair_Display',Georgia,serif] text-3xl text-[#173d32]">
            Evidence-Led Analysis. Human Editorial Sign-Off.
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#5e675e]">
            Every briefing follows a six-stage verification and editorial
            process combining primary institutional data, critical peer
            challenge, exact excerpt verification, and mandatory human
            editorial authorisation before publication.
          </p>

          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PILLARS.map((pillar, index) => (
              <div
                key={pillar.name}
                className="border border-[#eeece4] bg-[#f7f5ef] p-5"
              >
                <span className="text-[10px] font-bold tracking-widest text-[#9a7b3e]">
                  0{index + 1}
                </span>
                <h3 className="mt-2 font-semibold text-[#173d32]">
                  {pillar.name}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#5e675e]">
                  {pillar.role}
                </p>
              </div>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap gap-4">
          <Link
            href="/research"
            className="bg-[#173d32] px-6 py-3 text-sm font-semibold text-white hover:bg-[#102d25]"
          >
            Explore research ↗
          </Link>
          <Link
            href="/portal"
            className="border border-[#173d32] px-6 py-3 text-sm font-semibold text-[#173d32] hover:bg-[#eeece4]"
          >
            Request research or dissertation help
          </Link>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
