import { neutralParams } from "@/lib/filters";
import type { Photo } from "@/lib/types";
import { getSharedRenderer, type RenderSource } from "@/lib/webgl-filter";

const maxLongSide = 1920;

export async function captureRawPhoto(source: RenderSource, mirror: boolean): Promise<Photo> {
  const renderer = getSharedRenderer();
  const sourceWidth = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const sourceHeight = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  const scale = Math.min(1, maxLongSide / Math.max(sourceWidth, sourceHeight));

  renderer.canvas.width = Math.round(sourceWidth * scale);
  renderer.canvas.height = Math.round(sourceHeight * scale);
  renderer.render(source, neutralParams, { mirror });

  const blob = await new Promise<Blob>((resolve, reject) => {
    renderer.canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error("Gagal mengambil foto"))),
      "image/jpeg",
      0.92,
    );
  });
  const bitmap = await createImageBitmap(blob);

  return { id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob), bitmap, clip: null };
}
