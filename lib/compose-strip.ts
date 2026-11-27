import type { FilterParams } from "@/lib/filters";
import type { FrameStyle } from "@/lib/frames";
import type { Layout } from "@/lib/layouts";
import type { Photo } from "@/lib/types";
import { getPatternCanvas } from "@/lib/patterns";
import { getSharedRenderer, type RenderSource } from "@/lib/webgl-filter";

const stickerCorners = [
  { x: 0.06, y: 0.08, angle: -0.35 },
  { x: 0.94, y: 0.12, angle: 0.3 },
  { x: 0.1, y: 0.92, angle: 0.25 },
  { x: 0.92, y: 0.9, angle: -0.25 },
];

export function getFrameGeometry(layout: Layout, frameStyle: FrameStyle) {
  const { padding, gap, footerHeight } = frameStyle;
  const slotWidth = layout.columns === 1 ? 560 : 520;
  const slotHeight = Math.round(slotWidth / layout.aspect);

  return {
    width: padding * 2 + layout.columns * slotWidth + (layout.columns - 1) * gap,
    height: padding * 2 + layout.rows * slotHeight + (layout.rows - 1) * gap + footerHeight,
    slotWidth,
    slotHeight,
    slots: Array.from({ length: layout.columns * layout.rows }, (_, index) => ({
      x: padding + (index % layout.columns) * (slotWidth + gap),
      y: padding + Math.floor(index / layout.columns) * (slotHeight + gap),
    })),
  };
}

export type StripOptions = {
  photos: Photo[];
  layout: Layout;
  params: FilterParams;
  frameStyle: FrameStyle;
  stickerEmojis: string[];
  capturedAt: number;
  sources?: (RenderSource | undefined)[];
};

export function composeStrip(target: HTMLCanvasElement, options: StripOptions) {
  const { photos, layout, params, frameStyle, stickerEmojis, capturedAt, sources } = options;
  const { footerHeight } = frameStyle;
  const geometry = getFrameGeometry(layout, frameStyle);
  const { slotWidth, slotHeight, slots } = geometry;

  if (target.width !== geometry.width) {
    target.width = geometry.width;
  }
  if (target.height !== geometry.height) {
    target.height = geometry.height;
  }

  const context = target.getContext("2d")!;
  context.clearRect(0, 0, target.width, target.height);
  context.fillStyle = frameStyle.color;
  context.beginPath();
  context.roundRect(0, 0, target.width, target.height, frameStyle.frameRadius);
  context.fill();

  if (frameStyle.patternId !== "none") {
    context.save();
    context.clip();
    context.drawImage(
      getPatternCanvas(
        frameStyle.patternId,
        target.width,
        target.height,
        frameStyle.patternColor,
        frameStyle.color,
        frameStyle.patternScale,
      ),
      0,
      0,
    );
    context.restore();
  }

  const renderer = getSharedRenderer();
  if (renderer.canvas.width !== slotWidth) {
    renderer.canvas.width = slotWidth;
  }
  if (renderer.canvas.height !== slotHeight) {
    renderer.canvas.height = slotHeight;
  }

  const usedPhotos = photos.slice(0, slots.length);

  usedPhotos.forEach((photo, index) => {
    const { x: slotLeft, y: slotTop } = slots[index];

    renderer.render(sources?.[index] ?? photo.bitmap, params);
    context.save();
    context.beginPath();
    context.roundRect(slotLeft, slotTop, slotWidth, slotHeight, frameStyle.photoRadius);
    context.clip();
    context.drawImage(renderer.canvas, slotLeft, slotTop);
    context.restore();

    if (frameStyle.photoBorderWidth > 0) {
      const inset = frameStyle.photoBorderWidth / 2;
      context.strokeStyle = frameStyle.photoBorderColor;
      context.lineWidth = frameStyle.photoBorderWidth;
      context.beginPath();
      context.roundRect(
        slotLeft + inset,
        slotTop + inset,
        slotWidth - frameStyle.photoBorderWidth,
        slotHeight - frameStyle.photoBorderWidth,
        Math.max(0, frameStyle.photoRadius - inset),
      );
      context.stroke();
    }
  });

  const hasCaption = frameStyle.caption.trim().length > 0;
  if (footerHeight > 0 && (hasCaption || frameStyle.showDate)) {
    const fontFamily = getComputedStyle(document.body).fontFamily;
    const red = parseInt(frameStyle.color.slice(1, 3), 16);
    const green = parseInt(frameStyle.color.slice(3, 5), 16);
    const blue = parseInt(frameStyle.color.slice(5, 7), 16);
    const isDarkFrame = (red * 299 + green * 587 + blue * 114) / 1000 < 140;
    const footerTop = target.height - footerHeight;
    const titleSize = Math.min(48, Math.round(footerHeight * 0.3));
    const dateSize = Math.round(titleSize * 0.6);
    const hasBoth = hasCaption && frameStyle.showDate;

    const dateLabel = new Date(capturedAt).toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });

    context.textAlign = "center";
    context.textBaseline = "middle";

    if (frameStyle.patternId !== "none") {
      context.font = `600 ${titleSize}px ${fontFamily}`;
      const captionWidth = hasCaption ? context.measureText(frameStyle.caption).width : 0;
      context.font = `400 ${dateSize}px ${fontFamily}`;
      const dateWidth = frameStyle.showDate ? context.measureText(dateLabel).width : 0;
      const plateWidth = Math.min(target.width - 24, Math.max(captionWidth, dateWidth) + titleSize * 2);
      const plateHeight = Math.min(
        footerHeight - 36,
        (hasBoth ? titleSize + dateSize : hasCaption ? titleSize : dateSize) + titleSize * 1.1,
      );
      context.fillStyle = frameStyle.color;
      context.strokeStyle = frameStyle.patternColor;
      context.lineWidth = 3;
      context.beginPath();
      context.roundRect(
        (target.width - plateWidth) / 2,
        footerTop + (footerHeight - plateHeight) / 2,
        plateWidth,
        plateHeight,
        plateHeight / 2,
      );
      context.fill();
      context.stroke();
    }

    context.fillStyle = isDarkFrame ? "#ffffff" : "#111111";

    if (hasCaption) {
      context.font = `600 ${titleSize}px ${fontFamily}`;
      context.fillText(
        frameStyle.caption,
        target.width / 2,
        footerTop + footerHeight * (hasBoth ? 0.38 : 0.5),
      );
    }
    if (frameStyle.showDate) {
      context.globalAlpha = 0.6;
      context.font = `400 ${dateSize}px ${fontFamily}`;
      context.fillText(
        dateLabel,
        target.width / 2,
        footerTop + footerHeight * (hasBoth ? 0.68 : 0.5),
      );
      context.globalAlpha = 1;
    }
  }

  if (stickerEmojis.length === 0) {
    return;
  }

  context.font = `96px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  usedPhotos.forEach((_, index) => {
    const { x: slotLeft, y: slotTop } = slots[index];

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
