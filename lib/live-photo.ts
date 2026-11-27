import { GIFEncoder, applyPalette, prequantize, quantize } from "gifenc";
import {
  BlobSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  MP4,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  getFirstEncodableVideoCodec,
  type WrappedCanvas,
} from "mediabunny";
import type { BufferedFrame, Clip } from "@/lib/types";
import { composeStrip, type StripOptions } from "@/lib/compose-strip";

export const clipSeconds = 3;
export const clipFps = 12;
export const clipMaxSide = 640;

type EncodeStep = { timestamp: number; duration: number };

export const toEven = (value: number) => value - (value % 2);

export async function encodeVideo(
  canvas: HTMLCanvasElement,
  steps: EncodeStep[],
  paint: (index: number) => void,
) {
  const format = new Mp4OutputFormat();
  const codec = await getFirstEncodableVideoCodec(format.getSupportedVideoCodecs(), {
    width: canvas.width,
    height: canvas.height,
  });
  if (!codec) {
    throw new Error("Browser ini belum mendukung perekaman video");
  }

  const target = new BufferTarget();
  const output = new Output({ format, target });
  const source = new CanvasSource(canvas, { codec, quality: QUALITY_HIGH });
  output.addVideoTrack(source);
  await output.start();

  for (let index = 0; index < steps.length; index++) {
    paint(index);
    await source.add(steps[index].timestamp, steps[index].duration);
  }

  source.close();
  await output.finalize();
  return new Blob([target.buffer!], { type: format.mimeType });
}

export async function encodeClip(frames: BufferedFrame[]): Promise<Clip> {
  const canvas = document.createElement("canvas");
  canvas.width = toEven(frames[0].bitmap.width);
  canvas.height = toEven(frames[0].bitmap.height);
  const context = canvas.getContext("2d")!;
  const origin = frames[0].time;

  const steps = frames.map((frame, index) => {
    const next = frames[index + 1];
    return {
      timestamp: (frame.time - origin) / 1000,
      duration: next ? (next.time - frame.time) / 1000 : 1 / clipFps,
    };
  });

  const blob = await encodeVideo(canvas, steps, (index) => {
    context.setTransform(-1, 0, 0, 1, canvas.width, 0);
    context.drawImage(frames[index].bitmap, 0, 0, canvas.width, canvas.height);
  });

  const lastStep = steps[steps.length - 1];
  return {
    blob,
    url: URL.createObjectURL(blob),
    duration: lastStep.timestamp + lastStep.duration,
    width: canvas.width,
    height: canvas.height,
  };
}

export async function decodeClip(blob: Blob) {
  const input = new Input({ formats: [MP4], source: new BlobSource(blob) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) {
      throw new Error("Klip live photo tidak punya track video");
    }
    const sink = new CanvasSink(track);
    const frames: WrappedCanvas[] = [];
    for await (const frame of sink.canvases()) {
      frames.push(frame);
    }
    return frames;
  } finally {
    input.dispose();
  }
}

const decodedCache = new Map<string, Promise<WrappedCanvas[]>>();

export function getDecodedFrames(id: string, blob: Blob) {
  let cached = decodedCache.get(id);
  if (!cached) {
    cached = decodeClip(blob);
    cached.catch(() => decodedCache.delete(id));
    decodedCache.set(id, cached);
  }
  return cached;
}

export function pruneDecodedFrames(keepIds: string[]) {
  const keep = new Set(keepIds);
  for (const id of decodedCache.keys()) {
    if (!keep.has(id)) {
      decodedCache.delete(id);
    }
  }
}

export function getLiveSources(decoded: (WrappedCanvas[] | null)[], time: number) {
  return decoded.map((frames) =>
    frames ? pickFrame(frames, time % getFramesDuration(frames)).canvas : undefined,
  );
}

export function getLongestDuration(decoded: (WrappedCanvas[] | null)[]) {
  return Math.max(0, ...decoded.map((frames) => (frames ? getFramesDuration(frames) : 0)));
}

export type GifPreset = {
  id: "small" | "medium" | "large";
  label: string;
  width: number;
  delayMs: number;
  roundRGB: number;
};

