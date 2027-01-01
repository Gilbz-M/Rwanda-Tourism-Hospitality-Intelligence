"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { PublicHomepageImage } from "@/lib/homepage-images/public";

export default function SectorImageSlideshow({
  sector,
  images,
  fallbackSrc,
}: {
  sector: string;
  images: PublicHomepageImage[];
  fallbackSrc: string;
}) {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [manuallyPaused, setManuallyPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [failedImageId, setFailedImageId] = useState<string | null>(null);
  const hasMultiple = images.length > 1;
  const paused = hovered || focused || manuallyPaused || reducedMotion;
  const activeIndex = images.length ? index % images.length : 0;
  const currentImage = images[activeIndex];
  const image = currentImage?.id === failedImageId ? undefined : currentImage;

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setReducedMotion(preference.matches);
    updatePreference();
    preference.addEventListener("change", updatePreference);
    return () => preference.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    if (!hasMultiple || paused) return;

    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % images.length);
    }, 5000);

    return () => window.clearInterval(timer);
  }, [hasMultiple, images.length, paused]);

  function move(direction: -1 | 1) {
    if (!images.length) return;
    setFailedImageId(null);
    setIndex((current) => (current + direction + images.length) % images.length);
  }

  return (
    <div
      className="group relative mt-4 overflow-hidden rounded-sm bg-[#e6e5dc]"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
      role="region"
      aria-label={`${sector} homepage image slideshow`}
      aria-roledescription="carousel"
    >
      <Image
        key={image?.id ?? `fallback-${fallbackSrc}`}
        src={image ? `/api/homepage-images/${image.id}` : fallbackSrc}
        alt={image?.alt_text || `${sector} sector illustration`}
        width={640}
        height={360}
        sizes="(max-width: 768px) 90vw, 33vw"
        onError={() => {
          if (image) setFailedImageId(image.id);
        }}
        className="homepage-slideshow-image h-32 w-full object-cover"
      />

      {image?.caption && (
        <p className="absolute inset-x-0 bottom-0 bg-black/55 px-3 py-2 text-xs text-white">
          {image.caption}
        </p>
      )}

      {hasMultiple && (
        <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/55 p-1 text-white">
          <button
            type="button"
            className="rounded-full px-2 py-1 text-sm hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            aria-label={`Previous ${sector} image`}
            onClick={() => move(-1)}
          >
            <span aria-hidden="true">‹</span>
          </button>
          <span className="min-w-10 text-center text-xs">
            {activeIndex + 1} / {images.length}
          </span>
          <button
            type="button"
            className="rounded-full px-2 py-1 text-sm hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            aria-label={`Next ${sector} image`}
            onClick={() => move(1)}
          >
            <span aria-hidden="true">›</span>
          </button>
          <button
            type="button"
            className="rounded-full px-2 py-1 text-xs hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            aria-label={manuallyPaused ? `Resume ${sector} slideshow` : `Pause ${sector} slideshow`}
            aria-pressed={manuallyPaused}
            onClick={() => setManuallyPaused((value) => !value)}
          >
            {manuallyPaused ? "Play" : "Pause"}
          </button>
        </div>
      )}

      {hasMultiple && (
        <div className="flex justify-center gap-2 py-2" role="group" aria-label={`${sector} slideshow slides`}>
          {images.map((item, dotIndex) => (
            <button
              key={item.id}
              type="button"
              className={`h-2.5 w-2.5 rounded-full transition-colors hover:bg-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 ${dotIndex === activeIndex ? "bg-emerald-900" : "bg-gray-400"}`}
              aria-label={`Show ${sector} image ${dotIndex + 1} of ${images.length}`}
              aria-current={dotIndex === activeIndex ? "true" : undefined}
              onClick={() => {
                setFailedImageId(null);
                setIndex(dotIndex);
              }}
            />
          ))}
        </div>
      )}

      {hasMultiple && reducedMotion && (
        <span className="sr-only">
          Automatic slide changes are disabled by your reduced-motion setting.
        </span>
      )}
    </div>
  );
}
