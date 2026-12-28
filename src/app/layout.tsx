import type { Metadata } from "next";
import { Instrument_Sans, Newsreader, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const SITE_URL = "https://feedme-chat.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "FeedMe — Berita & Feed Harian",
  description:
    "FeedMe menyajikan berita terkini Indonesia, teknologi, bisnis, olahraga, dan liputan utama hari ini.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    title: "FeedMe — Berita & Feed Harian",
    description:
      "Liputan berita terkini Indonesia, teknologi, bisnis, olahraga, dan hiburan dalam satu feed harian.",
    siteName: "FeedMe Berita",
    locale: "id_ID",
  },
  twitter: {
    card: "summary_large_image",
    title: "FeedMe — Berita & Feed Harian",
    description:
      "Liputan berita terkini Indonesia, teknologi, bisnis, olahraga, dan hiburan dalam satu feed harian.",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "FeedMe Berita",
  url: SITE_URL,
  inLanguage: "id-ID",
  description:
    "Portal agregator berita harian Indonesia untuk liputan utama, teknologi, bisnis, olahraga, dan hiburan.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${instrumentSans.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}
    >
      <body className="antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {children}
      </body>
    </html>
  );
}
