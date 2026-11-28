"use client";

import { useState } from "react";

type FadeImageProps = {
  src: string;
  alt: string;
  className?: string;
  wrapperClassName?: string;
  loading?: "lazy" | "eager";
};

export function FadeImage({ src, alt, className = "", wrapperClassName = "", loading }: FadeImageProps) {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const isLoaded = loadedSrc === src;

  return (
    <span className={`relative ${wrapperClassName}`}>
      {!isLoaded && <span aria-hidden="true" className="absolute inset-0 animate-pulse rounded-lg bg-black/8" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={(node) => {
          if (node?.complete && node.naturalWidth > 0) {
            setLoadedSrc(src);
          }
        }}
        src={src}
        alt={alt}
        loading={loading}
        referrerPolicy="no-referrer"
        onLoad={() => setLoadedSrc(src)}
        className={`transition-opacity duration-500 ${isLoaded ? "opacity-100" : "opacity-0"} ${className}`}
      />
    </span>
  );
}
