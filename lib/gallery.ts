import { apiFetch } from "@/lib/api";

export type AssetKind = "raw" | "strip" | "live_strip";

export type GalleryAsset = {
  kind: AssetKind;
  position: number;
  content_type: string;
  size_bytes: number;
  url: string;
  download_url: string;
};

export type GallerySession = {
  uuid: string;
  created_at: string;
  share_token: string | null;
  assets: GalleryAsset[];
};

export type GalleryList = {
  max_sessions: number;
  used: number;
  sessions: GallerySession[];
};

export type PublicSession = {
  created_at: string;
  assets: GalleryAsset[];
};

type UploadTarget = {
  kind: AssetKind;
  position: number;
  upload_url: string;
  content_type: string;
};

type CreatedSession = {
  uuid: string;
  uploads: UploadTarget[];
};

export type SaveInput = {
  raws: Blob[];
  strip: Blob;
  liveStrip: Blob | null;
};

const uploadConcurrency = 4;

async function uploadAsset(target: UploadTarget, blob: Blob) {
  const response = await fetch(target.upload_url, {
    method: "PUT",
    headers: { "Content-Type": target.content_type },
    body: blob,
  });
  if (!response.ok) {
    throw new Error("Gagal mengunggah file");
  }
}

export async function saveResult(input: SaveInput, onProgress: (done: number, total: number) => void) {
  const created = await apiFetch<CreatedSession>("/gallery/sessions", {
    method: "POST",
    body: JSON.stringify({
      raw_sizes: input.raws.map((blob) => blob.size),
      strip_size: input.strip.size,
      live_strip_size: input.liveStrip?.size,
    }),
  });

  try {
    const queue = [...created.uploads];
    let done = 0;
    onProgress(0, queue.length);
    const total = queue.length;

    const worker = async () => {
      for (let target = queue.shift(); target; target = queue.shift()) {
        const blob =
          target.kind === "raw" ? input.raws[target.position] : target.kind === "strip" ? input.strip : input.liveStrip;
        if (!blob) {
          throw new Error("Berkas tidak lengkap");
        }
        await uploadAsset(target, blob);
        done += 1;
        onProgress(done, total);
      }
    };
    await Promise.all(Array.from({ length: uploadConcurrency }, worker));

    return await apiFetch<GallerySession>(`/gallery/sessions/${created.uuid}/finalize`, { method: "POST" });
  } catch (error) {
    await apiFetch(`/gallery/sessions/${created.uuid}`, { method: "DELETE" }).catch(() => undefined);
    throw error;
  }
}
