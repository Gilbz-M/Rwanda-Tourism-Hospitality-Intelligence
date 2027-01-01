"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { PublicHomepageImage } from "@/lib/homepage-images/public";

export default function HeroImageSlideshow({ images }: { images: PublicHomepageImage[] }) {
  const [order, setOrder] = useState<number[]>(() => images.map((_, index) => index));
  const [active, setActive] = useState(0);

  useEffect(() => {
    const shuffled = images.map((_, index) => index);
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    setOrder(shuffled);
    setActive(0);
  }, [images]);

  useEffect(() => {
    if (order.length < 2) return;
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % order.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [order.length]);

  const current = images[order[active] ?? 0];

  return (
    <div className="hero-visual" aria-label="Rwanda tourism and hospitality photo slideshow">
      <div className="visual-label">
        <span>RWANDA / OUR FOCUS</span>
        <span>RWANDA &amp; BEYOND</span>
      </div>
      <div className="relative h-[365px] overflow-hidden bg-[#294d3e]">
        {current ? (
          <Image
            key={current.id}
            src={`/api/homepage-images/${current.id}`}
            alt={current.alt_text || "Rwanda tourism and hospitality"}
            fill
            priority
            sizes="(max-width: 900px) 90vw, 45vw"
            className="object-cover"
          />
        ) : (
          <div className="flex h-full items-end bg-gradient-to-br from-[#c4c2a6] via-[#66816c] to-[#294d3e] p-7">
            <p className="font-serif text-2xl text-white">Beyond the destination.</p>
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/10" />
        <div className="absolute bottom-6 left-7 right-7 flex items-end justify-between gap-4 text-white">
          <div>
            <span className="block text-[8px] tracking-[2px]">INSIGHT INTO AN INDUSTRY</span>
            <strong className="mt-2 block font-serif text-2xl font-medium">
              {current?.caption || "Beyond the destination."}
            </strong>
          </div>
          {order.length > 1 && (
            <span className="shrink-0 rounded-full bg-black/45 px-3 py-2 text-xs">
              {active + 1} / {order.length}
            </span>
          )}
        </div>
      </div>
      <div className="visual-footer">
        <span>TOURISM</span>
        <span>HOSPITALITY</span>
        <span>AVIATION</span>
      </div>
    </div>
  );
}
