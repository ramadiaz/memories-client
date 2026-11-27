import type { Metadata } from "next";
import { GalleryView } from "@/components/gallery-view";
import { SimpleHeader } from "@/components/simple-header";

export const metadata: Metadata = {
  title: "Galeri Saya | Memories",
  robots: { index: false, follow: false },
};

export default function GalleryPage() {
  return (
    <>
      <SimpleHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <GalleryView />
      </main>
    </>
  );
}
