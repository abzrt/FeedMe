import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

/**
 * Script helper untuk mempublikasikan APK baru agar aplikasi Android FeedMe
 * otomatis mendownload & update di background tanpa membuka browser.
 *
 * Penggunaan:
 *   node scripts/publish-apk.mjs <path-ke-apk> <versionCode> <versionName> [changelog]
 */
const [, , apkPathArg, versionCodeArg, versionNameArg, changelogArg] = process.argv;

if (!apkPathArg || !versionCodeArg || !versionNameArg) {
  console.error(
    "Usage: node scripts/publish-apk.mjs <apkPath> <versionCode> <versionName> [changelog]"
  );
  process.exit(1);
}

const sourcePath = path.resolve(apkPathArg);
if (!fs.existsSync(sourcePath)) {
  console.error("File APK tidak ditemukan:", sourcePath);
  process.exit(1);
}

const releasesDir = path.join(process.cwd(), "storage", "releases");
fs.mkdirSync(releasesDir, { recursive: true });

const apkFilename = `FeedMe-v${versionNameArg}-b${versionCodeArg}.apk`;
const destPath = path.join(releasesDir, apkFilename);
const buffer = fs.readFileSync(sourcePath);
const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");

fs.writeFileSync(destPath, buffer);

const manifest = {
  appName: "FeedMe",
  versionCode: Number(versionCodeArg),
  versionName: versionNameArg,
  apkFilename,
  sha256,
  changelog: changelogArg || `Pembaruan FeedMe v${versionNameArg}`,
  mandatory: false,
  releasedAt: new Date().toISOString(),
};

fs.writeFileSync(
  path.join(releasesDir, "latest.json"),
  JSON.stringify(manifest, null, 2),
  "utf-8"
);

console.log("[OK] Published:", apkFilename);
console.log("     versionCode:", manifest.versionCode);
console.log("     sha256     :", sha256);
