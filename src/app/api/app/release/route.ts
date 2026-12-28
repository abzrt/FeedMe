import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export interface AppReleaseInfo {
  appName: string;
  versionCode: number;
  versionName: string;
  apkFilename: string;
  apkUrl: string;
  sha256: string;
  changelog: string;
  mandatory: boolean;
  releasedAt: string;
}

const RELEASE_MANIFEST_PATH = path.join(
  process.cwd(),
  "storage",
  "releases",
  "latest.json"
);

function parseBuildNumber(tagOrName: string): number {
  const m =
    tagOrName.match(/build[.\-_]?(\d+)/i) ||
    tagOrName.match(/-b(\d+)/i);
  return m ? Number(m[1]) : 1;
}

function parseSha256(body: string): string {
  const m = body.match(/SHA-256[:\s`]+([a-f0-9]{64})/i);
  return m ? m[1].toLowerCase() : "";
}

export async function GET() {
  const githubRepo = process.env.GITHUB_REPO || "abzrt/FeedMe";

  // 1. Prioritas utama: ambil rilis APK terbaru langsung dari GitHub Releases
  try {
    const res = await fetch(
      `https://api.github.com/repos/${githubRepo}/releases/latest`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "FeedMe-AutoUpdater/1.0",
        },
        next: { revalidate: 60 },
      }
    );

    if (res.ok) {
      const gh = await res.json();
      const assets = Array.isArray(gh.assets) ? gh.assets : [];
      const apkAsset = assets.find(
        (a: { name?: string }) =>
          typeof a.name === "string" && a.name.toLowerCase().endsWith(".apk")
      );

      if (apkAsset?.browser_download_url) {
        const tag = String(gh.tag_name || "v1.0.0");
        const versionCode = parseBuildNumber(`${tag} ${apkAsset.name}`);
        const versionName = tag.replace(/^v/i, "");
        const bodyText = String(gh.body || "");

        const release: AppReleaseInfo = {
          appName: "FeedMe",
          versionCode,
          versionName,
          apkFilename: apkAsset.name,
          apkUrl: apkAsset.browser_download_url,
          sha256: parseSha256(bodyText),
          changelog: bodyText || `Pembaruan FeedMe ${tag}`,
          mandatory: false,
          releasedAt: String(gh.published_at || new Date().toISOString()),
        };

        return NextResponse.json(release, {
          headers: { "Cache-Control": "no-store" },
        });
      }
    }
  } catch {
    // Fallback ke manifest lokal
  }

  // 2. Fallback: storage/releases/latest.json
  try {
    const raw = await fs.readFile(RELEASE_MANIFEST_PATH, "utf-8");
    const manifest = JSON.parse(raw) as Omit<AppReleaseInfo, "apkUrl">;
    return NextResponse.json(
      {
        ...manifest,
        apkUrl: `/api/app/apk/${encodeURIComponent(manifest.apkFilename)}`,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      {
        appName: "FeedMe",
        versionCode: 1,
        versionName: "1.0.0",
        apkFilename: "",
        apkUrl: "",
        sha256: "",
        changelog: "Belum ada rilis APK baru.",
        mandatory: false,
        releasedAt: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
}
