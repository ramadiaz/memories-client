"use client";

import { useState } from "react";
import type { GalleryAsset } from "@/lib/gallery";
import { formatBytes } from "@/lib/download";

type SessionViewerProps = {
  assets: GalleryAsset[];
  allowDownload: boolean;
};

const tabLabels = { strip: "Strip Foto", live_strip: "Live Strip", raw: "Foto Asli" } as const;

export function SessionViewer({ assets, allowDownload }: SessionViewerProps) {
  const strip = assets.find((asset) => asset.kind === "strip");
  const liveStrip = assets.find((asset) => asset.kind === "live_strip");
  const raws = assets.filter((asset) => asset.kind === "raw");
  const tabs = [strip && "strip", liveStrip && "live_strip", raws.length > 0 && "raw"].filter(
    (tab): tab is keyof typeof tabLabels => Boolean(tab),
  );
  const [tab, setTab] = useState<keyof typeof tabLabels>(tabs[0] ?? "strip");

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Isi sesi" className="flex gap-1 rounded-full bg-black/5 p-1">
        {tabs.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`press h-9 flex-1 rounded-full text-sm font-medium ${
              tab === id ? "bg-white text-accent-ink shadow-sm" : "text-black/60 hover:text-black/80"
            }`}
          >
            {tabLabels[id]}
          </button>
        ))}
      </div>

      {tab === "strip" && strip && (
        <div className="flex flex-col items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={strip.url} alt="Strip foto" className="max-h-[70svh] w-auto max-w-full rounded-lg drop-shadow-xl" referrerPolicy="no-referrer" />
          {allowDownload && <DownloadLink asset={strip} label="Unduh Strip (PNG)" />}
        </div>
      )}

      {tab === "live_strip" && liveStrip && (
        <div className="flex flex-col items-center gap-3">
          <video
            src={liveStrip.url}
            autoPlay
            loop
            muted
            playsInline
            controls
            className="max-h-[70svh] w-auto max-w-full rounded-lg drop-shadow-xl"
          />
          {allowDownload && <DownloadLink asset={liveStrip} label="Unduh Video (MP4)" />}
        </div>
      )}

      {tab === "raw" && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {raws.map((asset) => (
            <div key={asset.position} className="flex flex-col gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={asset.url}
                alt={`Foto asli ${asset.position + 1}`}
                loading="lazy"
                className="aspect-4/3 w-full rounded-xl bg-tile object-cover"
                referrerPolicy="no-referrer"
              />
              {allowDownload && (
                <a href={asset.download_url} className="press text-center text-xs font-medium text-accent-ink hover:underline">
                  Unduh ({formatBytes(asset.size_bytes)})
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DownloadLink({ asset, label }: { asset: GalleryAsset; label: string }) {
  return (
    <a
      href={asset.download_url}
      className="press flex h-11 items-center justify-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-white hover:opacity-90"
    >
      <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 4v11M7 10l5 5 5-5M4 19h16" />
      </svg>
      {label} ({formatBytes(asset.size_bytes)})
    </a>
  );
}
