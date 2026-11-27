"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { SessionViewer } from "@/components/session-viewer";
import { ApiError, apiFetch } from "@/lib/api";
import { maxSavedSessions } from "@/lib/config";
import type { GalleryList, GallerySession } from "@/lib/gallery";

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function GalleryView() {
  const { user, isLoading, openLogin } = useAuth();
  const [list, setList] = useState<GalleryList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeUuid, setActiveUuid] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<GallerySession | null>(null);
  const [busyUuid, setBusyUuid] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [manualLink, setManualLink] = useState<string | null>(null);
  const viewerRef = useRef<HTMLDialogElement>(null);
  const deleteRef = useRef<HTMLDialogElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      setList(await apiFetch<GalleryList>("/gallery/sessions"));
      setError(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Gagal memuat galeri");
    }
  }, []);

  useEffect(() => {
    if (!user) {
      return;
    }
    let cancelled = false;
    apiFetch<GalleryList>("/gallery/sessions")
      .then((result) => {
        if (!cancelled) {
          setList(result);
          setError(null);
        }
      })
      .catch((caught) => {
        if (!cancelled) {
          setError(caught instanceof ApiError ? caught.message : "Gagal memuat galeri");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  function showToast(message: string) {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast(message);
    toastTimerRef.current = setTimeout(() => setToast(null), 2200);
  }

  function shareUrl(token: string) {
    return `${window.location.origin}/s?t=${token}`;
  }

  async function copyShare(session: GallerySession, rotate = false) {
    setBusyUuid(session.uuid);
    try {
      const result = await apiFetch<{ share_token: string }>(
        `/gallery/sessions/${session.uuid}/share${rotate ? "/rotate" : ""}`,
        { method: rotate ? "POST" : "PUT" },
      );
      await load();
      const copied = await navigator.clipboard.writeText(shareUrl(result.share_token)).then(
        () => true,
        () => false,
      );
      if (copied) {
        showToast(rotate ? "Link baru disalin, link lama sudah mati" : "Link disalin");
      } else {
        setManualLink(shareUrl(result.share_token));
      }
    } catch (caught) {
      showToast(caught instanceof ApiError ? caught.message : "Gagal membuat link");
    } finally {
      setBusyUuid(null);
    }
  }

  async function stopShare(session: GallerySession) {
    setBusyUuid(session.uuid);
    try {
      await apiFetch(`/gallery/sessions/${session.uuid}/share`, { method: "DELETE" });
      showToast("Link share dimatikan");
      await load();
    } catch (caught) {
      showToast(caught instanceof ApiError ? caught.message : "Gagal mematikan link");
    } finally {
      setBusyUuid(null);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) {
      return;
    }
    const target = pendingDelete;
    setBusyUuid(target.uuid);
    try {
      await apiFetch(`/gallery/sessions/${target.uuid}`, { method: "DELETE" });
      deleteRef.current?.close();
      setPendingDelete(null);
      showToast("Sesi dihapus permanen");
      await load();
    } catch (caught) {
      showToast(caught instanceof ApiError ? caught.message : "Gagal menghapus sesi");
    } finally {
      setBusyUuid(null);
    }
  }

  if (isLoading) {
    return <p className="py-20 text-center text-sm text-black/60">Memuat...</p>;
  }

  if (!user) {
    return (
      <div className="mx-auto flex max-w-sm flex-col items-center gap-4 py-20 text-center">
        <h1 className="text-2xl font-semibold">Galeri Saya</h1>
        <p className="text-sm text-black/60">Masuk dulu buat lihat hasil foto yang sudah kamu simpan.</p>
        <button
          type="button"
          onClick={openLogin}
          className="press h-12 rounded-full bg-accent px-8 text-sm font-semibold text-white hover:opacity-90"
        >
          Masuk dengan Google
        </button>
      </div>
    );
  }

  const activeSession = list?.sessions.find((session) => session.uuid === activeUuid) ?? null;
  const isFull = list ? list.used >= list.max_sessions : false;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Galeri Saya</h1>
          <p className="mt-1 text-sm text-black/60">
            {list ? `${list.used} dari ${list.max_sessions} sesi terpakai` : `Maksimal ${maxSavedSessions} sesi tersimpan`}
          </p>
        </div>
        <Link href="/" className="press flex h-11 items-center rounded-full bg-accent px-6 text-sm font-semibold text-white hover:opacity-90">
          Foto Baru
        </Link>
      </div>

      {isFull && (
        <p role="status" className="rounded-2xl bg-accent-soft px-4 py-3 text-sm text-accent-ink">
          Galeri penuh. Hapus salah satu sesi dulu kalau mau simpan hasil baru.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      {list && list.sessions.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-black/15 py-16 text-center">
          <p className="text-base font-medium">Belum ada hasil tersimpan</p>
          <p className="text-sm text-black/60">Ambil foto, lalu tekan Simpan ke Galeri di halaman hasil.</p>
        </div>
      )}

      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {list?.sessions.map((session) => {
          const strip = session.assets.find((asset) => asset.kind === "strip");
          const rawCount = session.assets.filter((asset) => asset.kind === "raw").length;
          const hasLive = session.assets.some((asset) => asset.kind === "live_strip");
          const isBusy = busyUuid === session.uuid;
          return (
            <li key={session.uuid} className="flex animate-fade-up flex-col overflow-hidden rounded-2xl border border-black/8 bg-white shadow-sm">
              <button
                type="button"
                onClick={() => {
                  setActiveUuid(session.uuid);
                  viewerRef.current?.showModal();
                }}
                className="press flex aspect-3/4 items-center justify-center bg-tile p-3"
                aria-label={`Buka sesi ${formatDate(session.created_at)}`}
              >
                {strip && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={strip.url} alt="" loading="lazy" className="max-h-full w-auto max-w-full rounded shadow-md" referrerPolicy="no-referrer" />
                )}
              </button>
              <div className="flex flex-col gap-2 p-3">
                <p className="text-xs text-black/60">{formatDate(session.created_at)}</p>
                <p className="text-xs text-black/60">
                  {rawCount} foto{hasLive ? " + live" : ""}
                </p>
                {session.share_token ? (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => copyShare(session)}
                      className="press h-9 flex-1 rounded-full bg-accent text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
                    >
                      Salin Link
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => stopShare(session)}
                      className="press h-9 rounded-full border border-black/15 px-3 text-xs font-medium text-black/70 hover:bg-black/5 disabled:opacity-60"
                    >
                      Matikan
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => copyShare(session)}
                    className="press h-9 rounded-full border-2 border-accent text-xs font-semibold text-accent-ink hover:bg-accent/5 disabled:opacity-60"
                  >
                    Bagikan
                  </button>
                )}
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setPendingDelete(session);
                    deleteRef.current?.showModal();
                  }}
                  className="press h-9 rounded-full text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
                >
                  Hapus
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <dialog
        ref={viewerRef}
        aria-label="Detail sesi"
        onClose={() => setActiveUuid(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.close();
          }
        }}
        className="m-auto max-h-[92svh] w-[calc(100%-2rem)] max-w-2xl animate-dialog-in overflow-y-auto rounded-3xl border-0 bg-white p-5 text-black shadow-2xl"
      >
        {activeSession && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium">{formatDate(activeSession.created_at)}</p>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => viewerRef.current?.close()}
                className="press flex size-9 items-center justify-center rounded-full text-black/50 hover:bg-black/5"
              >
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <SessionViewer assets={activeSession.assets} allowDownload />
            {activeSession.share_token && (
              <button
                type="button"
                disabled={busyUuid === activeSession.uuid}
                onClick={() => copyShare(activeSession, true)}
                className="press self-center text-xs text-black/60 underline hover:text-black/80"
              >
                Buat link baru (link lama langsung mati)
              </button>
            )}
          </div>
        )}
      </dialog>

      <dialog
        ref={deleteRef}
        aria-labelledby="delete-title"
        onClose={() => setPendingDelete(null)}
        className="m-auto w-[calc(100%-2rem)] max-w-sm animate-dialog-in rounded-3xl border-0 bg-white p-0 text-black shadow-2xl"
      >
        <div className="flex flex-col gap-4 p-6">
          <h2 id="delete-title" className="text-lg font-semibold">
            Hapus sesi ini?
          </h2>
          <p className="text-sm text-black/60">
            Semua foto asli, strip, dan live strip di sesi ini dihapus permanen dan link share-nya langsung mati. Tidak bisa dibatalkan.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => deleteRef.current?.close()}
              className="press h-11 rounded-full border border-black/15 text-sm font-medium hover:bg-black/5"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={busyUuid !== null}
              onClick={confirmDelete}
              className="press h-11 rounded-full bg-red-600 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              {busyUuid ? "Menghapus..." : "Ya, hapus"}
            </button>
          </div>
        </div>
      </dialog>

      {manualLink && (
        <div role="status" className="flex flex-col gap-2 rounded-2xl border border-accent/30 bg-accent-soft p-4">
          <p className="text-sm text-accent-ink">Browser menolak menyalin otomatis. Salin link ini manual:</p>
          <div className="flex gap-2">
            <input
              readOnly
              value={manualLink}
              aria-label="Link share"
              onFocus={(event) => event.currentTarget.select()}
              className="h-10 min-w-0 flex-1 rounded-full border border-black/15 bg-white px-4 text-xs"
            />
            <button
              type="button"
              onClick={() => setManualLink(null)}
              className="press h-10 rounded-full border border-black/15 px-4 text-xs font-medium hover:bg-white"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 animate-fade-up rounded-full bg-black/85 px-4 py-2.5 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
