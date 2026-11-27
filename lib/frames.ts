import type { FramePatternId } from "@/lib/patterns";

export const frameColors = [
  "#ffffff",
  "#000000",
  "#ffd4dd",
  "#f7becd",
  "#cce2ff",
  "#b7a2ff",
  "#fff1a8",
  "#ffdbc2",
  "#00692a",
  "#9c9d97",
  "#140803",
  "#0b124a",
];

export type FrameStyle = {
  color: string;
  patternId: FramePatternId;
  patternColor: string;
  patternScale: number;
  padding: number;
  gap: number;
  frameRadius: number;
  photoRadius: number;
  footerHeight: number;
  photoBorderWidth: number;
  photoBorderColor: string;
  caption: string;
  showDate: boolean;
};

export type NumericFrameKey =
  | "padding"
  | "gap"
  | "frameRadius"
  | "photoRadius"
  | "footerHeight"
  | "photoBorderWidth";

export const defaultFrameStyle: FrameStyle = {
  color: "#ffffff",
  patternId: "none",
  patternColor: "#ff528f",
  patternScale: 100,
  padding: 48,
  gap: 24,
  frameRadius: 0,
  photoRadius: 0,
  footerHeight: 150,
  photoBorderWidth: 0,
  photoBorderColor: "#ffffff",
  caption: "Memories",
  showDate: true,
};

export const patternScaleControl = { min: 50, max: 220, step: 5 };

export const frameControls: {
  key: NumericFrameKey;
  label: string;
  min: number;
  max: number;
  step: number;
}[] = [
  { key: "padding", label: "Padding luar", min: 0, max: 140, step: 2 },
  { key: "gap", label: "Jarak antar foto", min: 0, max: 100, step: 2 },
  { key: "frameRadius", label: "Sudut frame", min: 0, max: 160, step: 2 },
  { key: "photoRadius", label: "Sudut foto", min: 0, max: 160, step: 2 },
  { key: "photoBorderWidth", label: "Garis tepi foto", min: 0, max: 24, step: 1 },
  { key: "footerHeight", label: "Tinggi area teks", min: 0, max: 320, step: 5 },
];

export const framePresets: { id: string; label: string; style: Partial<FrameStyle> }[] = [
  { id: "classic", label: "Klasik", style: {} },
  {
    id: "polaroid",
    label: "Polaroid",
    style: { padding: 56, gap: 40, footerHeight: 240, frameRadius: 6, photoRadius: 0 },
  },
  {
    id: "rounded",
    label: "Membulat",
    style: { padding: 40, gap: 28, frameRadius: 72, photoRadius: 44, footerHeight: 140 },
  },
  {
    id: "seamless",
    label: "Tanpa Jarak",
    style: { padding: 0, gap: 0, frameRadius: 0, photoRadius: 0, footerHeight: 130 },
  },
  {
    id: "wide",
    label: "Lebar",
    style: { padding: 100, gap: 52, frameRadius: 0, photoRadius: 0, footerHeight: 180 },
  },
  {
    id: "outlined",
    label: "Bergaris",
    style: { padding: 64, gap: 32, photoRadius: 12, photoBorderWidth: 6, photoBorderColor: "#000000" },
  },
];
