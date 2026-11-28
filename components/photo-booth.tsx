"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { WrappedCanvas } from "mediabunny";
import Link from "next/link";
import { useAuth } from "@/components/auth-provider";
import { Navbar } from "@/components/navbar";
import { SegmentedTabs } from "@/components/segmented-tabs";
import { useCamera } from "@/hooks/use-camera";
import { useFrameBuffer } from "@/hooks/use-frame-buffer";
import { captureRawPhoto } from "@/lib/capture-photo";
import { composeStrip, getFrameGeometry, type StripOptions } from "@/lib/compose-strip";
import { downloadBlob, formatBytes } from "@/lib/download";
import { ApiError } from "@/lib/api";
import { maxRawPhotos } from "@/lib/config";
import { saveResult } from "@/lib/gallery";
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
  patternScaleControl,
  type FrameStyle,
} from "@/lib/frames";
import { createPatternPreview, patterns, type FramePatternId } from "@/lib/patterns";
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
type SettingsTab = "photos" | "frame" | "effects";
type PreviewTab = "static" | "live";

const settingsTabs: { id: SettingsTab; label: string }[] = [
  { id: "photos", label: "Foto" },
  { id: "frame", label: "Bingkai" },
  { id: "effects", label: "Efek" },
];

const contentFrameKeys = [
  "color",
  "patternId",
  "patternColor",
  "patternScale",
  "caption",
  "showDate",
];

