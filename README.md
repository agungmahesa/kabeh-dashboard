# Kabeh Dashboard

Dashboard order ghost kitchen Kabeh Group (data Klikit), mobile-first, dua halaman:

- **Overview**: ringkasan untuk manajemen (net sales minggu ini, KPI, insight, prakiraan minggu depan, brand dan cabang).
- **Analytics**: analisis detail dengan filter periode, brand dan cabang (tren, jam sibuk, menu terlaris, tabel brand/cabang, prakiraan per menu, pembatalan, platform).

Situs statis tanpa build tool: `site/index.html`, `site/app.js`, `site/style.css`.

## Alur data (mingguan, hemat query)

```
Google Sheet "Order Kabeh" ──(Apps Script, butuh token)──▶ GitHub Actions (Senin 14:00 WITA)
   ──▶ build-data.mjs (ringkas) ──▶ encrypt-data.mjs (AES-256-GCM, password) ──▶ GitHub Pages
```

- Sheet dibaca **sekali per minggu** oleh GitHub Actions, bukan setiap dashboard dibuka.
- Data ringkasan **tidak pernah masuk git** dan **tidak pernah dipublikasikan dalam bentuk mentah**: yang ter-deploy hanya `data.enc.json` (±430 KB), terenkripsi.
- Dashboard meminta password, lalu mendekripsi data di browser (WebCrypto). Tanpa password, yang terlihat hanya kotak login.
- Update di luar jadwal: tab **Actions → Update & deploy dashboard → Run workflow**.

### Catatan keamanan
- GitHub Pages di paket gratis bisa dibuka siapa saja yang tahu link-nya. Karena itu datanya yang dienkripsi, bukan halamannya.
- File terenkripsi bersifat publik, jadi password yang lemah bisa ditebak secara offline. Pakai **frasa panjang** (minimal 4 kata acak, ≥ 16 karakter), jangan dipakai di tempat lain.
- Password dipakai bersama satu tim. Untuk mencabut akses seseorang, ganti password (secret `DASHBOARD_PASSWORD`) lalu jalankan workflow; semua orang perlu memasukkan password baru.
- Kode dashboard (tanpa data) ikut terlihat bila repo dibuat publik. Itu tidak mengandung data order, token, maupun URL spreadsheet (semuanya di GitHub secrets).

## Setup sekali

### 1. Endpoint spreadsheet (Apps Script)
1. Buka spreadsheet → **Extensions → Apps Script**, tempel isi `scripts/apps-script.gs`, simpan.
2. **Project Settings → Script properties**: tambah `TOKEN` berisi string acak panjang (`openssl rand -hex 32`).
3. **Deploy → New deployment → Web app**: *Execute as* **Me**, *Who has access* **Anyone**. Salin URL-nya.
   Tanpa token yang benar endpoint hanya menjawab `unauthorized`.

### 2. GitHub secrets
Repo → **Settings → Secrets and variables → Actions → tab Secrets**:

| Secret | Isi |
| --- | --- |
| `DASHBOARD_SHEET_URL` | URL web app Apps Script |
| `DASHBOARD_SHEET_TOKEN` | `TOKEN` yang sama dengan di Apps Script |
| `DASHBOARD_PASSWORD` | password dashboard untuk tim (≥ 12 karakter, disarankan frasa panjang) |

### 3. GitHub Pages
**Settings → Pages → Build and deployment → Source: GitHub Actions**. Lalu jalankan workflow sekali dari tab Actions.

## Lokal

```bash
node scripts/build-data.mjs --csv "path/Data Order Kabeh All Brand - Order Kabeh.csv" --out site/data.json
python3 -m http.server 8787 --directory site
```

## Definisi singkat
- Pesanan terkirim dan net sales hanya status `DELIVERED`. Tingkat batal = batal ÷ (terkirim + batal).
- "Minggu ini" = 7 hari terakhir yang lengkap di data; hari terakhir yang belum lengkap diabaikan.
- Prakiraan: rata-rata 4 hari yang sama di minggu-minggu sebelumnya × faktor tren 14 hari (diredam, dibatasi 0,7–1,3). Akurasi uji mundur ditampilkan di halaman.
