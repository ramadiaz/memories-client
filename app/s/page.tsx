import type { Metadata } from "next";
import { Suspense } from "react";
import { SharedView } from "@/components/shared-view";
import { SimpleHeader } from "@/components/simple-header";

export const metadata: Metadata = {
  title: "Hasil Photo Booth | Memories",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function SharedPage() {
  return (
    <>
      <SimpleHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6">
        <Suspense fallback={<p className="py-20 text-center text-sm text-black/60">Memuat...</p>}>
          <SharedView />
        </Suspense>
      </main>
    </>
  );
}
