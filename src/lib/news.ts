export interface NewsArticle {
  id: string;
  title: string;
  source: string;
  publishedAt: string;
  url: string;
  category: string;
  imageUrl: string;
  summary: string;
}

const RSS_FEEDS: Record<string, string> = {
  top: "https://news.google.com/rss?hl=id&gl=ID&ceid=ID:id",
  technology:
    "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=id&gl=ID&ceid=ID:id",
  business:
    "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=id&gl=ID&ceid=ID:id",
  sports:
    "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=id&gl=ID&ceid=ID:id",
  entertainment:
    "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=id&gl=ID&ceid=ID:id",
};

const FALLBACK_IMAGES: Record<string, string[]> = {
  top: [
    "https://images.unsplash.com/photo-1504711434969-e33886168f5c?w=800&auto=format&fit=crop&q=75",
    "https://images.unsplash.com/photo-1495020689067-958852a7765e?w=600&auto=format&fit=crop&q=75",
    "https://images.unsplash.com/photo-1523995462485-3d171b5c8fa9?w=600&auto=format&fit=crop&q=75",
    "https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=600&auto=format&fit=crop&q=75",
    "https://images.unsplash.com/photo-1457369804613-52c61a468e7d?w=600&auto=format&fit=crop&q=75",
  ],
  technology: [
    "https://images.unsplash.com/photo-1518770660439-4636190af475?w=800&auto=format&fit=crop&q=75",
    "https://images.unsplash.com/photo-1488590528505-98d2b5aba04b?w=600&auto=format&fit=crop&q=75",
    "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=600&auto=format&fit=crop&q=75",
  ],
  business: [
    "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=800&auto=format&fit=crop&q=75",
    "https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?w=600&auto=format&fit=crop&q=75",
    "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=600&auto=format&fit=crop&q=75",
  ],
  sports: [
    "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?w=800&auto=format&fit=crop&q=75",
    "https://images.unsplash.com/photo-1517649763962-0c623066013b?w=600&auto=format&fit=crop&q=75",
    "https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=600&auto=format&fit=crop&q=75",
  ],
  entertainment: [
    "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&auto=format&fit=crop&q=75",
    "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=600&auto=format&fit=crop&q=75",
    "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=600&auto=format&fit=crop&q=75",
  ],
};

export const FALLBACK_ARTICLES: NewsArticle[] = [
  {
    id: "fb-1",
    title: "Perkembangan Infrastruktur Digital Nasional Mendorong Pertumbuhan Ekonomi Kreatif",
    source: "Kompas",
    publishedAt: "45 menit lalu",
    url: "https://news.google.com",
    category: "top",
    imageUrl: FALLBACK_IMAGES.top[0],
    summary:
      "Ekspansi jaringan fiber optik dan pusat data baru di berbagai kota besar mempercepat adopsi layanan digital di sektor UMKM dan industri kreatif.",
  },
  {
    id: "fb-2",
    title: "Inovasi AI Generatif di Perangkat Mobile Semakin Efisien dengan Pemrosesan On-Device",
    source: "DetikInet",
    publishedAt: "1 jam lalu",
    url: "https://news.google.com",
    category: "technology",
    imageUrl: FALLBACK_IMAGES.technology[0],
    summary:
      "Produsen chipset terbaru menghadirkan akselerator NPU hemat daya yang memungkinkan asisten cerdas bekerja tanpa ketergantungan penuh pada cloud.",
  },
  {
    id: "fb-3",
    title: "Indeks Harga Saham Gabungan Menguat Didukung Sektor Energi Terbarukan dan Perbankan",
    source: "CNBC Indonesia",
    publishedAt: "2 jam lalu",
    url: "https://news.google.com",
    category: "business",
    imageUrl: FALLBACK_IMAGES.business[0],
    summary:
      "Sentimen positif investor domestik dan asing mendorong penguatan saham-saham unggulan sepanjang sesi perdagangan pagi.",
  },
  {
    id: "fb-4",
    title: "Timnas Persiapkan Skuad Muda Terbaik Jelang Turnamen Internasional Awal Tahun",
    source: "BolaSport",
    publishedAt: "3 jam lalu",
    url: "https://news.google.com",
    category: "sports",
    imageUrl: FALLBACK_IMAGES.sports[0],
    summary:
      "Pemusatan latihan intensif difokuskan pada transisi cepat dan kebugaran fisik para pemain menghadapi jadwal padat.",
  },
  {
    id: "fb-5",
    title: "Festival Film Nusantara Catat Rekor Penonton Tertinggi dengan Ragam Karya Independen",
    source: "Tempo",
    publishedAt: "4 jam lalu",
    url: "https://news.google.com",
    category: "entertainment",
    imageUrl: FALLBACK_IMAGES.entertainment[0],
    summary:
      "Lebih dari 40 film karya sineas muda dari berbagai daerah mendapat sambutan hangat dan siap tayang di jaringan bioskop nasional.",
  },
  {
    id: "fb-6",
    title: "Transportasi Ramah Lingkungan: Jumlah Stasiun Pengisian Kendaraan Listrik Meningkat 60%",
    source: "Antara News",
    publishedAt: "5 jam lalu",
    url: "https://news.google.com",
    category: "top",
    imageUrl: FALLBACK_IMAGES.top[1],
    summary:
      "Kolaborasi pemerintah dan swasta memperluas jaringan SPKLU hingga jalur lintas provinsi untuk mendukung mobilitas berkelanjutan.",
  },
];

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, "")
    .trim();
}

