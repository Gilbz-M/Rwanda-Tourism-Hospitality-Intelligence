import HeroImageSlideshow from "@/components/public/hero-image-slideshow";
import { getPublicHomepageHeroImages } from "@/lib/homepage-images/public";

export default async function HomepageHeroSlideshow() {
  const images = await getPublicHomepageHeroImages();
  return <HeroImageSlideshow images={images} />;
}
