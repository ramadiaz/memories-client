"use client";

import { useEffect, useRef, useState } from "react";
import { useCamera } from "@/hooks/use-camera";
import { captureRawPhoto } from "@/lib/capture-photo";
import { composeStrip } from "@/lib/compose-strip";
import { filterControls, filterPresets, neutralParams, type FilterParams } from "@/lib/filters";
import {
  defaultFrameStyle,
  frameColors,
  frameControls,
  framePresets,
  type FrameStyle,
} from "@/lib/frames";
import { layouts } from "@/lib/layouts";
import { stickerPacks } from "@/lib/stickers";
import type { BoothPhase, Photo } from "@/lib/types";
import { createFilterRenderer } from "@/lib/webgl-filter";

const timerOptions = [3, 5, 10];
const previewWidth = 960;
const glowControlKeys: (keyof FilterParams)[] = ["glow", "brightness", "saturation"];
const rainbowGradient =
  "conic-gradient(#f87171, #fde047, #4ade80, #38bdf8, #a78bfa, #f472b6, #f87171)";

type PanelId = "grid" | "effect" | "glow";
type Slot = Photo | null;

function emptySlots(count: number): Slot[] {
  return Array.from({ length: count }, () => null);
}

function releasePhotos(slots: Slot[]) {
  slots.forEach((slot) => slot && URL.revokeObjectURL(slot.url));
}

const toolButtons: { id: PanelId; label: string; icon: React.ReactNode }[] = [
  {
    id: "grid",
    label: "Kisi",
    icon: (
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <rect x="4" y="4" width="16" height="16" rx="2" />
        <path d="M12 4v16M4 12h16" />
      </svg>
    ),
  },
  {
    id: "effect",
    label: "Efek",
    icon: (
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 20 15 9" />
        <path d="m14 4 .8 1.7 1.7.8-1.7.8L14 9l-.8-1.7-1.7-.8 1.7-.8zM19 11l.6 1.3 1.4.6-1.4.6L19 15l-.6-1.5-1.4-.6 1.4-.6z" />
      </svg>
    ),
  },
  {
    id: "glow",
    label: "Bersinar",
    icon: (
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
      </svg>
    ),
  },
];

