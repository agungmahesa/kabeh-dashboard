# Kabeh Dashboard

Dashboard order ghost kitchen Kabeh Group (data Klikit), mobile-first, dua halaman:

- **Overview**: ringkasan untuk manajemen (net sales minggu ini, KPI, insight, prakiraan minggu depan, brand dan cabang).
- **Analytics**: analisis detail dengan filter periode, brand dan cabang (tren, jam sibuk, menu terlaris, tabel brand/cabang, prakiraan per menu, pembatalan, platform).

Situs statis tanpa build tool: `site/index.html`, `site/app.js`, `site/style.css`.

## Alur data (mingguan, hemat query)

```
Google Sheet "Order Kabeh"  ──(Apps Script, butuh token)──▶  GitHub Actions (Senin 14:00 WITA)
        ──▶ scripts/build-data.mjs ──▶ site/data.json ──▶ Cloudflare Pages (di balik Cloudflare Access)
```

- Sheet dibaca **sekali per minggu** oleh GitHub Actions, bukan setiap dashboard dibuka.
- `data.json` (ringkasan ±1,7 MB, ±300 KB terkompresi) **tidak pernah masuk git**; ia dibuat saat deploy.
- Update di luar jadwal: tab **Actions → Update & deploy dashboard → Run workflow**.

## Setup sekali

### 1. Endpoint spreadsheet (Apps Script)
1. Buka spreadsheet → **Extensions → Apps Script**, tempel isi `scripts/apps-script.gs`, simpan.
2. **Project Settings → Script properties**: tambah `TOKEN` berisi string acak panjang (mis. hasil `openssl rand -hex 32`).
3. **Deploy → New deployment → Web app**: *Execute as* **Me**, *Who has access* **Anyone**. Salin URL-nya.
   Tanpa token yang benar endpoint hanya menjawab `unauthorized`.

### 2. Cloudflare Pages + Access (supaya tidak bisa diakses umum)
1. Buat akun Cloudflare (gratis). Catat **Account ID** (dashboard → kanan bawah halaman Workers & Pages).
2. Buat **API token**: *My Profile → API Tokens → Create Token → Custom*, izin **Account · Cloudflare Pages · Edit**.
3. Setelah deploy pertama, buka **Zero Trust → Access → Applications → Add → Self-hosted**:
   - Domain: `kabeh-dashboard.pages.dev` (dan custom domain bila ada, mis. `dashboard.kabeh.id`).
   - Policy: *Allow* untuk email tim (mis. `Emails ending in @kabeh.id`, atau daftar email).
   - Login memakai kode OTP ke email; gratis sampai 50 pengguna.
4. Di **Workers & Pages → kabeh-dashboard → Settings**, aktifkan juga *Access policy* untuk preview deployments.

### 3. GitHub secrets
Repo → **Settings → Secrets and variables → Actions**:

| Secret | Isi |
| --- | --- |
| `DASHBOARD_SHEET_URL` | URL web app Apps Script |
| `DASHBOARD_SHEET_TOKEN` | `TOKEN` yang sama dengan di Apps Script |
| `CLOUDFLARE_API_TOKEN` | API token Cloudflare |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID Cloudflare |

Lalu jalankan workflow sekali dari tab Actions.

## Lokal

```bash
node scripts/build-data.mjs --csv "path/Data Order Kabeh All Brand - Order Kabeh.csv"
python3 -m http.server 8787 --directory site
```

## Definisi singkat
- Pesanan terkirim dan net sales hanya status `DELIVERED`. Tingkat batal = batal ÷ (terkirim + batal).
- "Minggu ini" = 7 hari terakhir yang lengkap di data; hari terakhir yang belum lengkap diabaikan.
- Prakiraan: rata-rata 4 hari yang sama di minggu-minggu sebelumnya × faktor tren 14 hari (diredam, dibatasi 0,7–1,3). Akurasi uji mundur ditampilkan di halaman.
