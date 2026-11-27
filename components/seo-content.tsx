import { siteDescription, siteName, siteUrl } from "@/lib/site";

const features = [
  {
    title: "Live Photo di setiap jepretan",
    body: "Setiap foto merekam beberapa detik sebelum shutter, jadi kamu dapat klip singkat seperti Live Photo. Unduh per foto atau sebagai strip live dalam format MP4 atau GIF.",
  },
  {
    title: "Strip foto dengan layout bebas",
    body: "Pilih strip 3, strip 4, kisi 2x2, atau kisi 2x3. Ambil foto lebih banyak dari slot yang tersedia, lalu pilih yang terbaik.",
  },
  {
    title: "Bingkai dan pola latar kustom",
    body: "Atur warna, sudut, jarak, dan teks bingkai. Pilih dari 13 pola latar seperti strip miring, love, polkadot, dan shining, lengkap dengan warna dan ukuran pola sendiri.",
  },
  {
    title: "Filter real-time",
    body: "Lihat efek langsung di kamera sebelum jepret. Hasil akhir tetap tajam karena filter diproses di perangkat kamu.",
  },
  {
    title: "Unggah foto sendiri",
    body: "Punya foto dari galeri? Masukkan ke slot strip, atur bingkai dan pola, lalu unduh hasilnya seperti foto dari kamera.",
  },
  {
    title: "Privasi terjaga",
    body: "Foto diproses di browser kamu. Tidak ada foto yang diunggah ke server saat kamu memakai photo booth.",
  },
];

const faqs = [
  {
    question: "Apakah Memories gratis?",
    answer:
      "Ya. Kamu bisa mengambil foto, mengatur bingkai, dan mengunduh hasilnya tanpa biaya dan tanpa perlu akun.",
  },
  {
    question: "Apakah foto saya diunggah ke server?",
    answer:
      "Tidak. Kamera, filter, bingkai, dan ekspor berjalan di browser kamu, jadi foto tetap ada di perangkatmu.",
  },
  {
    question: "Apa itu Live Photo di Memories?",
    answer:
      "Live Photo adalah klip pendek beberapa detik sebelum kamu menekan jepret. Klip ini bisa diunduh sebagai MP4, atau digabung menjadi strip live dalam MP4 dan GIF.",
  },
  {
    question: "Browser apa yang didukung?",
    answer:
      "Gunakan Chrome, Edge, Safari, atau Firefox versi terbaru dengan izin kamera aktif. Ekspor video paling lancar di Chrome dan Edge.",
  },
  {
    question: "Bisakah saya mengunggah foto sendiri?",
    answer:
      "Bisa. Pakai tombol Unggah Foto untuk memasukkan foto dari galeri ke slot strip. Foto unggahan tampil diam di strip live.",
  },
];

const jsonLd = [
  {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: siteName,
    url: siteUrl,
    description: siteDescription,
    applicationCategory: "MultimediaApplication",
    operatingSystem: "Web",
    inLanguage: "id-ID",
    browserRequirements: "Membutuhkan JavaScript dan akses kamera",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "IDR",
    },
    publisher: {
      "@type": "Organization",
      name: "PT Sany Teknologi Indonesia",
      url: "https://sanysoft.asia",
    },
  },
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  },
];

export function SeoContent() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <section
        aria-labelledby="seo-title"
        className="mx-auto w-full max-w-6xl border-t border-black/8 px-4 pt-14 pb-16 sm:px-6"
      >
        <div className="mx-auto max-w-3xl text-center">
          <h1 id="seo-title" className="text-2xl font-semibold text-black sm:text-3xl">
            Photo Booth Online dengan Live Photo
          </h1>
          <p className="mt-3 text-balance text-black/70">
            {siteName} adalah photo booth online gratis yang jalan langsung di browser. Ambil strip
            foto dengan filter dan bingkai kustom, lalu unduh hasilnya sebagai gambar, MP4, atau GIF.
          </p>
        </div>

        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <li key={feature.title} className="rounded-2xl border border-black/10 bg-white p-5">
              <span aria-hidden="true" className="mb-3 block h-1 w-8 rounded-full bg-accent" />
              <h2 className="text-base font-semibold text-black">{feature.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-black/70">{feature.body}</p>
            </li>
          ))}
        </ul>

        <div className="mx-auto mt-12 max-w-3xl">
          <h2 className="text-center text-xl font-semibold text-black">Pertanyaan yang sering ditanyakan</h2>
          <div className="mt-4 flex flex-col gap-3">
            {faqs.map((faq) => (
              <details
                key={faq.question}
                className="group rounded-xl border border-black/10 bg-white px-4 py-3 open:border-accent/60"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-black">
                  {faq.question}
                  <svg
                    viewBox="0 0 24 24"
                    className="size-4 shrink-0 text-accent-ink transition-transform group-open:rotate-180"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </summary>
                <p className="mt-2 text-sm leading-relaxed text-black/70">{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>

        <footer className="mt-14 border-t border-black/10 pt-6 text-center text-xs text-black/60">
          <p>
            {siteName} oleh{" "}
            <a
              href="https://sanysoft.asia"
              className="font-medium text-accent-ink underline-offset-2 hover:underline"
            >
              SanySoft
            </a>
            . Foto kamu diproses di browser dan tidak diunggah ke server.
          </p>
        </footer>
      </section>
    </>
  );
}
