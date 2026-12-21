#!/usr/bin/env node
// Membuat ringkasan data dashboard (site/data.json) dari sheet "Order Kabeh".
//
// Sumber data:
//   node scripts/build-data.mjs --csv "path/ke/ekspor.csv"        (lokal, dari file CSV)
//   SHEET_URL=... SHEET_TOKEN=... node scripts/build-data.mjs     (CI, lewat Apps Script)
//
// Opsi: --out site/data.json (default)

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const argv = process.argv.slice(2);
const opt = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[i + 1];
}
const OUT = opt.out || 'site/data.json';

function parseCSV(text) {
  const rows = [];
  let row = [];
  let f = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { f += '"'; i++; } else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}

async function fromSheet() {
  const url = process.env.SHEET_URL;
  const token = process.env.SHEET_TOKEN;
  if (!url || !token) throw new Error('Isi --csv, atau env SHEET_URL dan SHEET_TOKEN.');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ token }),
    redirect: 'follow',
  });
  const text = await res.text();
  let j;
  try { j = JSON.parse(text); } catch {
    throw new Error(`Jawaban Apps Script bukan JSON (HTTP ${res.status}): ${text.slice(0, 200)}`);
  }
  if (j.error) throw new Error('Apps Script: ' + j.error);
  return j.values;
}

const values = opt.csv ? parseCSV(readFileSync(opt.csv, 'utf8')) : await fromSheet();
if (!values || values.length < 2) throw new Error('Data kosong.');

const H = values[0].map((s) => String(s).trim());
const col = (n) => {
  const i = H.indexOf(n);
  if (i < 0) throw new Error('Kolom tidak ditemukan: ' + n);
  return i;
};
const C = {
  provider: col('Provider'), brand: col('Brand'), branch: col('Branch'), items: col('Menu Items'),
  status: col('Status'), gross: col('Gross Order Value'), disc: col('Discount'), net: col('Net Order Value'),
  created: col('Created At'), reason: col('Cancellation Reason'), prep: col('Meal Preparation Time'),
};

const clean = (s) => String(s ?? '').replace(/^"+|"+$/g, '').replace(/\s+/g, ' ').trim();
const num = (s) => Number(String(s ?? '').replace(/[^0-9.-]/g, '')) || 0;
const dict = () => {
  const m = new Map();
  const list = [];
  return { id(v) { if (!m.has(v)) { m.set(v, list.length); list.push(v); } return m.get(v); }, list };
};
const PROVIDER = { grabfood: 'GrabFood', gofood: 'GoFood', shopeefood: 'ShopeeFood', klikit: 'Klikit' };
const D = { brand: dict(), branch: dict(), provider: dict(), menu: dict(), reason: dict() };

const rows = [];
let minDn = Infinity;
let maxDn = -Infinity;
for (const r of values.slice(1)) {
  // Created At memakai format bulan/tanggal/tahun jam:menit:detik
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):/.exec(String(r[C.created] ?? '').trim());
  if (!m) continue;
  const dn = Math.floor(Date.UTC(+m[3], +m[1] - 1, +m[2]) / 864e5);
  const st = String(r[C.status] ?? '').trim().toUpperCase();
  const s = st === 'DELIVERED' ? 1 : /CANCEL|REJECT|FAIL/.test(st) ? 2 : 0;

  const pt = String(r[C.prep] ?? '');
  const ph = /(\d+)\s*hr/.exec(pt), pm = /(\d+)\s*min/.exec(pt), ps = /(\d+)\s*sec/.exec(pt);
  const prep = (ph || pm || ps) ? Math.round(((ph ? +ph[1] * 60 : 0) + (pm ? +pm[1] : 0) + (ps ? +ps[1] / 60 : 0)) * 10) : -1;

  const items = [];
  if (s === 1) {
    const t = clean(r[C.items]);
    if (t) {
      for (const part of t.split(/,\s*(?=\d+x\s)/)) {
        const im = /^(\d+)x\s+(.+)$/.exec(part.trim());
        if (im) items.push(D.menu.id(clean(im[2])), +im[1]);
      }
    }
  }
  const pv = clean(r[C.provider]);
  rows.push([
    dn, +m[4],
    D.brand.id(clean(r[C.brand]) || '(tanpa brand)'),
    D.branch.id(clean(r[C.branch]) || '(tanpa cabang)'),
    D.provider.id(PROVIDER[pv.toLowerCase()] || pv || '(lainnya)'),
    s, num(r[C.net]), num(r[C.gross]), num(r[C.disc]), prep,
    s === 2 ? D.reason.id(clean(r[C.reason]) || 'N/A') : -1,
    items,
  ]);
  if (dn < minDn) minDn = dn;
  if (dn > maxDn) maxDn = dn;
}
if (!rows.length) throw new Error('Tidak ada baris dengan tanggal yang terbaca.');
for (const r of rows) r[0] -= minDn;
rows.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

const iso = (dn) => new Date(dn * 864e5).toISOString().slice(0, 10);
const out = {
  v: 1,
  generatedAt: new Date().toISOString(),
  start: iso(minDn),
  end: iso(maxDn),
  dict: Object.fromEntries(Object.entries(D).map(([k, v]) => [k, v.list])),
  o: rows,
};
mkdirSync(dirname(OUT), { recursive: true });
const json = JSON.stringify(out);
writeFileSync(OUT, json);
console.log(`OK: ${rows.length} order, ${out.start} s/d ${out.end}, ${(json.length / 1024).toFixed(0)} KB -> ${OUT}`);
