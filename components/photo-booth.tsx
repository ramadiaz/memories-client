"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { WrappedCanvas } from "mediabunny";
import { useCamera } from "@/hooks/use-camera";
import { useFrameBuffer } from "@/hooks/use-frame-buffer";
import { captureRawPhoto } from "@/lib/capture-photo";
import { composeStrip, getFrameGeometry, type StripOptions } from "@/lib/compose-strip";
import { downloadBlob, formatBytes } from "@/lib/download";
import {
  clipFps,
  encodeClip,
  estimateGifSize,
  exportLiveStrip,
  getDecodedFrames,
  getLiveSources,
  gifPresets,
  pruneDecodedFrames,
  type GifPreset,
  type LiveStripTarget,
} from "@/lib/live-photo";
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

const timerOptions = [0, 3, 5, 10];
const previewWidth = 960;
const glowControlKeys: (keyof FilterParams)[] = ["glow", "brightness", "saturation"];
const photoDragType = "application/x-memories-photo";
const rainbowGradient =
  "conic-gradient(#f87171, #fde047, #4ade80, #38bdf8, #a78bfa, #f472b6, #f87171)";

type PanelId = "grid" | "effect" | "glow";

function releasePhotos(photos: Photo[]) {
  photos.forEach((photo) => {
    URL.revokeObjectURL(photo.url);
    if (photo.clip) {
      URL.revokeObjectURL(photo.clip.url);
    }
  });
}