export const gifPresets: GifPreset[] = [
  { id: "small", label: "Kecil", width: 360, delayMs: 120, roundRGB: 12 },
  { id: "medium", label: "Sedang", width: 420, delayMs: 100, roundRGB: 0 },
  { id: "large", label: "Besar", width: 480, delayMs: 80, roundRGB: 0 },
];

export type LiveStripTarget = "mp4" | GifPreset;

function createStripPainter(
  options: StripOptions,
  decoded: (WrappedCanvas[] | null)[],
  maxWidth: number | null,
) {
  const stripCanvas = document.createElement("canvas");
  composeStrip(stripCanvas, { ...options, sources: getLiveSources(decoded, 0) });

  const scale = maxWidth ? Math.min(1, maxWidth / stripCanvas.width) : 1;
  const canvas = document.createElement("canvas");
  canvas.width = maxWidth ? Math.round(stripCanvas.width * scale) : toEven(stripCanvas.width);
  canvas.height = maxWidth ? Math.round(stripCanvas.height * scale) : toEven(stripCanvas.height);
  const context = canvas.getContext("2d", { willReadFrequently: maxWidth !== null })!;
  context.imageSmoothingQuality = "high";

  return {
    canvas,
    context,
    paint(time: number) {
      composeStrip(stripCanvas, { ...options, sources: getLiveSources(decoded, time) });
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(stripCanvas, 0, 0, canvas.width, canvas.height);
    },
  };
}

function getGifFrameCount(duration: number, preset: GifPreset) {
  return Math.max(1, Math.round((duration * 1000) / preset.delayMs));
}

function writeGifFrame(
  encoder: ReturnType<typeof GIFEncoder>,
  painter: ReturnType<typeof createStripPainter>,
  preset: GifPreset,
  time: number,
) {
  const { canvas, context } = painter;
  painter.paint(time);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  if (preset.roundRGB > 1) {
    prequantize(data, { roundRGB: preset.roundRGB, roundAlpha: 1 });
  }
  const palette = quantize(data, 256);
  encoder.writeFrame(applyPalette(data, palette), canvas.width, canvas.height, {
    palette,
    delay: preset.delayMs,
  });
}

export async function estimateGifSize(
  options: StripOptions,
  decoded: (WrappedCanvas[] | null)[],
  preset: GifPreset,
) {
  const sampleCount = 3;
  const duration = getLongestDuration(decoded);
  const painter = createStripPainter(options, decoded, preset.width);
  const encoder = GIFEncoder();
  for (let index = 0; index < sampleCount; index++) {
    writeGifFrame(encoder, painter, preset, (duration * (index + 0.5)) / sampleCount);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  encoder.finish();
  return Math.round((encoder.bytes().length / sampleCount) * getGifFrameCount(duration, preset));
}

export async function exportLiveStrip(
  options: StripOptions,
  decoded: (WrappedCanvas[] | null)[],
  target: LiveStripTarget,
) {
  const duration = getLongestDuration(decoded);

  if (target === "mp4") {
    const painter = createStripPainter(options, decoded, null);
    const frameCount = Math.max(1, Math.round(duration * clipFps));
    const steps = Array.from({ length: frameCount }, (_, index) => ({
      timestamp: index / clipFps,
      duration: 1 / clipFps,
    }));
    return encodeVideo(painter.canvas, steps, (index) => painter.paint(index / clipFps));
  }

  const painter = createStripPainter(options, decoded, target.width);
  const encoder = GIFEncoder();
  const frameCount = getGifFrameCount(duration, target);
  for (let index = 0; index < frameCount; index++) {
    writeGifFrame(encoder, painter, target, (index * target.delayMs) / 1000);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  encoder.finish();
  return new Blob([encoder.bytes()], { type: "image/gif" });
}

export function pickFrame(frames: WrappedCanvas[], time: number) {
  let picked = frames[0];
  for (const frame of frames) {
    if (frame.timestamp > time) {
      break;
    }
    picked = frame;
  }
  return picked;
}

export function getFramesDuration(frames: WrappedCanvas[]) {
  const last = frames[frames.length - 1];
  return last ? last.timestamp + last.duration : 0;
}
