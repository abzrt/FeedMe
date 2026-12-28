"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Search,
  RefreshCw,
  Bookmark,
  Share2,
  ExternalLink,
  Sun,
  TrendingUp,
} from "lucide-react";
import type { NewsArticle } from "@/lib/news";

interface NewsFeedDecoyProps {
  initialArticles?: NewsArticle[];
  onSecretTrigger: () => void;
}

const CATEGORIES = [
  { id: "top", label: "Untuk Anda" },
  { id: "technology", label: "Teknologi" },
  { id: "business", label: "Bisnis" },
  { id: "sports", label: "Olahraga" },
  { id: "entertainment", label: "Hiburan" },
];

const SECRET_KEYWORD =
  (process.env.NEXT_PUBLIC_SECRET_TRIGGER || "//vault").trim().toLowerCase();

export default function NewsFeedDecoy({
  initialArticles = [],
  onSecretTrigger,
}: NewsFeedDecoyProps) {
  const [category, setCategory] = useState("top");
  const [searchInput, setSearchInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [articles, setArticles] = useState<NewsArticle[]>(initialArticles);
  const [loading, setLoading] = useState(initialArticles.length === 0);
  const [bookmarked, setBookmarked] = useState<Record<string, boolean>>({});
  const [todayLabel, setTodayLabel] = useState<string>("Liputan Hari Ini");

  const didMountRef = useRef(false);
  const tapTimestampsRef = useRef<number[]>([]);

  // Hitung tanggal lokal hanya di client agar bebas React hydration error #418
  useEffect(() => {
    const formatted = new Intl.DateTimeFormat("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(new Date());
    setTodayLabel(formatted);
  }, []);

  const handleLogoTap = () => {
    const now = Date.now();
    const recent = tapTimestampsRef.current.filter((t) => now - t < 2000);
    recent.push(now);
    tapTimestampsRef.current = recent;
    if (recent.length >= 5) {
      tapTimestampsRef.current = [];
      onSecretTrigger();
    }
  };

  const fetchNews = async (cat: string, q: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ category: cat });
      if (q) params.set("q", q);
      const res = await fetch(`/api/news?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setArticles(data.articles || []);
      }
    } catch {
      // Abaikan error jaringan
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      if (initialArticles.length > 0) return;
    }
    fetchNews(category, activeQuery);
  }, [category, activeQuery, initialArticles.length]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim();

    // Trik rahasia #1: kata kunci khusus di kolom pencarian
    if (trimmed.toLowerCase() === SECRET_KEYWORD) {
      setSearchInput("");
      onSecretTrigger();
      return;
    }

    setActiveQuery(trimmed);
  };

  const featured = articles[0];
  const restArticles = articles.slice(1);

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-[#202124] flex flex-col">
      {/* Skip link aksesibilitas sebagai fokus keyboard pertama */}
      <a
        href="#main-feed"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[#1a73e8] focus:text-white focus:text-sm focus:font-medium"
      >
        Langsung ke berita utama
      </a>

      {/* Header bergaya portal berita */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-gray-200">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 h-16 flex items-center justify-between gap-2.5 sm:gap-4">
          {/* Logo (Trik rahasia #2: 5x tap cepat) */}
          <button
            type="button"
            onClick={handleLogoTap}
            className="flex items-center gap-1 select-none px-1.5 py-1 rounded-lg hover:bg-gray-100 active:scale-[0.98] transition shrink-0"
          >
            <span className="sr-only">FeedMe Berita</span>
            <span
              aria-hidden="true"
              className="text-[20px] sm:text-[22px] font-semibold tracking-tight"
            >
              <span className="text-[#4285F4]">F</span>
              <span className="text-[#EA4335]">e</span>
              <span className="text-[#FBBC05]">e</span>
              <span className="text-[#4285F4]">d</span>
              <span className="text-[#34A853]">M</span>
              <span className="text-[#EA4335]">e</span>
            </span>
            <span
              aria-hidden="true"
              className="text-[17px] sm:text-[19px] font-normal text-[#5f6368]"
            >
              Berita
            </span>
          </button>

          {/* Kolom Pencarian (Trik rahasia #1: ketik //vault + Enter) */}
          <form
            onSubmit={handleSearchSubmit}
            className="flex-1 max-w-xl relative"
            role="search"
          >
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Cari berita, topik, atau sumber"
              placeholder="Cari berita, topik..."
              className="w-full pl-9 sm:pl-10 pr-3 sm:pr-4 py-2 sm:py-2.5 bg-[#f1f3f4] hover:bg-[#e8eaed] focus:bg-white focus:ring-2 focus:ring-[#1a73e8]/30 focus:border-[#1a73e8] border border-transparent rounded-full text-sm transition-all outline-none"
            />
          </form>

          {/* Cuaca ringkas & tombol refresh (tampil di mobile & desktop) */}
          <div className="flex items-center gap-2 text-xs text-gray-700 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 bg-gray-100 px-3 py-1.5 rounded-full">
              <Sun aria-hidden="true" className="w-4 h-4 text-amber-500" />
              <span className="font-medium">29°C</span>
              <span className="text-gray-400">•</span>
              <span>Cerah</span>
            </div>
            <button
              type="button"
              onClick={() => fetchNews(category, activeQuery)}
              aria-label="Muat ulang berita"
              className="p-2 rounded-full hover:bg-gray-100 active:scale-95 text-gray-600 transition"
              title="Muat ulang berita"
            >
              <RefreshCw
                aria-hidden="true"
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>

        {/* Tab Kategori */}
        <nav
          aria-label="Kategori berita"
          className="max-w-6xl mx-auto px-3 sm:px-4 flex items-center gap-1 overflow-x-auto"
        >
          {CATEGORIES.map((cat) => {
            const isActive = category === cat.id && !activeQuery;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setActiveQuery("");
                  setSearchInput("");
                  setCategory(cat.id);
                }}
                className={`px-3 sm:px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 rounded-t-lg transition-all ${
                  isActive
                    ? "border-[#1a73e8] text-[#1a73e8] bg-[#e8f0fe]/60 hover:bg-[#e8f0fe]"
                    : "border-transparent text-[#4b5563] hover:text-[#111827] hover:bg-gray-100/80"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Konten Feed Berita */}
      <main id="main-feed" className="flex-1 max-w-5xl w-full mx-auto px-4 py-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
          <div>
            <h1 className="text-2xl font-medium tracking-tight text-[#202124]">
              {activeQuery
                ? `Hasil pencarian: "${activeQuery}"`
                : "Berita utama Anda"}
            </h1>
            <p className="text-sm text-[#4b5563] mt-0.5 capitalize">
              {todayLabel}
            </p>
          </div>
          {activeQuery && (
            <button
              type="button"
              onClick={() => {
                setActiveQuery("");
                setSearchInput("");
              }}
              className="text-xs font-medium text-[#1a73e8] hover:underline self-start sm:self-auto"
            >
              Kembali ke berita utama
            </button>
          )}
        </div>

        {loading && articles.length === 0 ? (
          <div className="space-y-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="bg-white rounded-2xl p-5 border border-gray-200 animate-pulse flex gap-4"
              >
                <div className="flex-1 space-y-3">
                  <div className="h-3 w-28 bg-gray-200 rounded" />
                  <div className="h-5 w-4/5 bg-gray-200 rounded" />
                  <div className="h-3 w-2/3 bg-gray-100 rounded" />
                </div>
                <div className="w-28 h-24 bg-gray-200 rounded-xl shrink-0" />
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-5">
            {/* Berita Utama (Hero Card) */}
            {featured && (
              <article className="group bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs hover:shadow-md hover:border-gray-300 transition-all">
                <div className="grid md:grid-cols-5">
                  <div className="md:col-span-2 h-52 md:h-auto bg-gray-100 overflow-hidden">
                    <img
                      src={featured.imageUrl}
                      alt={featured.title}
                      fetchPriority="high"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <div className="md:col-span-3 p-5 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-[#1a73e8] font-medium mb-2">
                        <TrendingUp aria-hidden="true" className="w-3.5 h-3.5" />
                        <span>Liputan Utama</span>
                        <span className="text-gray-300">•</span>
                        <span className="text-[#4b5563]">{featured.source}</span>
                      </div>
                      <a
                        href={featured.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-lg sm:text-xl font-medium text-[#202124] hover:text-[#1a73e8] hover:underline underline-offset-4 leading-snug block transition-colors"
                      >
                        {featured.title}
                      </a>
                      <p className="text-sm text-[#4b5563] mt-2.5 line-clamp-3">
                        {featured.summary}
                      </p>
                    </div>
                    <div className="flex items-center justify-between mt-4 pt-3 border-t border-gray-100 text-xs text-[#4b5563]">
                      <span>{featured.publishedAt}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setBookmarked((prev) => ({
                              ...prev,
                              [featured.id]: !prev[featured.id],
                            }))
                          }
                          aria-label="Simpan berita utama"
                          className={`p-2 rounded-full hover:bg-gray-100 active:scale-95 transition ${
                            bookmarked[featured.id] ? "text-[#1a73e8]" : ""
                          }`}
                          title="Simpan berita"
                        >
                          <Bookmark aria-hidden="true" className="w-4 h-4" />
                        </button>
                        <a
                          href={featured.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Buka sumber berita ${featured.source}`}
                          className="p-2 rounded-full hover:bg-gray-100 active:scale-95 transition"
                          title="Buka sumber"
                        >
                          <ExternalLink aria-hidden="true" className="w-4 h-4" />
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            )}

            {/* Daftar Berita Lainnya */}
            <div className="grid sm:grid-cols-2 gap-4">
              {restArticles.map((article) => (
                <article
                  key={article.id}
                  className="group bg-white rounded-2xl border border-gray-200 p-4 hover:shadow-md hover:border-gray-300 hover:-translate-y-0.5 transition-all flex flex-col justify-between"
                >
                  <div className="flex gap-3.5">
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-medium text-[#4b5563] mb-1">
                        {article.source}
                      </div>
                      <a
                        href={article.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[15px] font-medium text-[#202124] hover:text-[#1a73e8] hover:underline underline-offset-2 leading-snug line-clamp-3 block transition-colors"
                      >
                        {article.title}
                      </a>
                    </div>
                    <img
                      src={article.imageUrl}
                      alt={article.title}
                      loading="lazy"
                      className="w-24 h-24 rounded-xl object-cover shrink-0 bg-gray-100 group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-gray-100 text-xs text-[#4b5563]">
                    <span>{article.publishedAt}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setBookmarked((prev) => ({
                            ...prev,
                            [article.id]: !prev[article.id],
                          }))
                        }
                        aria-label={`Simpan berita: ${article.title}`}
                        className={`p-2 rounded-full hover:bg-gray-100 active:scale-95 transition ${
                          bookmarked[article.id] ? "text-[#1a73e8]" : ""
                        }`}
                        title="Simpan"
                      >
                        <Bookmark aria-hidden="true" className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (navigator.clipboard) {
                            navigator.clipboard.writeText(article.url);
                          }
                        }}
                        aria-label={`Salin tautan berita: ${article.title}`}
                        className="p-2 rounded-full hover:bg-gray-100 active:scale-95 transition"
                        title="Salin tautan"
                      >
                        <Share2 aria-hidden="true" className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Footer Portal Berita */}
      <footer className="bg-white border-t border-gray-200 mt-10">
        <div className="max-w-5xl mx-auto px-4 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#4b5563]">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[#202124]">FeedMe Berita</span>
            <span className="text-gray-300">•</span>
            <span>Ringkasan berita harian Indonesia</span>
          </div>
          <div className="flex items-center gap-4">
            {CATEGORIES.slice(0, 4).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setActiveQuery("");
                  setCategory(c.id);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="hover:text-[#1a73e8] hover:underline transition"
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
