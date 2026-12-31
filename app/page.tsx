import { Suspense } from "react";
import Link from "next/link";
import ResearchReviewsSpotlight from "@/components/public/research-reviews-spotlight";
import HomepageSectorGrid from "@/components/public/homepage-sector-grid";
import SiteHeader from "@/components/public/site-header";
import SiteFooter from "@/components/public/site-footer";

const platformFeatures = [
  {
    number: "01",
    title: "Research Reviews",
    href: "/research",
    description:
      "Completed, human-reviewed research on the forces shaping tourism and hospitality.",
  },
  {
    number: "02",
    title: "Data & Reports",
    href: "/reports",
    description:
      "A structured library of industry indicators, research reports, regional comparisons and verified source documents.",
  },
  {
    number: "03",
    title: "Investment & Opportunities",
    href: "/opportunities",
    description:
      "Research-based perspectives on market gaps, commercial opportunities, constraints and investment considerations.",
  },
  {
    number: "04",
    title: "Research Requests & Dissertation Support",
    href: "/portal",
    description:
      "Commission institutional research briefs or structure academic dissertations using evidence-first primary-source checklists.",
  },
];

export default function Home() {
  return (
    <main>
      <SiteHeader />

      <section className="hero">
        <div className="hero-content">
          <div className="eyebrow">
            <span className="eyebrow-line" />
            RWANDA · EAST AFRICA · AFRICA
          </div>

          <h1>
            Understanding the
            <br />
            future of <em>tourism.</em>
          </h1>

          <p className="hero-description">
            Independent research, industry intelligence and evidence-led
            perspectives on tourism, hospitality and aviation across Rwanda
            and the African continent.
          </p>

          <div className="hero-actions">
            <Link className="button button-primary" href="/research">
              Explore research reviews <span aria-hidden="true">↗</span>
            </Link>
            <Link className="text-link" href="/about">
              Discover our mission <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="hero-note">
            <span className="note-dot" />
            INDEPENDENT. EVIDENCE-LED. HUMAN-VERIFIED.
          </div>
        </div>

        <div className="hero-visual" aria-label="Rwanda landscape illustration">
          <div className="visual-label">
            <span>01 / OUR FOCUS</span>
            <span>RWANDA &amp; BEYOND</span>
          </div>
          <div className="landscape">
            <div className="sun" />
            <div className="mountain mountain-back" />
            <div className="mountain mountain-middle" />
            <div className="mountain mountain-front" />
            <div className="landscape-caption">
              <span>INSIGHT INTO AN INDUSTRY</span>
              <strong>Beyond the destination.</strong>
            </div>
          </div>
          <div className="visual-footer">
            <span>TOURISM</span>
            <span>HOSPITALITY</span>
            <span>AVIATION</span>
          </div>
        </div>
      </section>

      <section className="intro-strip" id="about">
        <div className="intro-label">OUR PURPOSE</div>
        <p>
          We look beyond the headlines to examine the{" "}
          <strong>evidence, challenges and opportunities</strong> shaping
          Rwanda&apos;s tourism and hospitality industries.
        </p>
        <Link href="/about" aria-label="Discover our methodology">
          Discover our approach <span aria-hidden="true">↗</span>
        </Link>
      </section>

      <Suspense
        fallback={
          <section className="section research-section" id="research" aria-busy="true">
            <p className="text-sm text-[#68756b]">Loading sector imagery...</p>
          </section>
        }
      >
        <HomepageSectorGrid />
      </Suspense>

      <Suspense
        fallback={
          <section className="bg-white px-[7%] py-16 sm:py-20" aria-busy="true">
            <div className="mx-auto max-w-7xl">
              <p className="text-sm text-[#68756b]">Loading published research reviews...</p>
            </div>
          </section>
        }
      >
        <ResearchReviewsSpotlight />
      </Suspense>

      <section className="platform-section" id="platform">
        <div className="platform-heading">
          <div className="eyebrow">
            <span className="eyebrow-line" />
            THE INTELLIGENCE PLATFORM
          </div>
          <h2>
            Knowledge that
            <br />
            <em>informs decisions.</em>
          </h2>
          <p>
            A dedicated platform bringing together research, verified industry
            evidence, and commercial perspectives in one place.
          </p>
        </div>

        <div className="feature-list">
          {platformFeatures.map((feature) => (
            <Link
              href={feature.href}
              className="feature-item transition hover:bg-white/5"
              key={feature.number}
            >
              <span className="feature-number">{feature.number}</span>
              <div>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
              </div>
              <span className="feature-arrow" aria-hidden="true">
                ↗
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="opportunity-section" id="opportunities">
        <div>
          <div className="eyebrow dark-eyebrow">
            <span className="eyebrow-line" />
            LOOKING AHEAD
          </div>
          <h2>
            Better intelligence.
            <br />
            <em>Stronger industry decisions.</em>
          </h2>
        </div>
        <div className="max-w-md space-y-4">
          <p className="text-[13px] leading-[1.9] text-[#777d75]">
            Understanding where the industry stands, what holds it back and
            where verified evidence points to opportunities for sustainable
            growth across Rwanda and East Africa.
          </p>
          <div className="flex flex-wrap gap-4 text-xs font-bold text-[#173d32]">
            <Link href="/opportunities" className="underline hover:text-[#b89a5b]">
              Explore investment intelligence ↗
            </Link>
            <Link href="/portal" className="underline hover:text-[#b89a5b]">
              Submit a research request ↗
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
