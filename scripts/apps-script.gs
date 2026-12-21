/**
 * Kabeh Dashboard: endpoint baca-saja untuk sheet "Order Kabeh".
 *
 * Pasang sekali:
 * 1. Buka spreadsheet "Data Order Kabeh All Brand" → Extensions → Apps Script.
 * 2. Tempel seluruh kode ini, simpan.
 * 3. Project Settings → Script properties → Add: TOKEN = string acak panjang
 *    (contoh: buat dengan `openssl rand -hex 32`). Simpan token ini di
 *    GitHub secret DASHBOARD_SHEET_TOKEN.
 * 4. Deploy → New deployment → Web app.
 *    Execute as: Me. Who has access: Anyone.
 *    Salin URL web app ke GitHub secret DASHBOARD_SHEET_URL.
 *
 * Tanpa token yang benar, endpoint ini hanya menjawab "unauthorized".
 * Ia hanya membaca kolom yang dipakai dashboard, tidak pernah menulis.
 */
const SHEET_NAME = 'Order Kabeh';
const COLUMNS = [
  'Provider', 'Brand', 'Branch', 'Menu Items', 'Status', 'Gross Order Value',
  'Discount', 'Net Order Value', 'Created At', 'Cancellation Reason', 'Meal Preparation Time',
];

function doPost(e) {
  let body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { /* abaikan */ }
  const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!token || body.token !== token) return json_({ error: 'unauthorized' });

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  if (!sheet) return json_({ error: 'sheet tidak ditemukan: ' + SHEET_NAME });

  const all = sheet.getDataRange().getDisplayValues();
  const header = all[0].map(String);
  const idx = COLUMNS.map(function (c) { return header.indexOf(c); });
  const missing = COLUMNS.filter(function (c, i) { return idx[i] < 0; });
  if (missing.length) return json_({ error: 'kolom hilang: ' + missing.join(', ') });

  const created = idx[COLUMNS.indexOf('Created At')];
  const values = [COLUMNS].concat(
    all.slice(1)
      .filter(function (r) { return r[created]; })
      .map(function (r) { return idx.map(function (i) { return r[i]; }); })
  );
  return json_({ values: values });
}

function doGet() {
  return json_({ error: 'gunakan POST' });
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
