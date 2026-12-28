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

interface NewsArticle {
  id: string;
  title: string;
  source: string;
  publishedAt: string;
  url: string;
  category: string;
  imageUrl: string;
  summary: string;
}

interface NewsFeedDecoyProps {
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

export default function NewsFeedDecoy({ onSecretTrigger }: NewsFeedDecoyProps) {
  const [category, setCategory] = useState("top");
  const [searchInput, setSearchInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [bookmarked, setBookmarked] = useState<Record<string, boolean>>({});

  // Detektor 5x klik cepat pada logo (trik rahasia untuk HP & desktop)
  const tapTimestampsRef = useRef<number[]>([]);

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
    fetchNews(category, activeQuery);
  }, [category, activeQuery]);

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

  const todayLabel = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  const featured = articles[0];
  const restArticles = articles.slice(1);

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-[#202124]">
      {/* Header bergaya Google Berita */}
      <header className="sticky top-0 z-30 bg-white border-b border-gray-200">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          {/* Logo (Trik rahasia #2: 5x tap cepat) */}
          <button
            type="button"
            onClick={handleLogoTap}
            className="flex items-center gap-1.5 select-none focus:outline-none cursor-default"
            aria-label="FeedMe Berita"
          >
            <span className="text-[22px] font-semibold tracking-tight">
              <span className="text-[#4285F4]">F</span>
              <span className="text-[#EA4335]">e</span>
              <span className="text-[#FBBC05]">e</span>
              <span className="text-[#4285F4]">d</span>
              <span className="text-[#34A853]">M</span>
              <span className="text-[#EA4335]">e</span>
            </span>
            <span className="text-[19px] font-normal text-[#5f6368]">Berita</span>
          </button>

          {/* Kolom Pencarian (Trik rahasia #1: ketik //vault + Enter) */}
          <form
            onSubmit={handleSearchSubmit}
            className="flex-1 max-w-xl relative"
          >
            <Search className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Telusuri topik, lokasi, & sumber berita"
              className="w-full pl-10 pr-4 py-2.5 bg-[#f1f3f4] hover:bg-[#e8eaed] focus:bg-white focus:ring-2 focus:ring-[#1a73e8]/30 focus:border-[#1a73e8] border border-transparent rounded-full text-sm transition-all outline-none"
            />
          </form>

          {/* Cuaca ringkas & refresh */}
          <div className="hidden sm:flex items-center gap-3 text-xs text-gray-600">
            <div className="flex items-center gap-1.5 bg-gray-100 px-3 py-1.5 rounded-full">
              <Sun className="w-4 h-4 text-amber-500" />
              <span className="font-medium">29°C</span>
              <span className="text-gray-400">•</span>
              <span>Cerah</span>
            </div>
            <button
              type="button"
              onClick={() => fetchNews(category, activeQuery)}
              className="p-2 rounded-full hover:bg-gray-100 text-gray-600 transition"
              title="Muat ulang berita"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Tab Kategori */}
        <div className="max-w-6xl mx-auto px-4 flex items-center gap-1 overflow-x-auto no-scrollbar">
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
                className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                  isActive
                    ? "border-[#1a73e8] text-[#1a73e8]"
                    : "border-transparent text-[#5f6368] hover:text-[#202124]"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Konten Feed Berita */}
      <main className="max-w-5xl mx-auto px-4 py-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
          <div>
            <h1 className="text-2xl font-normal text-[#202124]">
              {activeQuery
                ? `Hasil pencarian: "${activeQuery}"`
                : "Berita utama Anda"}
            </h1>
            <p className="text-sm text-[#5f6368] mt-0.5 capitalize">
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
              className="text-xs text-[#1a73e8] hover:underline self-start sm:self-auto"
            >
              Kembali ke berita utama
            </button>
          )}
        </div>

        {loading ? (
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
              <article className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs hover:shadow-md transition-shadow">
                <div className="grid md:grid-cols-5">
                  <div className="md:col-span-2 h-52 md:h-auto bg-gray-100 overflow-hidden">
                    <img
                      src={featured.imageUrl}
                      alt={featured.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="md:col-span-3 p-5 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-[#1a73e8] font-medium mb-2">
                        <TrendingUp className="w-3.5 h-3.5" />
                        <span>Liputan Utama</span>
                        <span className="text-gray-300">•</span>
                        <span className="text-[#5f6368]">{featured.source}</span>
                      </div>
                      <a
                        href={featured.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-lg sm:text-xl font-medium text-[#202124] hover:text-[#1a73e8] leading-snug block"
                      >
                        {featured.title}
                      </a>
                      <p className="text-sm text-[#5f6368] mt-2.5 line-clamp-3">
                        {featured.summary}
                      </p>
                    </div>
                    <div className="flex items-center justify-between mt-4 pt-3 border-t border-gray-100 text-xs text-[#5f6368]">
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
                          className={`p-1.5 rounded-full hover:bg-gray-100 ${
                            bookmarked[featured.id] ? "text-[#1a73e8]" : ""
                          }`}
                          title="Simpan berita"
                        >
                          <Bookmark className="w-4 h-4" />
                        </button>
                        <a
                          href={featured.url}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded-full hover:bg-gray-100"
                          title="Buka sumber"
                        >
                          <ExternalLink className="w-4 h-4" />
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
                  className="bg-white rounded-2xl border border-gray-200 p-4 hover:shadow-md transition-shadow flex flex-col justify-between"
                >
                  <div className="flex gap-3.5">
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-medium text-[#5f6368] mb-1">
                        {article.source}
                      </div>
                      <a
                        href={article.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[15px] font-medium text-[#202124] hover:text-[#1a73e8] leading-snug line-clamp-3 block"
                      >
                        {article.title}
                      </a>
                    </div>
                    <img
                      src={article.imageUrl}
                      alt={article.title}
                      className="w-24 h-24 rounded-xl object-cover shrink-0 bg-gray-100"
                    />
                  </div>
                  <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-gray-100 text-xs text-[#5f6368]">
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
                        className={`p-1.5 rounded-full hover:bg-gray-100 ${
                          bookmarked[article.id] ? "text-[#1a73e8]" : ""
                        }`}
                        title="Simpan"
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (navigator.clipboard) {
                            navigator.clipboard.writeText(article.url);
                          }
                        }}
                        className="p-1.5 rounded-full hover:bg-gray-100"
                        title="Salin tautan"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
