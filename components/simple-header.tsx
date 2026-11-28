import Image from "next/image";
import Link from "next/link";
import { AccountMenu } from "@/components/account-menu";

export function SimpleHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-black/5 bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" aria-label="Memories, ke beranda" className="press flex items-center rounded-lg pointer-coarse:min-h-11">
          <Image src="/brand/logo.svg" alt="Memories" width={122} height={36} priority unoptimized className="hidden h-9 w-auto sm:block" />
          <Image src="/brand/logo-mark.svg" alt="Memories" width={36} height={36} priority unoptimized className="size-9 sm:hidden" />
        </Link>
        <AccountMenu />
      </div>
    </header>
  );
}
