"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { BoothPhase } from "@/lib/types";

const steps: { phase: BoothPhase; label: string }[] = [
  { phase: "capture", label: "Ambil Foto" },
  { phase: "result", label: "Atur & Unduh" },
];

type NavbarProps = {
  phase: BoothPhase;
  canOpenResult: boolean;
  isBusy: boolean;
  onSelectStep: (phase: BoothPhase) => void;
};

export function Navbar({ phase, canOpenResult, isBusy, onSelectStep }: NavbarProps) {
  const [isScrolled, setIsScrolled] = useState(false);
  const loginDialogRef = useRef<HTMLDialogElement>(null);
  const activeIndex = steps.findIndex((step) => step.phase === phase);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 4);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 border-b bg-white/80 backdrop-blur-md transition-shadow duration-300 ${
        isScrolled ? "border-black/10 shadow-sm" : "border-black/5"
      }`}
    >
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
        <div className="flex flex-1 justify-start">
          <Link href="/" aria-label="Memories, ke beranda" className="press flex items-center rounded-lg">
            <Image
              src="/brand/logo.svg"
              alt="Memories"
              width={122}
              height={36}
              priority
              unoptimized
              className="hidden h-9 w-auto sm:block"
            />
            <Image
              src="/brand/logo-mark.svg"
              alt="Memories"
              width={36}
              height={36}
              priority
              unoptimized
              className="size-9 sm:hidden"
            />
          </Link>
        </div>

        <nav aria-label="Langkah photo booth" className="flex items-center gap-1.5 sm:gap-2">
          {steps.map((step, index) => {
            const isActive = index === activeIndex;
            const isDone = index < activeIndex;
            const isDisabled = isBusy || (step.phase === "result" && !canOpenResult);
            return (
              <div key={step.phase} className="flex items-center gap-1.5 sm:gap-2">
                {index > 0 && (
                  <span
                    className={`h-0.5 w-4 rounded-full transition-colors duration-300 sm:w-8 ${
                      index <= activeIndex ? "bg-accent" : "bg-black/10"
                    }`}
                  />
                )}
                <button
                  type="button"
                  aria-current={isActive ? "step" : undefined}
                  disabled={isDisabled || isActive}
                  onClick={() => onSelectStep(step.phase)}
                  title={
                    step.phase === "result" && !canOpenResult && !isActive
                      ? "Ambil foto dulu sampai slot terisi"
                      : undefined
                  }
                  className={`press flex h-9 items-center gap-2 rounded-full pr-3 pl-1.5 text-sm whitespace-nowrap transition-colors ${
                    isActive
                      ? "bg-accent/10 font-semibold text-accent-ink"
                      : "text-black/60 enabled:hover:bg-black/5 enabled:hover:text-black/80 disabled:opacity-50"
                  }`}
                >
                  <span
                    className={`flex size-6 items-center justify-center rounded-full text-xs font-semibold transition-colors duration-300 ${
                      isActive
                        ? "bg-accent text-white"
                        : isDone
                          ? "bg-accent text-white"
                          : "border border-black/20 text-black/50"
                    }`}
                  >
                    {isDone ? (
                      <svg viewBox="0 0 24 24" className="size-3.5 animate-pop-in" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m5 12 5 5L20 7" />
                      </svg>
                    ) : (
                      index + 1
                    )}
                  </span>
                  <span className={isActive ? "" : "hidden sm:inline"}>{step.label}</span>
                </button>
              </div>
            );
          })}
        </nav>

        <div className="flex flex-1 justify-end">
          <button
            type="button"
            aria-label="Masuk"
            onClick={() => loginDialogRef.current?.showModal()}
            className="press flex h-11 items-center gap-2 rounded-full border-2 border-accent px-3.5 text-sm font-semibold text-accent-ink hover:bg-accent/5 sm:h-10 sm:px-5"
          >
            <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="8" r="3.5" />
              <path d="M5 20c.8-3.6 3.5-5.5 7-5.5s6.2 1.9 7 5.5" />
            </svg>
            <span className="hidden sm:inline">Masuk</span>
          </button>
        </div>
      </div>

      <dialog
        ref={loginDialogRef}
        aria-labelledby="login-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.close();
          }
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-sm animate-dialog-in rounded-3xl border-0 bg-white p-0 text-black shadow-2xl"
      >
        <div className="relative flex flex-col items-center gap-4 px-7 pt-9 pb-7 text-center">
          <button
            type="button"
            aria-label="Tutup"
            onClick={() => loginDialogRef.current?.close()}
            className="press absolute top-4 right-4 flex size-9 items-center justify-center rounded-full text-black/50 hover:bg-black/5 hover:text-black/80"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
          <Image src="/brand/logo-mark.svg" alt="" width={56} height={56} unoptimized className="size-14" />
          <div>
            <h2 id="login-title" className="text-xl font-semibold">
              Masuk ke Memories
            </h2>
            <p className="mt-2 text-sm text-black/60">
              Simpan strip dan live photo kamu permanen di akun, lalu buka lagi kapan saja.
            </p>
          </div>
          <button
            type="button"
            disabled
            className="flex min-h-12 w-full cursor-not-allowed flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full border border-black/15 bg-white px-4 py-2 text-sm font-semibold text-black/70 opacity-70"
          >
            <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
              <path fill="#4285F4" d="M23.5 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.57-5.17 3.57-8.82z" />
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
              <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
            </svg>
            Lanjut dengan Google
            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-ink">Segera hadir</span>
          </button>
          <p className="text-xs text-black/50">
            Sementara ini, hasil foto kamu tetap aman di halaman ini selama belum ditutup.
          </p>
        </div>
      </dialog>
    </header>
  );
}
