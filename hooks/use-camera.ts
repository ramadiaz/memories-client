"use client";

import { useEffect, useRef, useState } from "react";

export type CameraStatus = "loading" | "ready" | "denied" | "unavailable";

export function useCamera(enabled: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<CameraStatus>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let stream: MediaStream | null = null;
    let cancelled = false;

    Promise.resolve()
      .then(() =>
        navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        }),
      )
      .then(async (mediaStream) => {
        if (cancelled) {
          mediaStream.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = mediaStream;
        const video = videoRef.current;
        if (!video) {
          return;
        }
        video.srcObject = mediaStream;
        await video.play();
        if (!cancelled) {
          setStatus("ready");
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setStatus((error as DOMException).name === "NotAllowedError" ? "denied" : "unavailable");
        }
      });

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      setStatus("loading");
    };
  }, [enabled, attempt]);

  return { videoRef, status, retry: () => setAttempt((current) => current + 1) };
}
