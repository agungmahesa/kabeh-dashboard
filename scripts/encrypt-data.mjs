#!/usr/bin/env node
// Mengenkripsi data.json menjadi data.enc.json dengan password (AES-256-GCM, kunci dari PBKDF2-SHA256).
// Data dikompres (gzip) dulu, lalu dienkripsi. Dashboard mendekripsinya di browser dengan WebCrypto.
//
//   DASHBOARD_PASSWORD=... node scripts/encrypt-data.mjs --in .build/data.json --out dist/data.enc.json

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { randomBytes, pbkdf2Sync, createCipheriv } from 'node:crypto';

const argv = process.argv.slice(2);
const opt = {};
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[i + 1];
if (!opt.in || !opt.out) throw new Error('Pakai: --in data.json --out data.enc.json');

const password = process.env.DASHBOARD_PASSWORD || '';
if (password.length < 12) {
  throw new Error('DASHBOARD_PASSWORD wajib diisi dan minimal 12 karakter (disarankan frasa panjang).');
}

const ITER = 600000;
const salt = randomBytes(16);
const iv = randomBytes(12);
const key = pbkdf2Sync(password, salt, ITER, 32, 'sha256');
const cipher = createCipheriv('aes-256-gcm', key, iv);
const plain = gzipSync(readFileSync(opt.in), { level: 9 });
const body = Buffer.concat([cipher.update(plain), cipher.final()]);
const tag = cipher.getAuthTag();

// WebCrypto mengharapkan ciphertext diikuti auth tag (16 byte)
const out = {
  v: 1,
  iter: ITER,
  salt: salt.toString('base64'),
  iv: iv.toString('base64'),
  ct: Buffer.concat([body, tag]).toString('base64'),
};
mkdirSync(dirname(opt.out), { recursive: true });
const json = JSON.stringify(out);
writeFileSync(opt.out, json);
console.log(`OK: terenkripsi ${(json.length / 1024).toFixed(0)} KB -> ${opt.out}`);