function formatRelativeTime(dateStr: string): string {
  const ts = Date.parse(dateStr);
  if (Number.isNaN(ts)) return "Baru saja";
  const diffMin = Math.max(1, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} hari lalu`;
}

function parseRssItems(xml: string, category: string): NewsArticle[] {
  const items: NewsArticle[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  const images = FALLBACK_IMAGES[category] || FALLBACK_IMAGES.top;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = itemRegex.exec(xml)) !== null && items.length < 15) {
    const block = match[1];
    const titleRaw = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "";
    const linkRaw = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || "";
    const pubDateRaw = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || "";
    const sourceRaw = block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || "";

    let title = decodeXmlEntities(titleRaw);
    let source = decodeXmlEntities(sourceRaw);

    // Selalu bersihkan akhiran " - <Nama Media>" agar tidak duplikat dengan label sumber
    const lastDash = title.lastIndexOf(" - ");
    if (lastDash > 10) {
      const trailing = title.slice(lastDash + 3).trim();
      if (!source || trailing.toLowerCase() === source.toLowerCase()) {
        source = source || trailing;
        title = title.slice(0, lastDash).trim();
      }
    }

    if (!title) continue;

    items.push({
      id: `${category}-${idx}`,
      title,
      source: source || "Berita Harian",
      publishedAt: formatRelativeTime(pubDateRaw),
      url: decodeXmlEntities(linkRaw) || "https://news.google.com",
      category,
      imageUrl: images[idx % images.length],
      summary: `Laporan utama dari redaksi ${source || "Berita Harian"}. Baca selengkapnya pada sumber berita resmi untuk rincian dan perkembangan terbaru.`,
    });
    idx++;
  }

  return items;
}

export async function getNewsArticles(
  category = "top",
  query = ""
): Promise<{ articles: NewsArticle[]; live: boolean }> {
  const cleanQuery = query.trim();

  try {
    const feedUrl = cleanQuery
      ? `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQuery)}&hl=id&gl=ID&ceid=ID:id`
      : RSS_FEEDS[category] || RSS_FEEDS.top;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);

    const res = await fetch(feedUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; FeedMeNewsReader/1.0)",
      },
      next: { revalidate: 300 },
    });
    clearTimeout(timeout);

    if (res.ok) {
      const xml = await res.text();
      const articles = parseRssItems(xml, category);
      if (articles.length > 0) {
        return { articles, live: true };
      }
    }
  } catch {
    // Fallback ke berita lokal jika RSS gagal / offline
  }

  const filtered = cleanQuery
    ? FALLBACK_ARTICLES.filter(
        (a) =>
          a.title.toLowerCase().includes(cleanQuery.toLowerCase()) ||
          a.summary.toLowerCase().includes(cleanQuery.toLowerCase())
      )
    : category === "top"
      ? FALLBACK_ARTICLES
      : FALLBACK_ARTICLES.filter((a) => a.category === category || a.category === "top");

  return {
    articles: filtered.length > 0 ? filtered : FALLBACK_ARTICLES,
    live: false,
  };
}
