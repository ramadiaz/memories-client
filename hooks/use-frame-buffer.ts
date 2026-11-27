"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import { clipFps, clipMaxSide, clipSeconds } from "@/lib/live-photo";
import type { BufferedFrame } from "@/lib/types";

export function useFrameBuffer(videoRef: RefObject<HTMLVideoElement | null>, active: boolean) {
  const framesRef = useRef<BufferedFrame[]>([]);

  useEffect(() => {
    const video = videoRef.current;
    if (!active || !video) {
      return;
    }

    let stopped = false;
    let pending = false;

    const timer = setInterval(async () => {
      if (pending || video.readyState < 2 || !video.videoWidth) {
        return;
      }
      pending = true;
      try {
        const scale = Math.min(1, clipMaxSide / Math.max(video.videoWidth, video.videoHeight));
        const bitmap = await createImageBitmap(video, {
          resizeWidth: Math.round(video.videoWidth * scale),
          resizeHeight: Math.round(video.videoHeight * scale),
          resizeQuality: "low",
        });

        if (stopped) {
          bitmap.close();
          return;
        }

        const now = performance.now();
        const frames = framesRef.current;
        frames.push({ bitmap, time: now });
        while (frames.length > 0 && frames[0].time < now - clipSeconds * 1000) {
          frames.shift()!.bitmap.close();
        }
      } finally {
        pending = false;
      }
    }, 1000 / clipFps);

    return () => {
      stopped = true;
      clearInterval(timer);
      framesRef.current.forEach((frame) => frame.bitmap.close());
      framesRef.current = [];
    };
  }, [active, videoRef]);

  const snapshot = useCallback(async () => {
    return Promise.all(
      framesRef.current.map(async (frame) => ({
        bitmap: await createImageBitmap(frame.bitmap),
        time: frame.time,
      })),
    );
  }, []);

  return { snapshot };
}
