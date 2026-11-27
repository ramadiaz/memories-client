export type FilterParams = {
  brightness: number;
  contrast: number;
  saturation: number;
  grayscale: number;
  sepia: number;
  fade: number;
  vignette: number;
  grain: number;
  glow: number;
  tintR: number;
  tintG: number;
  tintB: number;
};

export const neutralParams: FilterParams = {
  brightness: 1,
  contrast: 1,
  saturation: 1,
  grayscale: 0,
  sepia: 0,
  fade: 0,
  vignette: 0,
  grain: 0,
  glow: 0,
  tintR: 1,
  tintG: 1,
  tintB: 1,
};

export const filterPresets: { id: string; label: string; params: FilterParams }[] = [
  { id: "original", label: "Asli", params: neutralParams },
  {
    id: "grainy",
    label: "Grainy",
    params: { ...neutralParams, grain: 0.22, contrast: 1.08, saturation: 0.9, vignette: 0.25 },
  },
  {
    id: "mono",
    label: "Hitam Putih",
    params: { ...neutralParams, grayscale: 1, contrast: 1.15, grain: 0.08, vignette: 0.2 },
  },
  {
    id: "vintage",
    label: "Vintage",
    params: {
      ...neutralParams,
      sepia: 0.45,
      saturation: 0.85,
      contrast: 0.95,
      fade: 0.12,
      vignette: 0.35,
      grain: 0.1,
      tintR: 1.04,
      tintB: 0.9,
    },
  },
  {
    id: "glow",
    label: "Bersinar",
    params: { ...neutralParams, glow: 0.9, brightness: 1.05, saturation: 1.1, contrast: 0.95 },
  },
  {
    id: "cool-film",
    label: "Film Dingin",
    params: {
      ...neutralParams,
      contrast: 1.1,
      fade: 0.08,
      grain: 0.12,
      tintR: 0.92,
      tintB: 1.08,
    },
  },
  {
    id: "dreamy",
    label: "Dreamy",
    params: {
      ...neutralParams,
      glow: 1.3,
      brightness: 1.08,
      saturation: 1.15,
      fade: 0.1,
      tintR: 1.04,
      tintG: 0.98,
      tintB: 1.04,
    },
  },
];

export const filterControls: {
  key: keyof FilterParams;
  label: string;
  min: number;
  max: number;
  step: number;
}[] = [
  { key: "brightness", label: "Kecerahan", min: 0.5, max: 1.5, step: 0.01 },
  { key: "contrast", label: "Kontras", min: 0.5, max: 1.5, step: 0.01 },
  { key: "saturation", label: "Saturasi", min: 0, max: 2, step: 0.01 },
  { key: "grayscale", label: "Hitam Putih", min: 0, max: 1, step: 0.01 },
  { key: "sepia", label: "Sepia", min: 0, max: 1, step: 0.01 },
  { key: "fade", label: "Fade", min: 0, max: 0.4, step: 0.01 },
  { key: "vignette", label: "Vignette", min: 0, max: 1, step: 0.01 },
  { key: "grain", label: "Grain", min: 0, max: 0.5, step: 0.01 },
  { key: "glow", label: "Glow", min: 0, max: 2, step: 0.01 },
  { key: "tintR", label: "Tint Merah", min: 0.7, max: 1.3, step: 0.01 },
  { key: "tintG", label: "Tint Hijau", min: 0.7, max: 1.3, step: 0.01 },
  { key: "tintB", label: "Tint Biru", min: 0.7, max: 1.3, step: 0.01 },
];
