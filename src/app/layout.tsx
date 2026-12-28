import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FeedMe — Berita & Feed Harian",
  description: "FeedMe menyajikan berita terkini, teknologi, bisnis, olahraga, dan liputan utama hari ini.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="antialiased">{children}</body>
    </html>
  );
}
