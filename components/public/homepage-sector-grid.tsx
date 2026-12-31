import Link from "next/link";
import { getPublicHomepageImages } from "@/lib/homepage-images/public";
import SectorImageSlideshow from "@/components/public/sector-image-slideshow";

const researchAreas = [
  {
    number: "01",
    title: "Tourism",
    key: "tourism",
    image: "/images/sector-tourism.svg",
    href: "/research?category=tourism",
    description:
      "Explore destination development, visitor economics, conservation and the forces shaping tourism in Rwanda and across Africa.",
    topics: ["Destination management", "Visitor economy", "Ecotourism"],
  },
  {
    number: "02",
    title: "Hospitality",
    key: "hospitality",
    image: "/images/sector-hospitality.svg",
    href: "/research?category=hospitality",
    description:
      "Examine accommodation, food service, hospitality investment, workforce development and service-sector performance.",
    topics: ["Accommodation", "Hospitality skills", "Food service"],
  },
  {
    number: "03",
    title: "Aviation",
    key: "aviation",
    image: "/images/sector-aviation.svg",
    href: "/research?category=aviation",
    description:
      "Understand air connectivity, airline economics, airport operations and their relationship with regional development.",
    topics: ["Air connectivity", "Airline economics", "Airport operations"],
  },
] as const;

export default async function HomepageSectorGrid() {
  const imagesBySector = await getPublicHomepageImages();

  return (
    <section className="section research-section" id="research">
      <div className="section-heading">
        <div>
          <div className="eyebrow dark-eyebrow">
            <span className="eyebrow-line" />
            AREAS OF INTELLIGENCE
          </div>
          <h2>
            Three industries.
            <br />
            <em>One connected perspective.</em>
          </h2>
        </div>
        <p>
          Researching the industries, relationships and market forces that
          influence the wider visitor economy.
        </p>
      </div>

      <div className="research-grid">
        {researchAreas.map((area) => (
          <article
            className="research-card transition hover:bg-[#f1efe7]"
            key={area.number}
          >
            <div className="card-top">
              <span>{area.number} / 03</span>
              <span aria-hidden="true">↗</span>
            </div>
            <SectorImageSlideshow
              sector={area.title}
              images={imagesBySector[area.key]}
              fallbackSrc={area.image}
            />
            <Link
              href={area.href}
              className="text-inherit no-underline"
              aria-label={`Explore ${area.title} research`}
            >
              <h3>{area.title}</h3>
              <p>{area.description}</p>
              <div className="topic-list">
                {area.topics.map((topic) => (
                  <span key={topic}>{topic}</span>
                ))}
              </div>
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
