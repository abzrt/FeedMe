# FeedMe — Stealth Secret Chat (Web & Android)

Aplikasi chat rahasia **FeedMe** dengan mode penyamaran **FeedMe Berita**, autentikasi **OTP Email**, enkripsi **End-to-End (E2EE)** untuk teks, foto, voice note (VN), dan video, serta aplikasi **Android native** dengan fitur **auto-update di background tanpa membuka browser**.

---

## 1. Menjalankan Server Web

```powershell
cd "D:\SUSHEE Projects\FeedMe"
npm install
npx prisma db push
npm run dev
```

Buka `http://localhost:3000`.

### Trik Rahasia untuk Masuk (Login)
Saat aplikasi dibuka, yang tampil hanyalah **FeedMe Berita (News Feed)**. Untuk membuka layar login OTP rahasia:
1. **Kata Kunci Pencarian**: Ketik `//vault` di kolom pencarian berita lalu tekan **Enter** (bisa diubah via `NEXT_PUBLIC_SECRET_TRIGGER` di `.env`).
2. **Ketukan Logo (Cocok untuk HP)**: Ketuk logo **FeedMe Berita** sebanyak **5 kali cepat** dalam 2 detik.

---

## 2. Aplikasi Android (`android/`) & Auto-Update di Background

Proyek Android native Kotlin berada di folder `android/` (`com.feedme.news`).

### Fitur Android FeedMe
- **Tampilan & Ikon Penyamaran**: Ikon aplikasi berita bernama **FeedMe**, langsung membuka Feed Berita.
- **Anti-Screenshot (`FLAG_SECURE`)**: Memblokir tangkapan layar dan menyembunyikan pratinjau aplikasi di daftar *Recent Apps*.
- **Dukungan Penuh Media**: Izin mikrofon (`RECORD_AUDIO`) untuk Voice Note dan *File Chooser* untuk kirim Foto & Video terenkripsi.
- **Auto-Update di Background Tanpa Buka Browser**:
  - `AutoUpdateWorker` (AndroidX `WorkManager`) otomatis mengecek `/api/app/release` setiap 6 jam & saat aplikasi dibuka.
  - Jika ada `versionCode` lebih baru, APK diunduh secara senyap di background, diverifikasi checksum `SHA-256`-nya, lalu langsung siap dipasang lewat `FileProvider` tanpa membuka Chrome/browser.

### Cara Build APK dengan URL Server Anda
Default `SERVER_URL` adalah `http://10.0.2.2:3000` (untuk Android Emulator). Untuk HP fisik di WiFi lokal atau domain produksi:

```powershell
cd "D:\SUSHEE Projects\FeedMe\android"
.\gradlew.bat assembleDebug -PFEEDME_SERVER_URL=https://domain-anda.com
```

Hasil APK ada di: `android\app\build\outputs\apk\debug\app-debug.apk`.

### Cara Merilis Update Baru (Auto-Update Background)
1. Naikkan `versionCode` dan `versionName` di `android/app/build.gradle.kts`, lalu build ulang APK.
2. Publikasikan APK ke server dengan satu perintah:
   ```powershell
   node scripts/publish-apk.mjs android/app/build/outputs/apk/debug/app-debug.apk 2 1.0.1 "Perbaikan performa & keamanan"
   ```
3. Semua HP yang sudah terpasang **FeedMe** akan otomatis mengunduh update di background dan menawarkan pemasangan langsung di dalam aplikasi tanpa membuka browser.