export function PhotoBooth() {
  const [phase, setPhase] = useState<BoothPhase>("capture");
  const [layout, setLayout] = useState(layouts[2]);
  const [timerSeconds, setTimerSeconds] = useState(3);
  const [presetId, setPresetId] = useState("original");
  const [params, setParams] = useState<FilterParams>(neutralParams);
  const [slots, setSlots] = useState<Slot[]>(() => emptySlots(layouts[2].columns * layouts[2].rows));
  const [activePanel, setActivePanel] = useState<PanelId | null>(null);
  const [frameStyle, setFrameStyle] = useState<FrameStyle>(defaultFrameStyle);
  const [framePresetId, setFramePresetId] = useState("classic");
  const [stickerPackId, setStickerPackId] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [shootingIndex, setShootingIndex] = useState<number | null>(null);
  const [isFlashing, setIsFlashing] = useState(false);
  const [capturedAt, setCapturedAt] = useState(0);
  const [retakeIndex, setRetakeIndex] = useState<number | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const resultCanvasRef = useRef<HTMLCanvasElement>(null);
  const paramsRef = useRef(params);
  const shootingRef = useRef(false);

  const { videoRef, status, retry } = useCamera(phase === "capture");
  const slotCount = layout.columns * layout.rows;
  const isShooting = shootingIndex !== null;
  const isComplete = slots.every(Boolean);
  const previewMaxWidth = Math.min(720, Math.round(540 * layout.aspect));

  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  const shootRef = useRef(shoot);

  useEffect(() => {
    shootRef.current = shoot;
  });

  useEffect(() => {
    if (phase !== "capture" || status !== "ready" || retakeIndex === null || shootingRef.current) {
      return;
    }
    shootRef.current([retakeIndex], true);
  }, [phase, status, retakeIndex]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    const video = videoRef.current;
    if (phase !== "capture" || status !== "ready" || !canvas || !video) {
      return;
    }

    const renderer = createFilterRenderer(canvas);
    let frameId = 0;
    const draw = (time: number) => {
      renderer.render(video, paramsRef.current, { mirror: true, time: time / 1000 });
      frameId = requestAnimationFrame(draw);
    };
    frameId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frameId);
      renderer.destroy();
    };
  }, [phase, status, videoRef]);

  useEffect(() => {
    const canvas = resultCanvasRef.current;
    if (phase !== "result" || !canvas) {
      return;
    }
    composeStrip(canvas, {
      photos: slots.filter((slot): slot is Photo => slot !== null),
      layout,
      params,
      frameStyle,
      stickerEmojis: stickerPacks.find((pack) => pack.id === stickerPackId)?.emojis ?? [],
      capturedAt,
    });
  }, [phase, slots, layout, params, frameStyle, stickerPackId, capturedAt]);

  function updateFrameStyle(patch: Partial<FrameStyle>) {
    const isShapeChange = Object.keys(patch).some(
      (key) => key !== "color" && key !== "caption" && key !== "showDate",
    );
    if (isShapeChange) {
      setFramePresetId("custom");
    }
    setFrameStyle((current) => ({ ...current, ...patch }));
  }

  function selectFramePreset(id: string) {
    setFramePresetId(id);
    setFrameStyle((current) => ({
      ...defaultFrameStyle,
      color: current.color,
      caption: current.caption,
      showDate: current.showDate,
      ...framePresets.find((preset) => preset.id === id)!.style,
    }));
  }

  function selectLayout(nextLayout: (typeof layouts)[number]) {
    releasePhotos(slots);
    setLayout(nextLayout);
    setSlots(emptySlots(nextLayout.columns * nextLayout.rows));
    setActivePanel(null);
  }

  function selectResultLayout(nextLayout: (typeof layouts)[number]) {
    setLayout(nextLayout);
  }

  function selectPreset(id: string) {
    setPresetId(id);
    setParams(filterPresets.find((preset) => preset.id === id)!.params);
  }

  function updateParam(key: keyof FilterParams, value: number) {
    setPresetId("custom");
    setParams((current) => ({ ...current, [key]: value }));
  }

  async function shoot(indices: number[], returnToResult = false) {
    const video = videoRef.current;
    if (!video || shootingRef.current) {
      return;
    }

    shootingRef.current = true;
    setActivePanel(null);

    for (const index of indices) {
      if (!shootingRef.current) {
        break;
      }
      setShootingIndex(index);
      for (let remaining = timerSeconds; remaining > 0 && shootingRef.current; remaining--) {
        setCountdown(remaining);
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      if (!shootingRef.current) {
        break;
      }
      setCountdown(null);
      setIsFlashing(true);
      setTimeout(() => setIsFlashing(false), 150);
      const photo = await captureRawPhoto(video, true);
      setSlots((current) => {
        const next = [...current];
        const previous = next[index];
        if (previous) {
          URL.revokeObjectURL(previous.url);
        }
        next[index] = photo;
        return next;
      });
    }

    shootingRef.current = false;
    setShootingIndex(null);
    setCountdown(null);
    if (returnToResult) {
      setRetakeIndex(null);
      setPhase("result");
    }
  }

  function startRetake(index: number) {
    setRetakeIndex(index);
    setPhase("capture");
  }

  function cancelRetake() {
    shootingRef.current = false;
    setRetakeIndex(null);
    setPhase("result");
  }

  function handlePrimaryAction() {
    if (isComplete) {
      setCapturedAt(new Date().getTime());
      setPhase("result");
      return;
    }
    shoot(slots.flatMap((slot, index) => (slot ? [] : [index])));
  }

  async function handleUpload(files: FileList | null) {
    if (!files || files.length === 0) {
      return;
    }
    releasePhotos(slots);
    const next = emptySlots(slotCount);
    const selectedFiles = Array.from(files).slice(0, slotCount);
    for (let index = 0; index < selectedFiles.length; index++) {
      const bitmap = await createImageBitmap(selectedFiles[index]);
      next[index] = await captureRawPhoto(bitmap, false);
    }
    setSlots(next);
  }

  function retakeAll() {
    releasePhotos(slots);
    setSlots(emptySlots(slotCount));
    setPhase("capture");
  }

  function download() {
    resultCanvasRef.current?.toBlob((blob) => {
      if (!blob) {
        return;
      }
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `memories-${capturedAt}.png`;
      anchor.click();
      URL.revokeObjectURL(url);
    }, "image/png");
  }

  const rangeControls = (keys?: (keyof FilterParams)[]) =>
    filterControls
      .filter((control) => !keys || keys.includes(control.key))
      .map((control) => (
        <label key={control.key} className="flex flex-col gap-1 text-xs text-black/60">
          <span className="flex justify-between">
            {control.label}
            <span>{params[control.key].toFixed(2)}</span>
          </span>
          <input
            type="range"
            min={control.min}
            max={control.max}
            step={control.step}
            value={params[control.key]}
            onChange={(event) => updateParam(control.key, Number(event.target.value))}
          />
        </label>
      ));

  const photoCount = slots.filter(Boolean).length;

  const layoutButtons = (
    onSelect: (item: (typeof layouts)[number]) => void,
    availablePhotos?: number,
  ) =>
    layouts.map((item) => {
      const requiredPhotos = item.columns * item.rows;
      const isUnavailable = availablePhotos !== undefined && requiredPhotos > availablePhotos;
      const previewRatio = (item.columns * item.aspect) / item.rows;
      const previewWidth = previewRatio >= 1 ? 52 : Math.round(52 * previewRatio);
      const previewHeight = previewRatio >= 1 ? Math.round(52 / previewRatio) : 52;
      return (
        <button
          key={item.id}
          type="button"
          disabled={isUnavailable}
          title={isUnavailable ? `Butuh ${requiredPhotos} foto, baru ada ${availablePhotos}` : undefined}
          onClick={() => onSelect(item)}
          className={`flex flex-col items-center gap-2 rounded-xl border px-2 py-3 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
            layout.id === item.id
              ? "border-accent bg-accent/10 text-accent"
              : "border-black/12 text-black/70 hover:border-black/40"
          }`}
        >
          <span className="flex h-14 w-full items-center justify-center">
            <span
              className="grid gap-0.5 rounded-sm border border-current/40 bg-white p-0.5"
              style={{
                width: previewWidth,
                height: previewHeight,
                gridTemplateColumns: `repeat(${item.columns}, 1fr)`,
                gridTemplateRows: `repeat(${item.rows}, 1fr)`,
              }}
            >
              {Array.from({ length: requiredPhotos }, (_, cellIndex) => (
                <span key={cellIndex} className="rounded-xs bg-current opacity-40" />
              ))}
            </span>
          </span>
          {item.label}
        </button>
      );
    });

  const presetButtons = filterPresets.map((preset) => (
    <button
      key={preset.id}
      type="button"
      onClick={() => selectPreset(preset.id)}
      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
        presetId === preset.id
          ? "border-accent bg-accent text-white"
          : "border-black/12 text-black/70 hover:border-black/40"
      }`}
    >
      {preset.label}
    </button>
  ));

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-16 items-center gap-2 border-b border-black/10 bg-white/80 px-5 backdrop-blur">
        <span className="size-7 rounded-lg bg-linear-to-br from-orange-300 via-pink-400 to-violet-500" />
        <span className="text-xl font-medium text-black/90">Memories</span>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center px-4 py-8">
        {phase === "capture" ? (
          <div className="relative flex w-full max-w-180 flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex gap-3">
                {timerOptions.map((seconds) => (
                  <button
                    key={seconds}
                    type="button"
                    disabled={isShooting}
                    onClick={() => setTimerSeconds(seconds)}
                    className={`flex h-11 items-center gap-2 rounded-lg border bg-white/40 px-4 text-base transition-colors disabled:opacity-40 ${
                      timerSeconds === seconds
                        ? "border-black/80 font-medium text-black/80"
                        : "border-black/12 text-black/65 hover:border-black/40"
                    }`}
                  >
                    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                      <circle cx="12" cy="13" r="7" />
                      <path d="M12 9v4l2 2M10 3h4" />
                    </svg>
                    {seconds}s
                  </button>
                ))}
              </div>
              <label
                className={`flex h-10 cursor-pointer items-center gap-2 rounded-full border border-accent bg-white/40 px-5 text-sm font-medium text-accent transition-colors hover:bg-accent/5 ${
                  isShooting ? "pointer-events-none opacity-40" : ""
                }`}
              >
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 4v11M7 10l5 5 5-5M4 19h16" />
                </svg>
                Unggah Foto
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(event) => {
                    handleUpload(event.target.files);
                    event.target.value = "";
                  }}
                />
              </label>
            </div>

            <div
              className={`relative flex gap-2 xl:absolute xl:top-15 xl:right-full xl:mr-6 xl:flex-col ${
                isShooting ? "pointer-events-none opacity-40" : ""
              }`}
            >
              <div className="flex gap-2 rounded-2xl border border-black/5 bg-white p-2 shadow-lg xl:flex-col">
                {toolButtons.map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setActivePanel(activePanel === tool.id ? null : tool.id)}
                    className={`flex h-16 w-16 flex-col items-center justify-center gap-1.5 rounded-xl border text-xs font-medium transition-colors ${
                      activePanel === tool.id
                        ? "border-accent bg-accent/10 text-accent"
                        : "border-transparent bg-black/6 text-black/80 hover:bg-black/10"
                    }`}
                  >
                    {tool.icon}
                    <span className="leading-none">{tool.label}</span>
                  </button>
                ))}
              </div>

              {activePanel && (
                <div className="absolute top-full left-0 z-20 mt-3 max-h-96 w-72 overflow-y-auto rounded-2xl border border-black/10 bg-white p-4 shadow-xl xl:top-0 xl:left-full xl:mt-0 xl:ml-4">
                  {activePanel === "grid" && (
                    <div className="grid grid-cols-2 gap-2">{layoutButtons(selectLayout)}</div>
                  )}

                  {activePanel === "effect" && (
                    <div className="flex flex-col gap-4">
                      <div className="flex flex-wrap gap-2">{presetButtons}</div>
                      <details className="rounded-lg border border-black/10">
                        <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-black/70">
                          Atur manual
                        </summary>
                        <div className="flex flex-col gap-3 px-3 pb-3">{rangeControls()}</div>
                      </details>
                    </div>
                  )}

                  {activePanel === "glow" && (
                    <div className="flex flex-col gap-3">{rangeControls(glowControlKeys)}</div>
                  )}
                </div>
              )}
            </div>

            <div
              className="relative mx-auto w-full overflow-hidden rounded-3xl border border-black/10 bg-black/6 shadow-xl shadow-accent/10"
              style={{ aspectRatio: layout.aspect, maxWidth: previewMaxWidth }}
            >
              <video ref={videoRef} playsInline muted className="hidden" />
              {status === "ready" ? (
                <canvas
                  ref={previewCanvasRef}
                  width={previewWidth}
                  height={Math.round(previewWidth / layout.aspect)}
                  className="block h-full w-full"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-black/60">
                  {status === "loading" && <p>Menyiapkan kamera...</p>}
                  {status === "denied" && <p>Akses kamera ditolak. Izinkan kamera di pengaturan browser.</p>}
                  {status === "unavailable" && <p>Kamera tidak ditemukan atau sedang dipakai aplikasi lain.</p>}
                  {(status === "denied" || status === "unavailable") && (
                    <button
                      type="button"
                      onClick={retry}
                      className="rounded-full border border-accent px-4 py-1.5 text-xs font-medium text-accent"
                    >
                      Coba lagi
                    </button>
                  )}
                </div>
              )}
              {countdown !== null && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                  <span className="text-9xl font-semibold text-white drop-shadow-lg">{countdown}</span>
                </div>
              )}
              {isFlashing && <div className="absolute inset-0 bg-white" />}
            </div>

            <div className="flex flex-wrap justify-center gap-2 xl:absolute xl:top-15 xl:left-full xl:ml-6 xl:w-32 xl:flex-col xl:flex-nowrap">
              {slots.map((slot, index) => (
                <button
                  key={index}
                  type="button"
                  disabled={isShooting || status !== "ready"}
                  onClick={() => shoot([index])}
                  title={slot ? "Klik untuk memotret ulang" : "Klik untuk memotret"}
                  style={{
                    aspectRatio: layout.aspect,
                    backgroundImage: slot ? `url(${slot.url})` : undefined,
                  }}
                  className={`w-24 rounded-lg border-2 bg-black/6 bg-cover bg-center transition-colors xl:w-full ${
                    shootingIndex === index ? "border-accent" : "border-transparent hover:border-black/30"
                  }`}
                />
              ))}
            </div>

            <div className="flex justify-center pt-2">
              {retakeIndex !== null ? (
                <button
                  type="button"
                  onClick={cancelRetake}
                  className="flex h-15 w-80 items-center justify-center rounded-full border-2 border-accent text-lg font-semibold text-accent transition-colors hover:bg-accent/5"
                >
                  Batalkan
                </button>
              ) : isShooting ? (
                <button
                  type="button"
                  onClick={() => {
                    shootingRef.current = false;
                  }}
                  className="flex h-15 w-80 items-center justify-center rounded-full border-2 border-accent text-lg font-semibold text-accent transition-colors hover:bg-accent/5"
                >
                  Batalkan
                </button>
              ) : (
                <button
                  type="button"
                  disabled={status !== "ready"}
                  onClick={handlePrimaryAction}
                  className="flex h-15 w-80 items-center justify-center gap-2 rounded-full border-2 border-accent bg-accent text-lg font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {!isComplete && (
                    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                      <circle cx="12" cy="13" r="3.5" />
                    </svg>
                  )}
                  {isComplete ? "Berikutnya" : "Mulai Foto"}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex w-full flex-col items-center gap-10">
            <h1 className="text-2xl font-semibold text-black">Photo Booth Online</h1>
            <div className="flex w-full flex-col items-center gap-10 lg:flex-row lg:items-start lg:justify-center lg:gap-16">
              <canvas
                ref={resultCanvasRef}
                className="block h-auto max-h-150 w-auto max-w-full drop-shadow-xl"
              />

              <div className="flex w-full max-w-xl flex-col gap-8">
                <div>
                  <div className="mb-4 text-center text-sm font-medium text-black/80">Foto</div>
                  <div className="flex flex-wrap justify-center gap-3">
                    {slots.slice(0, slotCount).map((slot, index) => (
                      <button
                        key={slot?.id ?? index}
                        type="button"
                        onClick={() => startRetake(index)}
                        title="Klik untuk memotret ulang foto ini"
                        style={{
                          aspectRatio: layout.aspect,
                          backgroundImage: slot ? `url(${slot.url})` : undefined,
                        }}
                        className="group relative w-28 overflow-hidden rounded-xl border-2 border-transparent bg-black/6 bg-cover bg-center transition-colors hover:border-accent"
                      >
                        <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/45 text-xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                            <circle cx="12" cy="13" r="3.5" />
                          </svg>
                          Foto ulang
                        </span>
                        <span className="absolute top-1 left-1 flex size-5 items-center justify-center rounded-full bg-white/90 text-[10px] font-semibold text-black/70">
                          {index + 1}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-4 text-center text-sm font-medium text-black/80">Kisi</div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {layoutButtons(selectResultLayout, photoCount)}
                  </div>
                  {photoCount < Math.max(...layouts.map((item) => item.columns * item.rows)) && (
                    <p className="mt-2 text-center text-xs text-black/50">
                      Kisi dengan jumlah foto lebih banyak dari {photoCount} tidak bisa dipilih. Ambil ulang untuk
                      memakainya.
                    </p>
                  )}
                </div>

                <div>
                  <div className="mb-4 text-center text-sm font-medium text-black/80">Warna frame</div>
                  <div className="flex flex-wrap justify-center gap-3.5">
                    <label
                      className="relative size-8 shrink-0 cursor-pointer overflow-hidden rounded-full"
                      style={{ backgroundImage: rainbowGradient }}
                    >
                      <input
                        type="color"
                        value={frameStyle.color}
                        onChange={(event) => updateFrameStyle({ color: event.target.value })}
                        className="absolute inset-0 size-full cursor-pointer opacity-0"
                      />
                    </label>
                    {frameColors.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={`Warna frame ${color}`}
                        onClick={() => updateFrameStyle({ color })}
                        style={{ backgroundColor: color }}
                        className={`size-8 shrink-0 rounded-full border border-black/10 ${
                          frameStyle.color === color ? "ring-2 ring-accent ring-offset-2" : ""
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-4 text-center text-sm font-medium text-black/80">Bentuk frame</div>
                  <div className="flex flex-wrap justify-center gap-2">
                    {framePresets.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => selectFramePreset(preset.id)}
                        className={`rounded-full border px-4 py-1.5 text-xs font-medium transition-colors ${
                          framePresetId === preset.id
                            ? "border-accent bg-accent text-white"
                            : "border-black/12 text-black/70 hover:border-black/40"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                    {framePresetId === "custom" && (
                      <span className="rounded-full border border-accent px-4 py-1.5 text-xs font-medium text-accent">
                        Kustom
                      </span>
                    )}
                  </div>
                  <details className="mt-4 rounded-xl border border-black/10 bg-white/60">
                    <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium text-black/70">
                      Atur frame lanjutan
                    </summary>
                    <div className="flex flex-col gap-4 px-4 pb-4">
                      {frameControls.map((control) => (
                        <label key={control.key} className="flex flex-col gap-1 text-xs text-black/60">
                          <span className="flex justify-between">
                            {control.label}
                            <span>{frameStyle[control.key]}px</span>
                          </span>
                          <input
                            type="range"
                            min={control.min}
                            max={control.max}
                            step={control.step}
                            value={frameStyle[control.key]}
                            onChange={(event) =>
                              updateFrameStyle({ [control.key]: Number(event.target.value) })
                            }
                          />
                        </label>
                      ))}
                      <label className="flex items-center justify-between text-xs text-black/60">
                        Warna garis tepi foto
                        <input
                          type="color"
                          value={frameStyle.photoBorderColor}
                          onChange={(event) => updateFrameStyle({ photoBorderColor: event.target.value })}
                          className="size-7 cursor-pointer rounded-full border border-black/10 bg-transparent p-0"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-xs text-black/60">
                        Teks bawah
                        <input
                          type="text"
                          value={frameStyle.caption}
                          maxLength={32}
                          onChange={(event) => updateFrameStyle({ caption: event.target.value })}
                          className="rounded-lg border border-black/12 px-3 py-2 text-sm text-black outline-none focus:border-accent"
                        />
                      </label>
                      <label className="flex items-center justify-between text-xs text-black/60">
                        Tampilkan tanggal
                        <input
                          type="checkbox"
                          checked={frameStyle.showDate}
                          onChange={(event) => updateFrameStyle({ showDate: event.target.checked })}
                          className="size-4 accent-accent"
                        />
                      </label>
                    </div>
                  </details>
                </div>

                <div>
                  <div className="mb-4 text-center text-sm font-medium text-black/80">Stiker</div>
                  <div className="grid grid-cols-6 gap-3 sm:grid-cols-9">
                    <button
                      type="button"
                      aria-label="Tanpa stiker"
                      onClick={() => setStickerPackId(null)}
                      className={`flex aspect-square items-center justify-center rounded-xl border-2 bg-tile text-black/40 ${
                        stickerPackId === null ? "border-accent" : "border-transparent"
                      }`}
                    >
                      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                        <circle cx="12" cy="12" r="8" />
                        <path d="m6.5 6.5 11 11" />
                      </svg>
                    </button>
                    {stickerPacks.map((pack) => (
                      <button
                        key={pack.id}
                        type="button"
                        aria-label={`Stiker ${pack.id}`}
                        onClick={() => setStickerPackId(pack.id)}
                        className={`flex aspect-square items-center justify-center rounded-xl border-2 bg-tile text-3xl ${
                          stickerPackId === pack.id ? "border-accent" : "border-transparent"
                        }`}
                      >
                        {pack.emojis[0]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-4 text-center text-sm font-medium text-black/80">Efek</div>
                  <div className="flex flex-wrap justify-center gap-2">{presetButtons}</div>
                </div>

                <div className="flex justify-center gap-4">
                  <button
                    type="button"
                    onClick={download}
                    className="h-15 w-60 rounded-full bg-accent text-xl font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    Unduh
                  </button>
                  <button
                    type="button"
                    onClick={retakeAll}
                    className="h-15 w-60 rounded-full border-2 border-accent text-xl font-semibold text-accent transition-colors hover:bg-accent/5"
                  >
                    Ambil Ulang
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
