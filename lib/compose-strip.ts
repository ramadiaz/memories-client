import type { FilterParams } from "@/lib/filters";
import type { Layout } from "@/lib/layouts";
import type { Photo } from "@/lib/types";
import { getSharedRenderer } from "@/lib/webgl-filter";

const padding = 48;
const gap = 24;
const footerHeight = 150;
const stickerCorners = [
  { x: 0.06, y: 0.08, angle: -0.35 },
  { x: 0.94, y: 0.12, angle: 0.3 },
  { x: 0.1, y: 0.92, angle: 0.25 },
  { x: 0.92, y: 0.9, angle: -0.25 },
];

export function composeStrip(
  target: HTMLCanvasElement,
  options: {
    photos: Photo[];
    layout: Layout;
    params: FilterParams;
    frameColor: string;
    stickerEmojis: string[];
    capturedAt: number;
  },
) {
  const { photos, layout, params, frameColor, stickerEmojis, capturedAt } = options;
  const slotWidth = layout.columns === 1 ? 560 : 520;
  const slotHeight = Math.round(slotWidth / layout.aspect);

  target.width = padding * 2 + layout.columns * slotWidth + (layout.columns - 1) * gap;
  target.height = padding * 2 + layout.rows * slotHeight + (layout.rows - 1) * gap + footerHeight;

  const context = target.getContext("2d")!;
  context.fillStyle = frameColor;
  context.fillRect(0, 0, target.width, target.height);

  const renderer = getSharedRenderer();
  renderer.canvas.width = slotWidth;
  renderer.canvas.height = slotHeight;

  const slotCount = layout.columns * layout.rows;
  const usedPhotos = photos.slice(0, slotCount);

  usedPhotos.forEach((photo, index) => {
    const column = index % layout.columns;
    const row = Math.floor(index / layout.columns);
    renderer.render(photo.bitmap, params);
    context.drawImage(
      renderer.canvas,
      padding + column * (slotWidth + gap),
      padding + row * (slotHeight + gap),
    );
  });

  const fontFamily = getComputedStyle(document.body).fontFamily;
  const red = parseInt(frameColor.slice(1, 3), 16);
  const green = parseInt(frameColor.slice(3, 5), 16);
  const blue = parseInt(frameColor.slice(5, 7), 16);
  const isDarkFrame = (red * 299 + green * 587 + blue * 114) / 1000 < 140;
  const footerTop = target.height - footerHeight;

  context.fillStyle = isDarkFrame ? "#ffffff" : "#111111";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = `600 44px ${fontFamily}`;
  context.fillText("Memories", target.width / 2, footerTop + 52);
  context.globalAlpha = 0.6;
  context.font = `400 26px ${fontFamily}`;
  context.fillText(
    new Date(capturedAt).toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    }),
    target.width / 2,
    footerTop + 100,
  );
  context.globalAlpha = 1;

  if (stickerEmojis.length === 0) {
    return;
  }

  context.font = `96px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  usedPhotos.forEach((_, index) => {
    const column = index % layout.columns;
    const row = Math.floor(index / layout.columns);
    const slotLeft = padding + column * (slotWidth + gap);
    const slotTop = padding + row * (slotHeight + gap);

    [0, 1].forEach((offset) => {
      const corner = stickerCorners[(index * 2 + offset) % stickerCorners.length];
      context.save();
      context.translate(slotLeft + slotWidth * corner.x, slotTop + slotHeight * corner.y);
      context.rotate(corner.angle);
      context.fillText(stickerEmojis[(index + offset) % stickerEmojis.length], 0, 0);
      context.restore();
    });
  });
}
