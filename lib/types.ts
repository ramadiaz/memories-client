export type Clip = {
  blob: Blob;
  url: string;
  duration: number;
  width: number;
  height: number;
};

export type Photo = {
  id: string;
  blob: Blob;
  url: string;
  bitmap: ImageBitmap;
  clip: Clip | null;
};

export type BufferedFrame = {
  bitmap: ImageBitmap;
  time: number;
};

export type BoothPhase = "capture" | "result";
