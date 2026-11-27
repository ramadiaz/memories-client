"use client";

import Image from "next/image";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { googleClientId } from "@/lib/config";

export type AuthUser = {
  uuid: string;
  email: string;
  name: string;
  avatar_url: string;
};

type AuthContextValue = {
  user: AuthUser | null;
  isLoading: boolean;
  openLogin: () => void;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const googleScriptSrc = "https://accounts.google.com/gsi/client";

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth harus dipakai di dalam AuthProvider");
  }
  return context;
}

function loadGoogleScript() {
  return new Promise<void>((resolve, reject) => {
    if (window.google) {
      resolve();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${googleScriptSrc}"]`);
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => reject(new Error("Gagal memuat Google")), { once: true });
    if (!existing) {
      script.src = googleScriptSrc;
      script.async = true;
      document.head.appendChild(script);
    }
  });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [buttonAttempt, setButtonAttempt] = useState(0);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buttonHostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<AuthUser>("/auth/me")
      .then((profile) => {
        if (!cancelled) {
          setUser(profile);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const host = buttonHostRef.current;
    if (!isDialogOpen || !host) {
      return;
    }
    let cancelled = false;
    host.replaceChildren();

    const handleCredential = async ({ credential }: GoogleCredentialResponse, nonce: string) => {
      setIsSigningIn(true);
      try {
        const profile = await apiFetch<AuthUser>("/auth/google", {
          method: "POST",
          body: JSON.stringify({ credential, nonce }),
        });
        setUser(profile);
        dialogRef.current?.close();
      } catch (error) {
        setLoginError(error instanceof ApiError ? error.message : "Login gagal, coba lagi");
        setButtonAttempt((current) => current + 1);
      } finally {
        setIsSigningIn(false);
      }
    };

    Promise.all([apiFetch<{ nonce: string }>("/auth/nonce"), loadGoogleScript()])
      .then(([{ nonce }]) => {
        if (cancelled) {
          return;
        }
        window.google?.accounts.id.initialize({
          client_id: googleClientId,
          nonce,
          use_fedcm_for_button: true,
          callback: (response) => void handleCredential(response, nonce),
        });
        window.google?.accounts.id.renderButton(host, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: "continue_with",
          shape: "pill",
          width: 280,
          locale: "id",
        });
      })
      .catch((error) => {
        if (!cancelled) {
          setLoginError(error instanceof Error ? error.message : "Login belum bisa dipakai");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isDialogOpen, buttonAttempt]);

  const openLogin = useCallback(() => {
    setLoginError(null);
    dialogRef.current?.showModal();
    setIsDialogOpen(true);
  }, []);

  const logout = useCallback(async () => {
    await apiFetch("/auth/logout", { method: "POST" }).catch(() => undefined);
    window.google?.accounts.id.disableAutoSelect();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, isLoading, openLogin, logout }}>
      {children}
      <dialog
        ref={dialogRef}
        aria-labelledby="login-title"
        onClose={() => setIsDialogOpen(false)}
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
            onClick={() => dialogRef.current?.close()}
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
              Simpan strip, foto asli, dan live photo kamu di galeri akun, lalu bagikan lewat link kapan saja.
            </p>
          </div>
          <div className="flex min-h-11 w-full items-center justify-center">
            {isSigningIn && <p className="text-sm text-black/60">Memverifikasi akun...</p>}
            <div ref={buttonHostRef} className={isSigningIn ? "hidden" : ""} />
          </div>
          {loginError && (
            <p role="alert" className="text-xs text-red-600">
              {loginError}
            </p>
          )}
          <p className="text-xs text-black/50">
            Belum punya akun? Otomatis dibuatkan saat pertama kali masuk dengan Google.
          </p>
        </div>
      </dialog>
    </AuthContext.Provider>
  );
}
