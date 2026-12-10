"use client";

import Image from "next/image";
import { useState } from "react";

export function ProfileAvatar({
  name,
  imageUrl,
  size = "small",
}: {
  name: string;
  imageUrl: string | null;
  size?: "small" | "large";
}) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const dimension = size === "large" ? "size-16 text-lg" : "size-10 text-sm";
  const initials =
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "U";

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent font-bold text-white ${dimension}`}
    >
      {imageUrl && failedImageUrl !== imageUrl ? (
        <Image
          src={imageUrl}
          alt=""
          fill
          sizes={size === "large" ? "64px" : "40px"}
          unoptimized
          className="object-cover"
          onError={() => setFailedImageUrl(imageUrl)}
        />
      ) : (
        initials
      )}
    </span>
  );
}
