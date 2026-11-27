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
      <div className="flex flex-col items-center gap-4 py-20 text-center">
        <h1 className="text-xl font-semibold">Link tidak ditemukan</h1>
        <p className="max-w-sm text-sm text-black/60">Link ini salah, sudah dimatikan pemiliknya, atau hasilnya sudah dihapus.</p>
        <Link href="/" className="press flex h-11 items-center rounded-full bg-accent px-6 text-sm font-semibold text-white hover:opacity-90">
          Coba Memories
        </Link>
      </div>
    );
  }

  if (failure) {
    return <p role="alert" className="py-20 text-center text-sm text-red-600">Gagal memuat hasil, coba muat ulang halaman.</p>;
  }

  if (!session) {
    return <p className="py-20 text-center text-sm text-black/60">Memuat...</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="text-center">
        <h1 className="text-xl font-semibold">Hasil Photo Booth</h1>
        <p className="mt-1 text-xs text-black/60">
          {new Date(session.created_at).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
        </p>
      </div>
      <SessionViewer assets={session.assets} allowDownload />
      <Link href="/" className="press mx-auto flex h-11 items-center rounded-full border-2 border-accent px-6 text-sm font-semibold text-accent-ink hover:bg-accent/5">
        Bikin punyamu sendiri
      </Link>
    </div>
  );
}
