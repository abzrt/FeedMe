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

export async function GET() {
  try {
    const raw = await fs.readFile(RELEASE_MANIFEST_PATH, "utf-8");
    const manifest = JSON.parse(raw) as Omit<AppReleaseInfo, "apkUrl">;
    const release: AppReleaseInfo = {
      ...manifest,
      apkUrl: `/api/app/apk/${encodeURIComponent(manifest.apkFilename)}`,
    };
    return NextResponse.json(release, {
      headers: { "Cache-Control": "no-store" },
    });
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
