"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AccountMenu } from "@/components/account-menu";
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
          <Link href="/" aria-label="Memories, ke beranda" className="press flex items-center rounded-lg pointer-coarse:min-h-11">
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
                  className={`press flex h-9 items-center gap-2 rounded-full pr-3 pl-1.5 text-sm whitespace-nowrap transition-colors pointer-coarse:h-11 ${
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
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
