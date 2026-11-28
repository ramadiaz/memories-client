"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { SessionViewer } from "@/components/session-viewer";
import { ApiError, apiFetch } from "@/lib/api";
import type { PublicSession } from "@/lib/gallery";

export function SharedView() {
  const token = useSearchParams().get("t");
  const [session, setSession] = useState<PublicSession | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      return;
    }
    let cancelled = false;
    apiFetch<PublicSession>(`/shared/${encodeURIComponent(token)}`)
      .then((result) => {
        if (!cancelled) {
          setSession(result);
        }
      })
      .catch((caught) => {
        if (!cancelled) {
          setFailure(caught instanceof ApiError && caught.status === 404 ? "notfound" : "error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (!token || failure === "notfound") {
    return (
      <div className="flex animate-fade-up flex-col items-center gap-5 py-16 text-center">
        <div className="flex size-20 -rotate-6 items-center justify-center rounded-3xl bg-accent-soft text-accent-ink shadow-sm">
          <svg viewBox="0 0 24 24" className="size-9" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1M4 4l16 16" />
          </svg>
        </div>
        <h1 className="text-2xl font-semibold">Link tidak ditemukan</h1>
        <p className="max-w-sm text-sm text-black/60">Link ini salah, sudah dimatikan pemiliknya, atau hasilnya sudah dihapus.</p>
        <Link href="/" className="press flex h-12 items-center rounded-full bg-accent px-7 text-sm font-semibold text-white shadow-md shadow-accent/30 hover:opacity-90">
          Coba Memories
        </Link>
      </div>
    );
  }

  if (failure) {
    return (
      <p role="alert" className="py-20 text-center text-sm text-red-600">
        Gagal memuat hasil, coba muat ulang halaman.
      </p>
    );
  }

  if (!session) {
    return (
      <div aria-busy="true" aria-label="Memuat hasil" className="flex flex-col items-center gap-6">
        <div className="h-7 w-52 animate-pulse rounded-full bg-black/8" />
        <div className="h-11 w-full animate-pulse rounded-full bg-black/5" />
        <div className="h-96 w-64 animate-pulse rounded-3xl bg-black/8" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="animate-fade-up text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent-ink ring-1 ring-accent/25">
          <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor">
            <path d="M12 21s-7.5-4.6-9.5-9.2C1.2 8.5 3 5 6.4 5c2 0 3.6 1.1 4.6 2.7h2C14 6.1 15.600 5 17.600 5 21 5 22.800 8.500 21.500 11.800 19.500 16.400 12 21 12 21z" />
          </svg>
          Dibagikan lewat Memories
        </span>
        <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">Hasil Photo Booth</h1>
        <p className="mt-1 text-sm text-black/60">
          {new Date(session.created_at).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </p>
      </div>

      <div className="animate-fade-up" style={{ animationDelay: "90ms" }}>
        <SessionViewer assets={session.assets} allowDownload />
      </div>

      <div
        className="animate-fade-up flex flex-col items-center gap-3 rounded-3xl border border-black/8 bg-white p-6 text-center shadow-sm"
        style={{ animationDelay: "180ms" }}
      >
        <p className="text-base font-semibold">Mau bikin strip foto kayak gini?</p>
        <p className="text-sm text-black/60">Gratis, langsung di browser, lengkap dengan live photo.</p>
        <Link href="/" className="press flex h-12 items-center rounded-full bg-accent px-7 text-sm font-semibold text-white shadow-md shadow-accent/30 hover:opacity-90">
          Bikin Punyamu Sendiri
        </Link>
      </div>
    </div>
  );
}