const sectionTitleClass = "text-base font-semibold text-black/85";
const sectionHintClass = "mt-1 text-xs text-black/55";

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
  const { user, openLogin } = useAuth();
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
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("photos");
  const [previewTab, setPreviewTab] = useState<PreviewTab>("static");
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const [saveProgress, setSaveProgress] = useState<{ done: number; total: number } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedOptions, setSavedOptions] = useState<StripOptions | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const resultCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const retakeDialogRef = useRef<HTMLDialogElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
  const activePreview: PreviewTab = hasLiveSlots ? previewTab : "static";
  const isPatternPanelOpen = phase === "result" && settingsTab === "frame";
  const patternPreviews = useMemo(
    () =>
      isPatternPanelOpen
        ? patterns.map((pattern) => ({
            id: pattern.id,
            label: pattern.label,
            url: createPatternPreview(pattern.id, 160, frameStyle.patternColor, frameStyle.color),
          }))
        : [],
    [isPatternPanelOpen, frameStyle.patternColor, frameStyle.color],
  );
  const previewTabs: { id: PreviewTab; label: string }[] = [
    { id: "static", label: "Strip Foto" },
    { id: "live", label: "Live Strip" },
  ];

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

  function showToast(message: string) {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ id: new Date().getTime(), message });
    toastTimerRef.current = setTimeout(() => setToast(null), 2200);
  }

  function selectStep(nextPhase: BoothPhase) {
    if (nextPhase === "result" && capturedAt === 0) {
      finishCapture();
      return;
    }
    setPhase(nextPhase);
  }

  function updateFrameStyle(patch: Partial<FrameStyle>) {
    const isShapeChange = Object.keys(patch).some((key) => !contentFrameKeys.includes(key));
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
      patternId: current.patternId,
      patternColor: current.patternColor,
      patternScale: current.patternScale,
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
    retakeDialogRef.current?.close();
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
        showToast("Strip foto diunduh");
      }
    }, "image/png");
  }

  async function saveToGallery() {
    const canvas = resultCanvasRef.current;
    if (!user) {
      openLogin();
      return;
    }
    if (!canvas || saveProgress || exportingLiveId !== null) {
      return;
    }
    setSaveError(null);
    setSaveProgress({ done: 0, total: 0 });
    const optionsAtSave = stripOptions;
    try {
      const strip = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Gagal membuat strip"))), "image/png");
      });
      const liveStrip = liveFrames ? await exportLiveStrip(optionsAtSave, liveFrames, "mp4") : null;
      await saveResult(
        { raws: photos.slice(0, maxRawPhotos).map((photo) => photo.blob), strip, liveStrip },
        (done, total) => setSaveProgress({ done, total }),
      );
      setSavedOptions(optionsAtSave);
      showToast("Hasil tersimpan di galeri");
    } catch (error) {
      setSaveError(error instanceof ApiError || error instanceof Error ? error.message : "Gagal menyimpan, coba lagi");
    } finally {
      setSaveProgress(null);
    }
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
      showToast(isVideo ? "Video strip diunduh" : `GIF ${target.label} diunduh`);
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
        <label key={control.key} className="flex flex-col gap-1.5 text-xs text-black/60">
          <span className="flex justify-between">
            {control.label}
            <span className="font-medium text-black/70">{params[control.key].toFixed(2)}</span>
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
          aria-pressed={layout.id === item.id}
          className={`press flex h-28 flex-col items-center justify-center gap-2 rounded-xl border px-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60 ${
            layout.id === item.id
              ? "border-accent bg-accent/10 text-accent-ink"
              : "border-black/15 text-black/70 enabled:hover:border-black/40"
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
          {isUnavailable && (
            <span className="-mt-1 text-[11px] font-normal text-black/70">Butuh {requiredPhotos} foto</span>
          )}
        </button>
      );
    });

  const presetButtons = filterPresets.map((preset) => (
    <button
      key={preset.id}
      type="button"
      onClick={() => selectPreset(preset.id)}
      aria-pressed={presetId === preset.id}
      className={`press rounded-full border px-3.5 py-1.5 text-xs font-medium ${
        presetId === preset.id
          ? "border-accent bg-accent text-white"
          : "border-black/15 text-black/70 hover:border-black/40"
      }`}
    >
      {preset.label}
    </button>
  ));

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar
        phase={phase}
        canOpenResult={photos.length >= slotCount}
        isBusy={isShooting}
        onSelectStep={selectStep}
      />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center px-4 py-8 sm:px-6">
        {phase === "capture" ? (
          <div className="relative flex w-full max-w-180 flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <div className="grid w-full grid-cols-4 gap-2 sm:flex sm:w-auto sm:gap-3">
                {timerOptions.map((seconds) => (
                  <button
                    key={seconds}
                    type="button"
                    disabled={isShooting}
                    onClick={() => setTimerSeconds(seconds)}
                    className={`press flex h-11 items-center justify-center gap-1.5 rounded-lg border bg-white/40 px-2 text-sm sm:justify-start sm:gap-2 sm:px-4 sm:text-base disabled:opacity-40 ${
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
                className={`press flex h-11 items-center gap-1.5 rounded-lg border px-3 text-sm sm:gap-2 sm:px-4 sm:text-base disabled:opacity-40 ${
                  liveEnabled
                    ? "border-accent bg-accent/10 font-medium text-accent-ink"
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
                className={`press flex h-11 cursor-pointer items-center gap-2 rounded-full border border-accent bg-white/40 px-4 text-sm font-medium text-accent-ink hover:bg-accent/5 sm:h-10 sm:px-5 ${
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
              className={`relative flex w-full justify-center gap-2 xl:absolute xl:top-15 xl:right-full xl:mr-6 xl:w-auto xl:flex-col ${
                isShooting ? "pointer-events-none opacity-40" : ""
              }`}
            >
              <div className="flex w-full max-w-sm gap-2 rounded-2xl border border-black/5 bg-white p-2 shadow-lg xl:w-auto xl:max-w-none xl:flex-col">
                {toolButtons.map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setActivePanel(activePanel === tool.id ? null : tool.id)}
                    className={`press flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border text-xs font-medium xl:w-16 xl:flex-none ${
                      activePanel === tool.id
                        ? "border-accent bg-accent/10 text-accent-ink"
                        : "border-transparent bg-black/6 text-black/80 hover:bg-black/10"
                    }`}
                  >
                    {tool.icon}
                    <span className="leading-none">{tool.label}</span>
                  </button>
                ))}
              </div>

              {activePanel && (
                <div className="absolute top-full left-1/2 z-20 mt-3 max-h-96 w-[min(18rem,calc(100vw-2rem))] -translate-x-1/2 overflow-y-auto rounded-2xl border border-black/10 bg-white p-4 shadow-xl xl:top-0 xl:left-full xl:mt-0 xl:ml-4 xl:translate-x-0">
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
                      className="rounded-full border border-accent px-4 py-1.5 text-xs font-medium text-accent-ink"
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

            <div className="grid grid-cols-4 justify-center gap-2 sm:flex sm:flex-wrap xl:absolute xl:top-15 xl:left-full xl:ml-6 xl:max-h-150 xl:w-32 xl:flex-col xl:flex-nowrap xl:overflow-y-auto">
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
                    className={`relative w-full min-w-0 shrink-0 rounded-lg border-2 sm:w-24 bg-black/6 bg-cover bg-center transition-colors xl:w-full ${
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
                  className="press flex h-15 w-full max-w-none sm:max-w-80 animate-pop-in items-center justify-center gap-2 rounded-full border-2 border-accent bg-accent text-lg font-semibold text-white hover:opacity-90"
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
                  className="press flex h-15 w-full max-w-none sm:max-w-80 items-center justify-center rounded-full border-2 border-accent text-lg font-semibold text-accent-ink hover:bg-accent/5"
                >
                  Batalkan
                </button>
              ) : isShooting ? (
                <button
                  type="button"
                  onClick={cancelShooting}
                  className="press flex h-15 w-full max-w-none sm:max-w-80 items-center justify-center rounded-full border-2 border-accent text-lg font-semibold text-accent-ink hover:bg-accent/5"
                >
                  Batalkan
                </button>
              ) : hasEnoughPhotos ? (
                <>
                  <button
                    type="button"
                    onClick={finishCapture}
                    className="press flex h-15 w-full max-w-none sm:max-w-80 items-center justify-center rounded-full border-2 border-accent bg-accent text-lg font-semibold text-white hover:opacity-90"
                  >
                    Berikutnya ({photos.length} foto)
                  </button>
                  <button
                    type="button"
                    disabled={status !== "ready"}
                    onClick={() => shoot(1, null)}
                    className="press flex h-12 w-full max-w-none sm:max-w-80 items-center justify-center gap-2 rounded-full border-2 border-accent text-base font-semibold text-accent-ink hover:bg-accent/5 disabled:opacity-50"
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
                  className="press flex h-15 w-full max-w-none sm:max-w-80 items-center justify-center gap-2 rounded-full border-2 border-accent bg-accent text-lg font-semibold text-white hover:opacity-90 disabled:opacity-50"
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
          <div className="w-full animate-fade-in">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl font-semibold text-black sm:text-3xl">Hasil Foto Kamu</h2>
                <p className="mt-1 text-sm text-balance text-black/60">
                  Atur bingkai dan efek sesuai seleramu, lalu unduh hasilnya.
                </p>
              </div>
              <button
                type="button"
                onClick={() => retakeDialogRef.current?.showModal()}
                className="press flex h-10 items-center gap-2 rounded-full border-2 border-black/15 px-4 text-sm font-semibold text-black/70 hover:border-accent hover:text-accent-ink"
              >
                <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5" />
                </svg>
                Ambil Ulang
              </button>
            </div>

            <div className="grid gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
              <section
                aria-label="Pratinjau hasil"
                className="animate-fade-up rounded-3xl border border-black/8 bg-white p-4 shadow-sm lg:sticky lg:top-24 lg:col-span-5"
              >
                {hasLiveSlots && (
                  <SegmentedTabs
                    ariaLabel="Jenis pratinjau"
                    tabs={previewTabs}
                    value={activePreview}
                    onChange={setPreviewTab}
                  />
                )}

                <div
                  className={`flex min-h-72 items-center justify-center rounded-2xl bg-black/4 p-4 ${
                    hasLiveSlots ? "mt-4" : ""
                  }`}
                >
                  <div
                    className={`relative max-w-full ${activePreview === "static" ? "" : "hidden"}`}
                    onDragOver={(event) => handleDragOverTarget(event, "frame")}
                    onDragLeave={() => setDragSlot(null)}
                    onDrop={(event) => handleDropOnTarget(event, "frame")}
                  >
                    <canvas
                      ref={resultCanvasRef}
                      className="block h-auto max-h-[44svh] w-auto max-w-full drop-shadow-xl"
                    />
                    {dragSlot !== null && frameGeometry.slots[dragSlot] && (
                      <div
                        className="pointer-events-none absolute animate-fade-in border-4 border-dashed border-accent bg-accent/20"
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
                    <canvas
                      ref={liveCanvasRef}
                      className={`block h-auto max-h-[44svh] w-auto max-w-full drop-shadow-xl ${
                        activePreview === "live" ? "" : "hidden"
                      }`}
                    />
                  )}
                </div>

                {pendingClips > 0 && (
                  <p className="mt-3 flex items-center justify-center gap-2 text-xs text-black/60">
                    <svg viewBox="0 0 24 24" className="size-3.5 animate-spin" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                      <path d="M12 3a9 9 0 1 0 9 9" />
                    </svg>
                    Memproses live photo ({pendingClips})
                  </p>
                )}
                {liveError && (
                  <p role="alert" className="mt-3 text-center text-xs text-red-500">
                    {liveError}
                  </p>
                )}

                <div className="mt-4 flex flex-col gap-3">
                  {activePreview === "static" ? (
                    <>
                      <button
                        type="button"
                        onClick={download}
                        className="press flex h-13 items-center justify-center gap-2 rounded-full bg-accent text-base font-semibold text-white hover:opacity-90"
                      >
                        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 4v11M7 10l5 5 5-5M4 19h16" />
                        </svg>
                        Unduh Strip (PNG)
                      </button>
                      <p className="text-center text-xs text-black/50">
                        {frameGeometry.width} x {frameGeometry.height} px
                      </p>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={!liveFrames || exportingLiveId !== null}
                        onClick={() => downloadLiveStrip("mp4")}
                        className="press flex h-13 items-center justify-center gap-2 rounded-full bg-accent text-base font-semibold text-white hover:opacity-90 disabled:opacity-60"
                      >
                        {exportingLiveId === "mp4" ? (
                          <svg viewBox="0 0 24 24" className="size-5 animate-spin" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                            <path d="M12 3a9 9 0 1 0 9 9" />
                          </svg>
                        ) : (
                          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M12 4v11M7 10l5 5 5-5M4 19h16" />
                          </svg>
                        )}
                        {exportingLiveId === "mp4" ? "Membuat video..." : "Unduh Video (MP4)"}
                        {exportingLiveId !== "mp4" && (
                          <span className="rounded-full bg-white/25 px-2 py-0.5 text-[11px] font-medium">Disarankan</span>
                        )}
                      </button>
                      <div className="grid grid-cols-3 gap-2">
                        {gifPresets.map((preset: GifPreset) => (
                          <button
                            key={preset.id}
                            type="button"
                            disabled={!liveFrames || exportingLiveId !== null}
                            onClick={() => downloadLiveStrip(preset)}
                            className="press flex h-14 flex-col items-center justify-center rounded-2xl border-2 border-accent/60 text-accent-ink hover:border-accent hover:bg-accent/5 disabled:opacity-50"
                          >
                            <span className="text-sm leading-tight font-semibold">
                              {exportingLiveId === preset.id ? "Membuat..." : `GIF ${preset.label}`}
                            </span>
                            <span className="text-[11px] leading-tight text-black/60">
                              {gifSizes?.[preset.id] ? `~${formatBytes(gifSizes[preset.id])}` : "Menghitung..."}
                            </span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  {savedOptions === stripOptions ? (
                    <Link
                      href="/galeri"
                      className="press flex h-12 items-center justify-center gap-2 rounded-full border-2 border-green-600/60 text-sm font-semibold text-green-700 hover:bg-green-50"
                    >
                      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m5 12 5 5L20 7" />
                      </svg>
                      Tersimpan, buka Galeri
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={saveProgress !== null || exportingLiveId !== null || (hasLiveSlots && !liveFrames)}
                      onClick={saveToGallery}
                      className="press flex h-12 items-center justify-center gap-2 rounded-full border-2 border-accent text-sm font-semibold text-accent-ink hover:bg-accent/5 disabled:opacity-60"
                    >
                      {saveProgress ? (
                        <svg viewBox="0 0 24 24" className="size-5 animate-spin" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                          <path d="M12 3a9 9 0 1 0 9 9" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6" />
                        </svg>
                      )}
                      {saveProgress
                        ? saveProgress.total > 0
                          ? `Menyimpan ${saveProgress.done}/${saveProgress.total}...`
                          : "Menyiapkan..."
                        : user
                          ? "Simpan ke Galeri"
                          : "Masuk untuk Simpan"}
                    </button>
                  )}
                  {saveError && (
                    <p role="alert" className="text-center text-xs text-red-600">
                      {saveError}{" "}
                      {saveError.includes("10 sesi") && (
                        <Link href="/galeri" className="font-semibold underline">
                          Kelola galeri
                        </Link>
                      )}
                    </p>
                  )}
                </div>
              </section>

              <section
                aria-label="Pengaturan hasil"
                className="animate-fade-up rounded-3xl border border-black/8 bg-white shadow-sm lg:col-span-7"
                style={{ animationDelay: "80ms" }}
              >
                <div className="border-b border-black/5 p-4">
                  <SegmentedTabs
                    ariaLabel="Pengaturan hasil"
                    tabs={settingsTabs}
                    value={settingsTab}
                    onChange={setSettingsTab}
                  />
                </div>

                <div key={settingsTab} className="flex animate-fade-in flex-col gap-7 p-5">
                  {settingsTab === "photos" && (
                    <>
                      <div>
                        <h3 className={sectionTitleClass}>Slot di bingkai</h3>
                        <p className={sectionHintClass}>
                          Klik slot lalu klik foto, atau seret foto ke bingkai.
                        </p>
                        <div className="mt-3 grid grid-cols-4 gap-3 sm:grid-cols-6">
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
                                aria-label={`Slot ${index + 1}`}
                                aria-pressed={activeSlotIndex === index}
                                style={{
                                  aspectRatio: layout.aspect,
                                  backgroundImage: photo ? `url(${photo.url})` : undefined,
                                }}
                                className={`press relative w-full overflow-hidden rounded-xl border-2 bg-black/6 bg-cover bg-center ${
                                  dragSlot === index
                                    ? "border-accent bg-accent/20"
                                    : activeSlotIndex === index
                                      ? "border-accent ring-2 ring-accent/30"
                                      : "border-transparent hover:border-black/30"
                                }`}
                              >
                                <span className="absolute top-1 left-1 flex size-5 items-center justify-center rounded-full bg-white/90 text-[11px] font-semibold text-black/70">
                                  {index + 1}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between">
                          <h3 className={sectionTitleClass}>Semua foto</h3>
                          <span className="rounded-full bg-black/5 px-2.5 py-0.5 text-xs font-medium text-black/60">
                            {photos.length}
                          </span>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {photos.map((photo, index) => {
                            const usedAt = resolvedSlotIds.indexOf(photo.id);
                            return (
                              <div
                                key={photo.id}
                                className="group flex flex-col gap-2"
                                onMouseEnter={() => setHoverPhotoId(photo.id)}
                                onMouseLeave={() => setHoverPhotoId(null)}
                              >
                                <div className="relative">
                                  <button
                                    type="button"
                                    draggable
                                    onDragStart={(event) => startPhotoDrag(event, photo.id)}
                                    onDragEnd={() => setDragSlot(null)}
                                    onClick={() => pickPhotoForSlot(photo.id)}
                                    title={`Seret ke bingkai, atau klik untuk dipakai di slot ${activeSlotIndex + 1}`}
                                    style={{
                                      aspectRatio: layout.aspect,
                                      backgroundImage: `url(${photo.url})`,
                                    }}
                                    className={`relative block w-full cursor-grab overflow-hidden rounded-xl border-2 bg-black/6 bg-cover bg-center transition-colors active:cursor-grabbing ${
                                      usedAt >= 0 ? "border-black/15 hover:border-black/30" : "border-transparent opacity-80 hover:border-black/30 hover:opacity-100"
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
                                    <span className="absolute top-1 left-1 flex size-5 items-center justify-center rounded-full bg-white/90 text-[11px] font-semibold text-black/70">
                                      {index + 1}
                                    </span>
                                    {usedAt >= 0 && (
                                      <span className="absolute right-1 bottom-1 rounded-full bg-accent px-1.5 text-[10px] font-semibold text-white">
                                        Slot {usedAt + 1}
                                      </span>
                                    )}
                                    {photo.clip && (
                                      <span className="absolute bottom-1 left-1 rounded-full bg-black/65 px-1.5 text-[10px] font-semibold text-white">
                                        LIVE
                                      </span>
                                    )}
                                  </button>
                                  <div className="absolute top-1 right-1 flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
                                    <button
                                      type="button"
                                      onClick={() => startRetake(index)}
                                      title="Potret ulang foto ini"
                                      aria-label={`Potret ulang foto ${index + 1}`}
                                      className="press flex size-7 items-center justify-center rounded-full bg-white/95 text-black/70 shadow-sm hover:text-accent-ink pointer-coarse:size-9"
                                    >
                                      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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
                                        className="press flex size-7 items-center justify-center rounded-full bg-white/95 text-black/70 shadow-sm hover:text-red-500 pointer-coarse:size-9"
                                      >
                                        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                                          <path d="m6 6 12 12M18 6 6 18" />
                                        </svg>
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      downloadBlob(photo.blob, `memories-foto-${index + 1}.jpg`);
                                      showToast(`Foto ${index + 1} diunduh`);
                                    }}
                                    className="press flex h-8 items-center justify-center rounded-full border border-black/15 text-xs font-medium text-black/70 hover:border-accent hover:text-accent-ink pointer-coarse:h-10"
                                  >
                                    Foto
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!photo.clip}
                                    onClick={() => {
                                      if (photo.clip) {
                                        downloadBlob(photo.clip.blob, `memories-live-${index + 1}.mp4`);
                                        showToast(`Live photo ${index + 1} diunduh`);
                                      }
                                    }}
                                    title={photo.clip ? "Unduh live photo" : "Live photo tidak tersedia"}
                                    className="press flex h-8 items-center justify-center rounded-full border border-black/15 text-xs font-medium text-black/70 enabled:hover:border-accent enabled:hover:text-accent-ink disabled:opacity-35 pointer-coarse:h-10"
                                  >
                                    Live
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}

                  {settingsTab === "frame" && (
                    <>
                      <div>
                        <h3 className={sectionTitleClass}>Tata letak</h3>
                        <div className="mt-3 grid grid-cols-3 gap-2">
                          {layoutButtons(selectResultLayout, photos.length)}
                        </div>
                      </div>

                      <div>
                        <h3 className={sectionTitleClass}>Warna bingkai</h3>
                        <div className="mt-3 flex flex-wrap gap-3">
                          <label
                            title="Pilih warna sendiri"
                            className="press relative size-8 shrink-0 cursor-pointer overflow-hidden rounded-full"
                            style={{ backgroundImage: rainbowGradient }}
                          >
                            <input
                              type="color"
                              aria-label="Pilih warna bingkai sendiri"
                              value={frameStyle.color}
                              onChange={(event) => updateFrameStyle({ color: event.target.value })}
                              className="absolute inset-0 size-full cursor-pointer opacity-0"
                            />
                          </label>
                          {frameColors.map((color) => (
                            <button
                              key={color}
                              type="button"
                              aria-label={`Warna bingkai ${color}`}
                              aria-pressed={frameStyle.color === color}
                              title={color}
                              onClick={() => updateFrameStyle({ color })}
                              style={{ backgroundColor: color }}
                              className={`press size-8 shrink-0 rounded-full border border-black/25 ${
                                frameStyle.color === color ? "ring-2 ring-accent ring-offset-2" : ""
                              }`}
                            />
                          ))}
                        </div>
                      </div>

                      <div>
                        <h3 className={sectionTitleClass}>Pola latar</h3>
                        <div className="mt-3 grid grid-cols-4 gap-2.5 sm:grid-cols-5">
                          <button
                            type="button"
                            aria-pressed={frameStyle.patternId === "none"}
                            onClick={() => updateFrameStyle({ patternId: "none" })}
                            className="press group flex flex-col items-center gap-1.5"
                          >
                            <span
                              style={{ backgroundColor: frameStyle.color }}
                              className={`flex aspect-square w-full items-center justify-center rounded-xl border-2 text-black/40 ${
                                frameStyle.patternId === "none"
                                  ? "border-accent ring-2 ring-accent/25"
                                  : "border-black/15 group-hover:border-black/40"
                              }`}
                            >
                              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                                <circle cx="12" cy="12" r="8" />
                                <path d="m6.5 6.5 11 11" />
                              </svg>
                            </span>
                            <span className="text-[11px] leading-tight font-medium text-black/70">Polos</span>
                          </button>
                          {patternPreviews.map((pattern) => (
                            <button
                              key={pattern.id}
                              type="button"
                              aria-pressed={frameStyle.patternId === pattern.id}
                              onClick={() => updateFrameStyle({ patternId: pattern.id as FramePatternId })}
                              className="press group flex flex-col items-center gap-1.5"
                            >
                              <span
                                style={{ backgroundImage: `url(${pattern.url})` }}
                                className={`relative block aspect-square w-full rounded-xl border-2 bg-cover bg-center ${
                                  frameStyle.patternId === pattern.id
                                    ? "border-accent ring-2 ring-accent/25"
                                    : "border-black/15 group-hover:border-black/40"
                                }`}
                              >
                                {frameStyle.patternId === pattern.id && (
                                  <span className="absolute -top-1.5 -right-1.5 flex size-5 animate-pop-in items-center justify-center rounded-full bg-accent-ink text-white shadow-sm">
                                    <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                                      <path d="m5 12 5 5L20 7" />
                                    </svg>
                                  </span>
                                )}
                              </span>
                              <span className="text-[11px] leading-tight font-medium text-black/70">
                                {pattern.label}
                              </span>
                            </button>
                          ))}
                        </div>

                        {frameStyle.patternId !== "none" && (
                          <div className="mt-4 flex animate-fade-in flex-col gap-4 rounded-2xl bg-black/4 p-4">
                            <div>
                              <span className="text-xs font-medium text-black/70">Warna pola</span>
                              <div className="mt-2.5 flex flex-wrap gap-2.5">
                                <label
                                  title="Pilih warna pola sendiri"
                                  className={`press relative size-7 shrink-0 cursor-pointer overflow-hidden rounded-full ${
                                    frameColors.includes(frameStyle.patternColor)
                                      ? ""
                                      : "ring-2 ring-accent ring-offset-2"
                                  }`}
                                  style={{ backgroundImage: rainbowGradient }}
                                >
                                  <input
                                    type="color"
                                    aria-label="Pilih warna pola sendiri"
                                    value={frameStyle.patternColor}
                                    onChange={(event) => updateFrameStyle({ patternColor: event.target.value })}
                                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                                  />
                                </label>
                                {frameColors.map((color) => (
                                  <button
                                    key={color}
                                    type="button"
                                    aria-label={`Warna pola ${color}`}
                                    aria-pressed={frameStyle.patternColor === color}
                                    title={color}
                                    onClick={() => updateFrameStyle({ patternColor: color })}
                                    style={{ backgroundColor: color }}
                                    className={`press size-7 shrink-0 rounded-full border border-black/25 ${
                                      frameStyle.patternColor === color ? "ring-2 ring-accent ring-offset-2" : ""
                                    }`}
                                  />
                                ))}
                              </div>
                            </div>
                            <label className="flex flex-col gap-1.5 text-xs text-black/60">
                              <span className="flex justify-between">
                                Ukuran pola
                                <span className="font-medium text-black/70">{frameStyle.patternScale}%</span>
                              </span>
                              <input
                                type="range"
                                min={patternScaleControl.min}
                                max={patternScaleControl.max}
                                step={patternScaleControl.step}
                                value={frameStyle.patternScale}
                                onChange={(event) =>
                                  updateFrameStyle({ patternScale: Number(event.target.value) })
                                }
                              />
                            </label>
                          </div>
                        )}
                      </div>

                      <div>
                        <h3 className={sectionTitleClass}>Bentuk bingkai</h3>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {framePresets.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => selectFramePreset(preset.id)}
                              className={`press rounded-full border px-4 py-1.5 text-xs font-medium ${
                                framePresetId === preset.id
                                  ? "border-accent bg-accent text-white"
                                  : "border-black/15 text-black/70 hover:border-black/40"
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                          {framePresetId === "custom" && (
                            <span className="animate-pop-in rounded-full border border-accent px-4 py-1.5 text-xs font-medium text-accent-ink">
                              Kustom
                            </span>
                          )}
                        </div>
                        <details className="group mt-4 rounded-2xl border border-black/10">
                          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium text-black/70 [&::-webkit-details-marker]:hidden">
                            Atur bentuk lanjutan
                            <svg viewBox="0 0 24 24" className="size-4 transition-transform duration-200 group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="m6 9 6 6 6-6" />
                            </svg>
                          </summary>
                          <div className="flex flex-col gap-4 px-4 pb-4">
                            {frameControls.map((control) => (
                              <label key={control.key} className="flex flex-col gap-1.5 text-xs text-black/60">
                                <span className="flex justify-between">
                                  {control.label}
                                  <span className="font-medium text-black/70">{frameStyle[control.key]}px</span>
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
                          </div>
                        </details>
                      </div>

                      <div>
                        <h3 className={sectionTitleClass}>Teks bawah</h3>
                        <input
                          type="text"
                          aria-label="Teks bawah bingkai"
                          placeholder="Tulis teks di bawah strip"
                          value={frameStyle.caption}
                          maxLength={32}
                          onChange={(event) => updateFrameStyle({ caption: event.target.value })}
                          className="mt-3 h-11 w-full rounded-xl border border-black/15 px-3.5 text-sm text-black outline-none transition-colors placeholder:text-black/35 focus:border-accent"
                        />
                        <div className="mt-3 flex items-center justify-between">
                          <span className="text-sm text-black/70">Tampilkan tanggal</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={frameStyle.showDate}
                            aria-label="Tampilkan tanggal"
                            onClick={() => updateFrameStyle({ showDate: !frameStyle.showDate })}
                            className={`press relative h-6 w-11 rounded-full ${
                              frameStyle.showDate ? "bg-accent" : "bg-black/20"
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform duration-200 ${
                                frameStyle.showDate ? "translate-x-5" : ""
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {settingsTab === "effects" && (
                    <>
                      <div>
                        <h3 className={sectionTitleClass}>Efek foto</h3>
                        <div className="mt-3 flex flex-wrap gap-2">{presetButtons}</div>
                        <details className="group mt-4 rounded-2xl border border-black/10">
                          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium text-black/70 [&::-webkit-details-marker]:hidden">
                            Atur efek manual
                            <svg viewBox="0 0 24 24" className="size-4 transition-transform duration-200 group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="m6 9 6 6 6-6" />
                            </svg>
                          </summary>
                          <div className="flex flex-col gap-3 px-4 pb-4">{rangeControls()}</div>
                        </details>
                      </div>

                      <div>
                        <h3 className={sectionTitleClass}>Stiker</h3>
                        <div className="mt-3 grid grid-cols-6 gap-2">
                          <button
                            type="button"
                            aria-label="Tanpa stiker"
                            aria-pressed={stickerPackId === null}
                            title="Tanpa stiker"
                            onClick={() => setStickerPackId(null)}
                            className={`press flex aspect-square items-center justify-center rounded-xl border-2 bg-tile text-black/40 ${
                              stickerPackId === null ? "border-accent" : "border-transparent hover:border-black/20"
                            }`}
                          >
                            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                              <circle cx="12" cy="12" r="8" />
                              <path d="m6.5 6.5 11 11" />
                            </svg>
                          </button>
                          {stickerPacks.map((pack) => (
                            <button
                              key={pack.id}
                              type="button"
                              aria-label={`Stiker ${pack.id}`}
                              aria-pressed={stickerPackId === pack.id}
                              onClick={() => setStickerPackId(pack.id)}
                              className={`press flex aspect-square items-center justify-center rounded-xl border-2 bg-tile text-2xl ${
                                stickerPackId === pack.id ? "border-accent" : "border-transparent hover:border-black/20"
                              }`}
                            >
                              {pack.emojis[0]}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      <dialog
        ref={retakeDialogRef}
        aria-labelledby="retake-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.close();
          }
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-sm animate-dialog-in rounded-3xl border-0 bg-white p-0 text-black shadow-2xl"
      >
        <div className="flex flex-col gap-5 p-7">
          <div>
            <h2 id="retake-title" className="text-lg font-semibold">
              Ambil ulang semua foto?
            </h2>
            <p className="mt-2 text-sm text-black/60">
              Semua foto dan live photo yang sudah diambil akan dihapus. Pengaturan bingkai dan efek tetap dipakai.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => retakeDialogRef.current?.close()}
              className="press h-11 rounded-full border-2 border-black/15 text-sm font-semibold text-black/70 hover:border-black/30"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={retakeAll}
              className="press h-11 rounded-full bg-accent text-sm font-semibold text-white hover:opacity-90"
            >
              Ya, ambil ulang
            </button>
          </div>
        </div>
      </dialog>

      {toast && (
        <div
          key={toast.id}
          role="status"
          className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 animate-fade-up items-center gap-2 rounded-full bg-black/85 px-4 py-2.5 text-sm font-medium text-white shadow-lg"
        >
          <svg viewBox="0 0 24 24" className="size-4 text-green-400" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="m5 12 5 5L20 7" />
          </svg>
          {toast.message}
        </div>
      )}
    </div>
  );
}
