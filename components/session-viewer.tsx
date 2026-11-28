"use client";

import { useEffect, useRef, useState } from "react";
import { FadeImage } from "@/components/fade-image";
import { SegmentedTabs } from "@/components/segmented-tabs";
import { formatBytes } from "@/lib/download";
import type { GalleryAsset } from "@/lib/gallery";

type SessionViewerProps = {
  assets: GalleryAsset[];
  allowDownload: boolean;
};

const tabLabels = { strip: "Strip Foto", live_strip: "Live Strip", raw: "Foto Asli" } as const;
type ViewerTab = keyof typeof tabLabels;

export function SessionViewer({ assets, allowDownload }: SessionViewerProps) {
  const strip = assets.find((asset) => asset.kind === "strip");
  const liveStrip = assets.find((asset) => asset.kind === "live_strip");
  const raws = assets.filter((asset) => asset.kind === "raw");
  const tabs: { id: ViewerTab; label: string }[] = [];
  if (strip) {
    tabs.push({ id: "strip", label: tabLabels.strip });
  }
  if (liveStrip) {
    tabs.push({ id: "live_strip", label: tabLabels.live_strip });
  }
  if (raws.length > 0) {
    tabs.push({ id: "raw", label: `${tabLabels.raw} (${raws.length})` });
  }
  const [tab, setTab] = useState<ViewerTab>(tabs[0]?.id ?? "strip");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const lightboxRef = useRef<HTMLDialogElement>(null);
  const lightboxAsset = lightboxIndex === null ? null : raws[lightboxIndex];

  useEffect(() => {
    if (lightboxIndex !== null && !lightboxRef.current?.open) {
      lightboxRef.current?.showModal();
    }
  }, [lightboxIndex]);

  function stepLightbox(direction: number) {
    setLightboxIndex((current) => (current === null ? null : (current + direction + raws.length) % raws.length));
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-5">
      {tabs.length > 1 && <SegmentedTabs ariaLabel="Isi sesi" tabs={tabs} value={tab} onChange={setTab} />}

      <div key={tab} className="animate-fade-in">
        {tab === "strip" && strip && (
          <div className="flex flex-col items-center gap-4">
            <div className="rounded-3xl bg-linear-to-b from-accent-soft to-tile/70 p-5 ring-1 ring-black/5 sm:p-6">
              <FadeImage
                src={strip.url}
                alt="Strip foto"
                wrapperClassName="inline-flex min-h-64 min-w-40 -rotate-2 transition-transform duration-500 ease-out hover:rotate-0"
                className="max-h-[48svh] w-auto max-w-full rounded-md shadow-2xl"
              />
            </div>
            {allowDownload && <DownloadLink asset={strip} label="Unduh Strip (PNG)" />}
          </div>
        )}

        {tab === "live_strip" && liveStrip && (
          <div className="flex flex-col items-center gap-4">
            <div className="rounded-3xl bg-linear-to-b from-accent-soft to-tile/70 p-5 ring-1 ring-black/5 sm:p-6">
              <video
                src={liveStrip.url}
                autoPlay
                loop
                muted
                playsInline
                controls
                className="max-h-[48svh] w-auto max-w-full animate-pop-in rounded-md shadow-2xl"
              />
            </div>
            {allowDownload && <DownloadLink asset={liveStrip} label="Unduh Video (MP4)" />}
          </div>
        )}

        {tab === "raw" && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {raws.map((asset, index) => (
              <div
                key={asset.position}
                className="flex animate-fade-up flex-col gap-2"
                style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
              >
                <button
                  type="button"
                  aria-label={`Perbesar foto ${asset.position + 1}`}
                  onClick={() => setLightboxIndex(index)}
                  className="press group relative aspect-4/3 overflow-hidden rounded-2xl bg-tile shadow-sm"
                >
                  <FadeImage
                    src={asset.url}
                    alt={`Foto asli ${asset.position + 1}`}
                    loading="lazy"
                    wrapperClassName="block size-full"
                    className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/25 group-hover:opacity-100">
                    <svg viewBox="0 0 24 24" className="size-7 text-white drop-shadow" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                    </svg>
                  </span>
                </button>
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

      <dialog
        ref={lightboxRef}
        aria-label="Pratinjau foto"
        onClose={() => setLightboxIndex(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.close();
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") {
            stepLightbox(1);
          } else if (event.key === "ArrowLeft") {
            stepLightbox(-1);
          }
        }}
        className="m-auto max-h-[94svh] w-[calc(100%-2rem)] max-w-4xl animate-dialog-in overflow-visible border-0 bg-transparent p-0 text-white"
      >
        {lightboxAsset && (
          <div className="relative flex flex-col items-center gap-3">
            <FadeImage
              key={lightboxAsset.url}
              src={lightboxAsset.url}
              alt={`Foto asli ${lightboxAsset.position + 1}`}
              wrapperClassName="inline-flex min-h-48 min-w-64"
              className="max-h-[78svh] w-auto max-w-full rounded-2xl shadow-2xl"
            />
            <div className="flex items-center gap-3">
              {raws.length > 1 && (
                <button
                  type="button"
                  aria-label="Foto sebelumnya"
                  onClick={() => stepLightbox(-1)}
                  className="press flex size-11 items-center justify-center rounded-full bg-white/15 backdrop-blur hover:bg-white/25"
                >
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m15 5-7 7 7 7" />
                  </svg>
                </button>
              )}
              <span className="min-w-14 text-center text-sm font-medium">
                {(lightboxIndex ?? 0) + 1} / {raws.length}
              </span>
              {raws.length > 1 && (
                <button
                  type="button"
                  aria-label="Foto berikutnya"
                  onClick={() => stepLightbox(1)}
                  className="press flex size-11 items-center justify-center rounded-full bg-white/15 backdrop-blur hover:bg-white/25"
                >
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m9 5 7 7-7 7" />
                  </svg>
                </button>
              )}
              <button
                type="button"
                aria-label="Tutup pratinjau"
                onClick={() => lightboxRef.current?.close()}
                className="press flex size-11 items-center justify-center rounded-full bg-white/15 backdrop-blur hover:bg-white/25"
              >
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}

function DownloadLink({ asset, label }: { asset: GalleryAsset; label: string }) {
  return (
    <a
      href={asset.download_url}
      className="press flex h-12 items-center justify-center gap-2 rounded-full bg-accent px-7 text-sm font-semibold text-white shadow-md shadow-accent/30 hover:opacity-90"
    >
      <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 4v11M7 10l5 5 5-5M4 19h16" />
      </svg>
      {label}
      <span className="rounded-full bg-white/25 px-2 py-0.5 text-[11px] font-medium">{formatBytes(asset.size_bytes)}</span>
    </a>
  );
}
