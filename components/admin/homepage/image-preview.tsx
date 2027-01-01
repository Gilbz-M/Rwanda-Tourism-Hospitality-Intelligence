"use client";

import Image from "next/image";
import { useState } from "react";

export default function HomepageImagePreview({
  id,
  alt,
}: {
  id: string;
  alt: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={`Preview unavailable: ${alt}`}
        className="flex h-36 w-full items-center justify-center rounded-lg bg-gray-100 px-4 text-center text-sm text-gray-600"
      >
        Private image preview is unavailable
      </div>
    );
  }

  return (
    <Image
      src={`/api/homepage-images/${id}`}
      alt={alt}
      width={640}
      height={360}
      unoptimized
      onError={() => setFailed(true)}
      className="h-36 w-full rounded-lg bg-gray-100 object-cover"
    />
  );
}