function resolveSlotIds(rawIds: (string | null)[], photos: Photo[], slotCount: number) {
  const photoIds = new Set(photos.map((photo) => photo.id));
  const kept = Array.from({ length: slotCount }, (_, index) => {
    const id = rawIds[index];
    return id && photoIds.has(id) ? id : null;
  });
  const used = new Set(kept);
  const unused = photos.filter((photo) => !used.has(photo.id));
  return kept.map((id) => id ?? unused.shift()?.id ?? null);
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
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [slotIds, setSlotIds] = useState<(string | null)[]>([]);
  const [activeSlot, setActiveSlot] = useState(0);
  const [dragSlot, setDragSlot] = useState<number | null>(null);
  const [activePanel, setActivePanel] = useState<PanelId | null>(null);
  const [frameStyle, setFrameStyle] = useState<FrameStyle>(defaultFrameStyle);
  const [framePresetId, setFramePresetId] = useState("classic");
  const [stickerPackId, setStickerPackId] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [shootingIndex, setShootingIndex] = useState<number | null>(null);
  const [isFlashing, setIsFlashing] = useState(false);
  const [awaitingShutter, setAwaitingShutter] = useState(false);
  const [shotProgress, setShotProgress] = useState<{ current: number; total: number } | null>(null);
  const [capturedAt, setCapturedAt] = useState(0);
  const [retakeIndex, setRetakeIndex] = useState<number | null>(null);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [pendingClips, setPendingClips] = useState(0);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveState, setLiveState] = useState<{ key: string; frames: (WrappedCanvas[] | null)[] }>({
    key: "",
    frames: [],
  });
  const [exportingLiveId, setExportingLiveId] = useState<string | null>(null);
  const [gifEstimate, setGifEstimate] = useState<{
    options: StripOptions;
    frames: (WrappedCanvas[] | null)[];
    sizes: Record<string, number>;
  } | null>(null);
  const [hoverPhotoId, setHoverPhotoId] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const resultCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const paramsRef = useRef(params);
  const photosRef = useRef<Photo[]>([]);
  const shootingRef = useRef(false);
  const shutterResolverRef = useRef<(() => void) | null>(null);

  const { videoRef, status, retry } = useCamera(phase === "capture");
  const { snapshot } = useFrameBuffer(videoRef, phase === "capture" && status === "ready" && liveEnabled);
  const slotCount = layout.columns * layout.rows;
  const isShooting = shootingIndex !== null;
  const hasEnoughPhotos = photos.length >= slotCount;
  const isAppending = shootingIndex !== null && shootingIndex >= photos.length;
  const tileCount = Math.max(slotCount, photos.length + (isAppending ? 1 : 0));
  const activeSlotIndex = Math.min(activeSlot, slotCount - 1);
  const frameGeometry = useMemo(() => getFrameGeometry(layout, frameStyle), [layout, frameStyle]);
  const previewMaxWidth = Math.min(720, Math.round(540 * layout.aspect));

  const resolvedSlotIds = useMemo(
    () => resolveSlotIds(slotIds, photos, slotCount),
    [slotIds, photos, slotCount],
  );
  const slotPhotos = useMemo(
    () =>
      resolvedSlotIds.flatMap((id) => {
        const photo = photos.find((item) => item.id === id);
        return photo ? [photo] : [];
      }),
    [resolvedSlotIds, photos],
  );

  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  useEffect(() => {
    if (!awaitingShutter) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) {
        return;
      }
      event.preventDefault();
      shutterResolverRef.current?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [awaitingShutter]);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  const shootRef = useRef(shoot);

  useEffect(() => {
    shootRef.current = shoot;
  });

  useEffect(() => {
    if (phase !== "capture" || status !== "ready" || retakeIndex === null || shootingRef.current) {
      return;
    }
    shootRef.current(1, retakeIndex, true);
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

  const stripOptions = useMemo<StripOptions>(
    () => ({
      photos: slotPhotos,
      layout,
      params,
      frameStyle,
      stickerEmojis: stickerPacks.find((pack) => pack.id === stickerPackId)?.emojis ?? [],
      capturedAt,
    }),
    [slotPhotos, layout, params, frameStyle, stickerPackId, capturedAt],
  );
  const slotKey = slotPhotos.map((photo) => `${photo.id}:${photo.clip ? 1 : 0}`).join(",");
  const hasLiveSlots = slotPhotos.some((photo) => photo.clip);
  const liveFrames = liveState.key === slotKey ? liveState.frames : null;

  useEffect(() => {
    const canvas = resultCanvasRef.current;
    if (phase !== "result" || !canvas) {
      return;
    }
    composeStrip(canvas, stripOptions);
  }, [phase, stripOptions]);

  useEffect(() => {
    pruneDecodedFrames(photos.flatMap((photo) => (photo.clip ? [photo.id] : [])));
  }, [photos]);

  useEffect(() => {
    if (phase !== "result" || !hasLiveSlots) {
      return;
    }
    let cancelled = false;
    Promise.all(
      slotPhotos.map((photo) => (photo.clip ? getDecodedFrames(photo.id, photo.clip.blob) : null)),
    )
      .then((frames) => {
        if (!cancelled) {
          setLiveState({ key: slotKey, frames });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLiveError("Live photo gagal dimuat di browser ini");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [phase, hasLiveSlots, slotPhotos, slotKey]);

  useEffect(() => {
    if (phase !== "result" || !liveFrames) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const sizes: Record<string, number> = {};
      for (const preset of gifPresets) {
        const size = await estimateGifSize(stripOptions, liveFrames, preset).catch(() => null);
        if (cancelled) {
          return;
        }
        if (size !== null) {
          sizes[preset.id] = size;
        }
      }
      setGifEstimate({ options: stripOptions, frames: liveFrames, sizes });
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [phase, liveFrames, stripOptions]);

  useEffect(() => {
    const canvas = liveCanvasRef.current;
    if (phase !== "result" || !hasLiveSlots || !canvas) {
      return;
    }
    if (!liveFrames) {
      composeStrip(canvas, stripOptions);
      return;
    }

    let frameId = 0;
    let lastDraw = 0;
    const startedAt = performance.now();
    const draw = (now: number) => {
      if (now - lastDraw >= 1000 / clipFps) {
        lastDraw = now;
        composeStrip(canvas, {
          ...stripOptions,
          sources: getLiveSources(liveFrames, (now - startedAt) / 1000),
        });
      }
      frameId = requestAnimationFrame(draw);
    };
    frameId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frameId);
  }, [phase, hasLiveSlots, liveFrames, stripOptions]);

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
    setLayout(nextLayout);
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

  async function shoot(count: number, replaceIndex: number | null, returnToResult = false) {
    const video = videoRef.current;
    if (!video || shootingRef.current) {
      return;
    }

    shootingRef.current = true;
    setActivePanel(null);

    for (let step = 0; step < count; step++) {
      if (!shootingRef.current) {
        break;
      }
      setShootingIndex(replaceIndex ?? photosRef.current.length);
      if (timerSeconds === 0) {
        setShotProgress({ current: step + 1, total: count });
        setAwaitingShutter(true);
        await new Promise<void>((resolve) => {
          shutterResolverRef.current = resolve;
        });
        shutterResolverRef.current = null;
        setAwaitingShutter(false);
      } else {
        for (let remaining = timerSeconds; remaining > 0 && shootingRef.current; remaining--) {
          setCountdown(remaining);
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }
      if (!shootingRef.current) {
        break;
      }
      setCountdown(null);
      setIsFlashing(true);
      setTimeout(() => setIsFlashing(false), 150);
      const bufferedFrames = liveEnabled ? await snapshot() : [];
      const photo = await captureRawPhoto(video, true);
      setPhotos((current) => {
        if (replaceIndex === null) {
          return [...current, photo];
        }
        const next = [...current];
        const previous = next[replaceIndex];
        if (previous) {
          releasePhotos([previous]);
        }
        next[replaceIndex] = photo;
        return next;
      });
      if (bufferedFrames.length >= 2) {
        setPendingClips((current) => current + 1);
        encodeClip(bufferedFrames)
          .then((clip) => {
            if (!photosRef.current.some((item) => item.id === photo.id)) {
              URL.revokeObjectURL(clip.url);
              return;
            }
            setPhotos((current) =>
              current.map((item) => (item.id === photo.id ? { ...item, clip } : item)),
            );
          })
          .catch(() => setLiveError("Browser ini belum mendukung perekaman live photo"))
          .finally(() => {
            bufferedFrames.forEach((frame) => frame.bitmap.close());
            setPendingClips((current) => current - 1);
          });
      } else {
        bufferedFrames.forEach((frame) => frame.bitmap.close());
      }
      if (replaceIndex !== null) {
        setSlotIds((current) => {
          const next = [...resolveSlotIds(current, photosRef.current, slotCount)];
          const replacedId = photosRef.current[replaceIndex]?.id;
          const slotIndex = next.indexOf(replacedId ?? null);
          if (slotIndex >= 0) {
            next[slotIndex] = photo.id;
          }
          return next;
        });
      }
    }

    shootingRef.current = false;
    setShootingIndex(null);
    setCountdown(null);
    setAwaitingShutter(false);
    setShotProgress(null);
    if (returnToResult) {
      setRetakeIndex(null);
      setPhase("result");
    }
  }

  function startRetake(photoIndex: number) {
    setRetakeIndex(photoIndex);
    setPhase("capture");
  }

  function pressShutter() {
    shutterResolverRef.current?.();
  }

  function cancelShooting() {
    shootingRef.current = false;
    shutterResolverRef.current?.();
  }

  function cancelRetake() {
    cancelShooting();
    setRetakeIndex(null);
    setPhase("result");
  }

  function finishCapture() {
    setCapturedAt(new Date().getTime());
    setSlotIds(resolveSlotIds([], photos, slotCount));
    setActiveSlot(0);
    setPhase("result");
  }

  function assignPhotoToSlot(photoId: string, slotIndex: number) {
    setSlotIds((current) => {
      const next = [...resolveSlotIds(current, photos, slotCount)];
      const existingIndex = next.indexOf(photoId);
      const previousId = next[slotIndex];
      if (existingIndex >= 0 && existingIndex !== slotIndex) {
        next[existingIndex] = previousId;
      }
      next[slotIndex] = photoId;
      return next;
    });
  }

  function pickPhotoForSlot(photoId: string) {
    assignPhotoToSlot(photoId, activeSlotIndex);
    setActiveSlot((activeSlotIndex + 1) % slotCount);
  }

  function startPhotoDrag(event: React.DragEvent, photoId: string) {
    event.dataTransfer.setData(photoDragType, photoId);
    event.dataTransfer.effectAllowed = "move";
  }

  function findSlotAt(event: React.DragEvent) {
    const canvas = resultCanvasRef.current;
    if (!canvas) {
      return 0;
    }
    const rect = canvas.getBoundingClientRect();
    const pointX = ((event.clientX - rect.left) / rect.width) * frameGeometry.width;
    const pointY = ((event.clientY - rect.top) / rect.height) * frameGeometry.height;
    let nearestIndex = 0;
    let nearestDistance = Infinity;
    frameGeometry.slots.forEach((slot, index) => {
      const distance = Math.hypot(
        pointX - (slot.x + frameGeometry.slotWidth / 2),
        pointY - (slot.y + frameGeometry.slotHeight / 2),
      );
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });
    return nearestIndex;
  }

  function handleDragOverTarget(event: React.DragEvent, slotIndex: number | "frame") {
    if (!event.dataTransfer.types.includes(photoDragType)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const targetIndex = slotIndex === "frame" ? findSlotAt(event) : slotIndex;
    if (targetIndex !== dragSlot) {
      setDragSlot(targetIndex);
    }
  }

  function handleDropOnTarget(event: React.DragEvent, slotIndex: number | "frame") {
    const photoId = event.dataTransfer.getData(photoDragType);
    setDragSlot(null);
    if (!photoId) {
      return;
    }
    event.preventDefault();
    const targetIndex = slotIndex === "frame" ? findSlotAt(event) : slotIndex;
    assignPhotoToSlot(photoId, targetIndex);
    setActiveSlot(targetIndex);
  }

  function deletePhoto(photoId: string) {
    const target = photos.find((photo) => photo.id === photoId);
    if (!target || photos.length <= slotCount) {
      return;
    }
    releasePhotos([target]);
    setPhotos((current) => current.filter((photo) => photo.id !== photoId));
    setSlotIds((current) => current.map((id) => (id === photoId ? null : id)));
  }

  async function handleUpload(files: FileList | null) {
    if (!files || files.length === 0) {
      return;
    }
    const uploaded: Photo[] = [];
    for (const file of Array.from(files)) {
      const bitmap = await createImageBitmap(file);
      uploaded.push(await captureRawPhoto(bitmap, false));
    }
    setPhotos((current) => [...current, ...uploaded]);
  }

  function retakeAll() {
    releasePhotos(photos);
    setPhotos([]);
    setSlotIds([]);
    setActiveSlot(0);
    setLiveError(null);
    setPhase("capture");
  }

  function download() {
    resultCanvasRef.current?.toBlob((blob) => {
      if (blob) {
        downloadBlob(blob, `memories-${capturedAt}.png`);
      }
    }, "image/png");
  }

  async function downloadLiveStrip(target: LiveStripTarget) {
    if (!liveFrames) {
      return;
    }
    const isVideo = target === "mp4";
    setExportingLiveId(isVideo ? "mp4" : target.id);
    try {
      downloadBlob(
        await exportLiveStrip(stripOptions, liveFrames, target),
        `memories-${capturedAt}-strip-live${isVideo ? ".mp4" : `-${target.id}.gif`}`,
      );
    } catch {
      setLiveError(`Gagal membuat ${isVideo ? "video" : "GIF"} strip live photo`);
    } finally {
      setExportingLiveId(null);
    }
  }

  const gifSizes =
    gifEstimate && gifEstimate.options === stripOptions && gifEstimate.frames === liveFrames
      ? gifEstimate.sizes
      : null;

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
                    {seconds === 0 ? (
                      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 3l14 7-6 2-2 6z" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                        <circle cx="12" cy="13" r="7" />
                        <path d="M12 9v4l2 2M10 3h4" />
                      </svg>
                    )}
                    {seconds === 0 ? "Manual" : `${seconds}s`}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={isShooting}
                onClick={() => setLiveEnabled((current) => !current)}
                title="Rekam beberapa detik sebelum jepret, seperti Live Photo"
                className={`flex h-11 items-center gap-2 rounded-lg border px-4 text-base transition-colors disabled:opacity-40 ${
                  liveEnabled
                    ? "border-accent bg-accent/10 font-medium text-accent"
                    : "border-black/12 bg-white/40 text-black/65 hover:border-black/40"
                }`}
              >
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <circle cx="12" cy="12" r="2.5" />
                  <circle cx="12" cy="12" r="6" strokeDasharray="2 2.4" />
                  <circle cx="12" cy="12" r="9.5" />
                </svg>
                Live
              </button>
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
              {awaitingShutter && (
                <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1.5 text-xs font-medium whitespace-nowrap text-white">
                  {shotProgress && shotProgress.total > 1
                    ? `Foto ${shotProgress.current} dari ${shotProgress.total}. `
                    : ""}
                  Tekan Jepret atau Spasi saat siap
                </span>
              )}
            </div>

            <div className="flex flex-wrap justify-center gap-2 xl:absolute xl:top-15 xl:left-full xl:ml-6 xl:max-h-150 xl:w-32 xl:flex-col xl:flex-nowrap xl:overflow-y-auto">
              {Array.from({ length: tileCount }, (_, index) => {
                const photo = photos[index];
                return (
                  <button
                    key={photo?.id ?? `empty-${index}`}
                    type="button"
                    disabled={isShooting || status !== "ready"}
                    onClick={() => shoot(1, photo ? index : null)}
                    title={photo ? "Klik untuk memotret ulang" : "Klik untuk memotret"}
                    style={{
                      aspectRatio: layout.aspect,
                      backgroundImage: photo ? `url(${photo.url})` : undefined,
                    }}
                    className={`relative w-24 shrink-0 rounded-lg border-2 bg-black/6 bg-cover bg-center transition-colors xl:w-full ${
                      shootingIndex === index ? "border-accent" : "border-transparent hover:border-black/30"
                    }`}
                  >
                    {index >= slotCount && (
                      <span className="absolute top-1 left-1 rounded-full bg-white/90 px-1.5 text-[10px] font-semibold text-black/60">
                        Cadangan
                      </span>
                    )}
                    {photo?.clip && (
                      <span className="absolute right-1 bottom-1 rounded-full bg-accent px-1.5 text-[10px] font-semibold text-white">
                        LIVE
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col items-center gap-3 pt-2">
              {(pendingClips > 0 || liveError) && (
                <p className={`text-xs ${liveError ? "text-red-500" : "text-black/50"}`}>
                  {liveError ?? `Memproses live photo (${pendingClips})...`}
                </p>
              )}
              {awaitingShutter && (
                <button
                  type="button"
                  onClick={pressShutter}
                  className="flex h-15 w-80 items-center justify-center gap-2 rounded-full border-2 border-accent bg-accent text-lg font-semibold text-white transition-opacity hover:opacity-90"
                >
                  <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                    <circle cx="12" cy="13" r="3.5" />
                  </svg>
                  Jepret
                </button>
              )}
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
                  onClick={cancelShooting}
                  className="flex h-15 w-80 items-center justify-center rounded-full border-2 border-accent text-lg font-semibold text-accent transition-colors hover:bg-accent/5"
                >
                  Batalkan
                </button>
              ) : hasEnoughPhotos ? (
                <>
                  <button
                    type="button"
                    onClick={finishCapture}
                    className="flex h-15 w-80 items-center justify-center rounded-full border-2 border-accent bg-accent text-lg font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    Berikutnya ({photos.length} foto)
                  </button>
                  <button
                    type="button"
                    disabled={status !== "ready"}
                    onClick={() => shoot(1, null)}
                    className="flex h-12 w-80 items-center justify-center gap-2 rounded-full border-2 border-accent text-base font-semibold text-accent transition-colors hover:bg-accent/5 disabled:opacity-50"
                  >
                    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                      <circle cx="12" cy="13" r="3.5" />
                    </svg>
                    Tambah Foto
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={status !== "ready"}
                  onClick={() => shoot(slotCount - photos.length, null)}
                  className="flex h-15 w-80 items-center justify-center gap-2 rounded-full border-2 border-accent bg-accent text-lg font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                    <circle cx="12" cy="13" r="3.5" />
                  </svg>
                  Mulai Foto
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex w-full flex-col items-center gap-10">
            <h1 className="text-2xl font-semibold text-black">Photo Booth Online</h1>
            <div className="flex w-full flex-col items-center gap-10 lg:flex-row lg:items-start lg:justify-center lg:gap-16">
              <div className="flex max-w-full flex-col items-center gap-10">
                <div
                  className="relative max-w-full"
                  onDragOver={(event) => handleDragOverTarget(event, "frame")}
                  onDragLeave={() => setDragSlot(null)}
                  onDrop={(event) => handleDropOnTarget(event, "frame")}
                >
                  <canvas
                    ref={resultCanvasRef}
                    className="block h-auto max-h-150 w-auto max-w-full drop-shadow-xl"
                  />
                  {dragSlot !== null && frameGeometry.slots[dragSlot] && (
                    <div
                      className="pointer-events-none absolute border-4 border-dashed border-accent bg-accent/20"
                      style={{
                        left: `${(frameGeometry.slots[dragSlot].x / frameGeometry.width) * 100}%`,
                        top: `${(frameGeometry.slots[dragSlot].y / frameGeometry.height) * 100}%`,
                        width: `${(frameGeometry.slotWidth / frameGeometry.width) * 100}%`,
                        height: `${(frameGeometry.slotHeight / frameGeometry.height) * 100}%`,
                        borderRadius: frameStyle.photoRadius / 4,
                      }}
                    />
                  )}
                </div>

                {hasLiveSlots && (
                  <div className="flex max-w-full flex-col items-center gap-4">
                    <div className="text-sm font-medium text-black/80">Live Photo Strip</div>
                    <canvas
                      ref={liveCanvasRef}
                      className="block h-auto max-h-150 w-auto max-w-full drop-shadow-xl"
                    />
                    {pendingClips > 0 && (
                      <p className="text-xs text-black/50">Memproses live photo ({pendingClips})...</p>
                    )}
                    <button
                      type="button"
                      disabled={!liveFrames || exportingLiveId !== null}
                      onClick={() => downloadLiveStrip("mp4")}
                      className="flex h-14 w-72 flex-col items-center justify-center rounded-full border-2 border-accent bg-accent text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      <span className="text-base leading-tight font-semibold">
                        {exportingLiveId === "mp4" ? "Membuat video..." : "Unduh Video (MP4)"}
                      </span>
                      <span className="text-[11px] leading-tight opacity-80">Disarankan</span>
                    </button>
                    <div className="flex flex-col items-center gap-2">
                      <div className="flex gap-2">
                        {gifPresets.map((preset: GifPreset) => (
                          <button
                            key={preset.id}
                            type="button"
                            disabled={!liveFrames || exportingLiveId !== null}
                            onClick={() => downloadLiveStrip(preset)}
                            className="flex h-14 w-24 flex-col items-center justify-center rounded-2xl border-2 border-accent text-accent transition-colors hover:bg-accent/5 disabled:opacity-50"
                          >
                            <span className="text-sm leading-tight font-semibold">
                              {exportingLiveId === preset.id ? "Membuat..." : `GIF ${preset.label}`}
                            </span>
                            <span className="text-[11px] leading-tight opacity-70">
                              {gifSizes?.[preset.id] ? `~${formatBytes(gifSizes[preset.id])}` : "Menghitung..."}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
                {liveError && <p className="text-xs text-red-500">{liveError}</p>}
              </div>

              <div className="flex w-full max-w-xl flex-col gap-8">
                <div>
                  <div className="mb-4 text-center text-sm font-medium text-black/80">Slot kisi</div>
                  <div className="flex flex-wrap justify-center gap-3">
                    {resolvedSlotIds.map((id, index) => {
                      const photo = photos.find((item) => item.id === id);
                      return (
                        <button
                          key={index}
                          type="button"
                          onClick={() => setActiveSlot(index)}
                          onDragOver={(event) => handleDragOverTarget(event, index)}
                          onDragLeave={() => setDragSlot(null)}
                          onDrop={(event) => handleDropOnTarget(event, index)}
                          title="Pilih slot ini, lalu klik foto di bawah untuk menggantinya"
                          style={{
                            aspectRatio: layout.aspect,
                            backgroundImage: photo ? `url(${photo.url})` : undefined,
                          }}
                          className={`relative w-24 overflow-hidden rounded-xl border-2 bg-black/6 bg-cover bg-center transition-colors ${
                            dragSlot === index
                              ? "border-accent bg-accent/20"
                              : activeSlotIndex === index
                                ? "border-accent ring-2 ring-accent/30"
                                : "border-transparent hover:border-black/30"
                          }`}
                        >
                          <span className="absolute top-1 left-1 flex size-5 items-center justify-center rounded-full bg-white/90 text-[10px] font-semibold text-black/70">
                            {index + 1}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-center text-sm font-medium text-black/80">
                    Semua foto ({photos.length})
                  </div>
                  <p className="mb-4 text-center text-xs text-black/50">
                    Seret foto ke frame atau ke slot, atau klik untuk dipakai di slot {activeSlotIndex + 1}.
                  </p>
                  <div className="flex flex-wrap justify-center gap-3">
                    {photos.map((photo, index) => {
                      const usedAt = resolvedSlotIds.indexOf(photo.id);
                      return (
                        <div
                          key={photo.id}
                          className="group relative w-28"
                          onMouseEnter={() => setHoverPhotoId(photo.id)}
                          onMouseLeave={() => setHoverPhotoId(null)}
                        >
                          <button
                            type="button"
                            draggable
                            onDragStart={(event) => startPhotoDrag(event, photo.id)}
                            onDragEnd={() => setDragSlot(null)}
                            onClick={() => pickPhotoForSlot(photo.id)}
                            title={`Seret ke frame, atau klik untuk dipakai di slot ${activeSlotIndex + 1}`}
                            style={{
                              aspectRatio: layout.aspect,
                              backgroundImage: `url(${photo.url})`,
                            }}
                            className={`relative block w-full cursor-grab overflow-hidden rounded-xl border-2 bg-black/6 bg-cover bg-center transition-colors active:cursor-grabbing ${
                              usedAt >= 0 ? "border-accent" : "border-transparent hover:border-black/30"
                            }`}
                          >
                            {photo.clip && hoverPhotoId === photo.id && (
                              <video
                                src={photo.clip.url}
                                autoPlay
                                loop
                                muted
                                playsInline
                                className="pointer-events-none absolute inset-0 size-full object-cover"
                              />
                            )}
                            <span className="absolute top-1 left-1 flex size-5 items-center justify-center rounded-full bg-white/90 text-[10px] font-semibold text-black/70">
                              {index + 1}
                            </span>
                            {usedAt >= 0 && (
                              <span className="absolute right-1 bottom-1 rounded-full bg-accent px-1.5 text-[10px] font-semibold text-white">
                                Slot {usedAt + 1}
                              </span>
                            )}
                            {photo.clip && (
                              <span className="absolute bottom-1 left-1 rounded-full bg-black/60 px-1.5 text-[10px] font-semibold text-white">
                                LIVE
                              </span>
                            )}
                          </button>
                          <div className="mt-1.5 flex gap-1">
                            <button
                              type="button"
                              onClick={() => downloadBlob(photo.blob, `memories-foto-${index + 1}.jpg`)}
                              className="flex-1 rounded-full border border-black/12 py-1 text-[11px] font-medium text-black/70 transition-colors hover:border-accent hover:text-accent"
                            >
                              Foto
                            </button>
                            <button
                              type="button"
                              disabled={!photo.clip}
                              onClick={() =>
                                photo.clip && downloadBlob(photo.clip.blob, `memories-live-${index + 1}.mp4`)
                              }
                              title={photo.clip ? "Unduh live photo" : "Live photo tidak tersedia"}
                              className="flex-1 rounded-full border border-black/12 py-1 text-[11px] font-medium text-black/70 transition-colors enabled:hover:border-accent enabled:hover:text-accent disabled:opacity-30"
                            >
                              Live
                            </button>
                          </div>
                          <div className="absolute top-1 right-1 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={() => startRetake(index)}
                              title="Potret ulang foto ini"
                              aria-label={`Potret ulang foto ${index + 1}`}
                              className="flex size-6 items-center justify-center rounded-full bg-white/90 text-black/70 hover:text-accent"
                            >
                              <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                                <circle cx="12" cy="13" r="3.5" />
                              </svg>
                            </button>
                            {photos.length > slotCount && (
                              <button
                                type="button"
                                onClick={() => deletePhoto(photo.id)}
                                title="Hapus foto ini"
                                aria-label={`Hapus foto ${index + 1}`}
                                className="flex size-6 items-center justify-center rounded-full bg-white/90 text-black/70 hover:text-red-500"
                              >
                                <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                                  <path d="m6 6 12 12M18 6 6 18" />
                                </svg>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-4 text-center text-sm font-medium text-black/80">Kisi</div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {layoutButtons(selectResultLayout, photos.length)}
                  </div>
                  {photos.length < Math.max(...layouts.map((item) => item.columns * item.rows)) && (
                    <p className="mt-2 text-center text-xs text-black/50">
                      Kisi yang butuh lebih dari {photos.length} foto tidak bisa dipilih. Tambah foto untuk memakainya.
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
