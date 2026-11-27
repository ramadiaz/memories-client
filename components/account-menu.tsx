"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth-provider";

export function AccountMenu() {
  const { user, isLoading, openLogin, logout } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handlePointer = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isOpen]);

  if (isLoading) {
    return <div aria-hidden="true" className="size-11 animate-pulse rounded-full bg-black/5 sm:size-10" />;
  }

  if (!user) {
    return (
      <button
        type="button"
        aria-label="Masuk"
        onClick={openLogin}
        className="press flex h-11 items-center gap-2 rounded-full border-2 border-accent px-3.5 text-sm font-semibold text-accent-ink hover:bg-accent/5 sm:h-10 sm:px-5"
      >
        <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 20c.8-3.6 3.5-5.5 7-5.5s6.2 1.9 7 5.5" />
        </svg>
        <span className="hidden sm:inline">Masuk</span>
      </button>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label="Menu akun"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((current) => !current)}
        className="press flex size-11 items-center justify-center overflow-hidden rounded-full border-2 border-accent bg-accent-soft text-sm font-semibold text-accent-ink sm:size-10"
      >
        {user.avatar_url ? (
          <Image src={user.avatar_url} alt="" width={40} height={40} unoptimized referrerPolicy="no-referrer" className="size-full object-cover" />
        ) : (
          user.name.charAt(0).toUpperCase()
        )}
      </button>
      {isOpen && (
        <div className="absolute top-full right-0 z-50 mt-2 w-60 animate-dialog-in overflow-hidden rounded-2xl border border-black/8 bg-white shadow-xl">
          <div className="border-b border-black/5 px-4 py-3">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-black/60">{user.email}</p>
          </div>
          <Link
            href="/galeri"
            onClick={() => setIsOpen(false)}
            className="flex h-11 items-center gap-3 px-4 text-sm hover:bg-black/5"
          >
            <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
            </svg>
            Galeri Saya
          </Link>
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              void logout();
            }}
            className="flex h-11 w-full items-center gap-3 px-4 text-left text-sm text-black/70 hover:bg-black/5"
          >
            <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9" />
            </svg>
            Keluar
          </button>
        </div>
      )}
    </div>
  );
}
