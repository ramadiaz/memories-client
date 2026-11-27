export type Photo = {
  id: string;
  blob: Blob;
  url: string;
  bitmap: ImageBitmap;
};

export type BoothPhase = "capture" | "result";
