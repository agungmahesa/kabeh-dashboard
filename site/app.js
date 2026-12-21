'use strict';

/* ================= format ================= */
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DOW = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const DOWL = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const REASON = {
  WAITED_TOO_LONG: 'Pelanggan menunggu terlalu lama',
  DRIVER_STUCK_RAIN_TRAFFIC: 'Driver terhambat hujan/macet',
  PROBLEM_CONTACT_CUSTOMER: 'Pelanggan sulit dihubungi',
  RESTAURANT_LOCATION_TOO_FAR: 'Lokasi resto terlalu jauh',
  CUSTOMER_LOCATION_TOO_FAR: 'Lokasi pelanggan terlalu jauh',
  RESTAURANT_CLOSED: 'Resto tutup',
  RESTAURANT_CLOSED_VERIFIED: 'Resto tutup (terverifikasi)',
  WRONG_ADDRESS: 'Alamat salah',
  PAX_CHANGE_ORDER: 'Pelanggan ganti pesanan',
  PAX_REQUEST_CANCEL: 'Pelanggan minta batal',
  'N/A': 'Tidak tercatat',
};
const reasonLabel = (r) => REASON[r] || r;

const nf = new Intl.NumberFormat('id-ID');
const cf = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 });
const fInt = (n) => nf.format(Math.round(n));
const fRp = (n) => 'Rp ' + cf.format(n);
const fDec = (n) => (Math.round(n * 10) / 10).toLocaleString('id-ID');
const fPct = (n) => (n == null || !isFinite(n) ? '—' : fDec(n) + '%');
const dDate = (dn) => new Date(dn * 864e5);
const fDay = (dn) => dDate(dn).getUTCDate() + ' ' + MON[dDate(dn).getUTCMonth()];
const fDayY = (dn) => fDay(dn) + ' ' + dDate(dn).getUTCFullYear();
const dowOf = (dn) => (dDate(dn).getUTCDay() + 6) % 7;

/* ================= DOM ================= */
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return el;
}
const SVGNS = 'http://www.w3.org/2000/svg';
function s(tag, attrs) {
  const el = document.createElementNS(SVGNS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
}

/* ================= data ================= */
let DATA = null;
const state = { tab: 'overview', period: '30', brand: -1, branch: -1 };

function decode(raw) {
  const start = Math.floor(Date.parse(raw.start + 'T00:00:00Z') / 864e5);
  const orders = raw.o.map((a) => ({
    dn: start + a[0], h: a[1], b: a[2], br: a[3], p: a[4], s: a[5],
    net: a[6], gross: a[7], disc: a[8], prep: a[9] < 0 ? null : a[9] / 10, r: a[10], items: a[11],
  }));
  let max = -Infinity;
  let min = Infinity;
  const perDay = new Map();
  for (const o of orders) {
    if (o.dn > max) max = o.dn;
    if (o.dn < min) min = o.dn;
    if (o.s === 1) perDay.set(o.dn, (perDay.get(o.dn) || 0) + 1);
  }
  // Hari terakhir dianggap belum lengkap bila pesanannya < 50% rata-rata 7 hari sebelumnya.
  let prev = 0;
  for (let i = 1; i <= 7; i++) prev += perDay.get(max - i) || 0;
  const anchor = (perDay.get(max) || 0) < 0.5 * prev / 7 ? max - 1 : max;
  return { orders, dict: raw.dict, min, max, anchor, generatedAt: raw.generatedAt };
}

function pick(rows, from, to, brand = -1, branch = -1) {
  const out = [];
  for (const o of rows) {
    if (o.dn < from || o.dn > to) continue;
    if (brand >= 0 && o.b !== brand) continue;
    if (branch >= 0 && o.br !== branch) continue;
    out.push(o);
  }
  return out;
}

function agg(rows) {
  let orders = 0, canc = 0, net = 0, gross = 0, disc = 0, ps = 0, pn = 0;
  for (const o of rows) {
    if (o.s === 1) {
      orders++; net += o.net; gross += o.gross; disc += o.disc;
      if (o.prep != null) { ps += o.prep; pn++; }
    } else if (o.s === 2) canc++;
  }
  return {
    orders, canc, net, gross, disc,
    aov: orders ? net / orders : 0,
    cancelRate: orders + canc ? (canc / (orders + canc)) * 100 : 0,
    discRate: gross ? (disc / gross) * 100 : 0,
    prep: pn ? ps / pn : null,
  };
}

function groupBy(rows, key) {
  const m = new Map();
  for (const o of rows) {
    const k = o[key];
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(o);
  }
  return m;
}

const change = (a, b) => (b ? ((a - b) / b) * 100 : null);

/** Deret harian (indeks 0 = end-n+1, indeks n-1 = end). */
function dailySeries(rows, end, n) {
  const total = new Array(n).fill(0);
  const menus = new Map();
  for (const o of rows) {
    const i = n - 1 - (end - o.dn);
    if (i < 0 || i >= n || o.s !== 1) continue;
    total[i]++;
    for (let k = 0; k < o.items.length; k += 2) {
      let arr = menus.get(o.items[k]);
      if (!arr) { arr = new Array(n).fill(0); menus.set(o.items[k], arr); }
      arr[i] += o.items[k + 1];
    }
  }
  return { total, menus };
}

/**
 * Prakiraan 7 hari setelah indeks `end`:
 * rata-rata 4 hari yang sama di minggu-minggu sebelumnya,
 * dikali faktor tren 14 hari (diredam akar, dibatasi 0,7–1,3).
 */
function forecast(arr, end) {
  const sum = (x, y) => { let t = 0; for (let i = Math.max(0, x); i <= y; i++) t += arr[i] || 0; return t; };
  const a = sum(end - 13, end);
  const b = sum(end - 27, end - 14);
  const tr = b > 0 ? Math.sqrt(Math.min(1.3, Math.max(0.7, a / b))) : 1;
  const out = [];
  for (let j = 1; j <= 7; j++) {
    const t = end + j;
    const v = [];
    for (let k = 1; k <= 4; k++) { const ix = t - 7 * k; if (ix >= 0 && ix <= end) v.push(arr[ix]); }
    out.push((v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0) * tr);
  }
  return out;
}
function wape(seriesList, end) {
  let e = 0, t = 0;
  for (const arr of seriesList) {
    const f = forecast(arr, end - 7);
    for (let j = 0; j < 7; j++) { e += Math.abs(f[j] - arr[end - 6 + j]); t += arr[end - 6 + j]; }
  }
  return t ? (e / t) * 100 : null;
}

function buildForecast(rows) {
  const N = 70;
  const A = DATA.anchor;
  const { total, menus } = dailySeries(rows, A, N);
  const sum = (arr, x, y) => { let t = 0; for (let i = x; i <= y; i++) t += arr[i]; return t; };
  const fcTotal = forecast(total, N - 1);
  const menuRows = [];
  const active = [];
  for (const [id, arr] of menus) {
    if (sum(arr, N - 28, N - 1) < 8) continue;
    active.push(arr);
    const f = forecast(arr, N - 1);
    const fc7 = f.reduce((x, y) => x + y, 0);
    const last7 = sum(arr, N - 7, N - 1);
    let pk = 0;
    for (let j = 1; j < 7; j++) if (f[j] > f[pk]) pk = j;
    menuRows.push({ name: DATA.dict.menu[id], last7, fc7, chg: change(fc7, last7), peak: DOW[dowOf(A + pk + 1)] });
  }
  menuRows.sort((x, y) => y.fc7 - x.fc7);
  return {
    total, fcTotal,
    fcSum: fcTotal.reduce((x, y) => x + y, 0),
    last7: sum(total, N - 7, N - 1),
    menus: menuRows,
    wapeTotal: wape([total], N - 1),
    wapeMenu: wape(active, N - 1),
    from: A + 1, to: A + 7,
  };
}

/* ================= komponen ================= */
const draws = [];
function onDraw(fn) { draws.push(fn); }
function runDraws() { for (const fn of draws) fn(); }

function card(cls, ...kids) { return h('div', { class: 'card ' + (cls || '') }, ...kids); }
function head(title, hint) { return h('div', { class: 'card-head' }, h('h3', null, title), hint ? h('span', { class: 'hint' }, hint) : null); }

function chip(v, { goodUp = true, unit = '%', suffix = '' } = {}) {
  if (v == null || !isFinite(v)) return h('span', { class: 'chg' }, 'belum ada pembanding');
  if (Math.abs(v) < 0.05) return h('span', { class: 'chg' }, '= stabil' + suffix);
  const up = v >= 0;
  return h('span', { class: 'chg ' + (up === goodUp ? 'good' : 'bad') }, (up ? '▲ ' : '▼ ') + fDec(Math.abs(v)) + unit + suffix);
}

function tipify(host) {
  const tt = h('div', { class: 'tt', role: 'status' });
  host.appendChild(tt);
  const show = (ev) => {
    const t = ev.target.closest && ev.target.closest('[data-tip]');
    if (!t) { tt.style.opacity = 0; return; }
    host.querySelectorAll('.on').forEach((e) => e.classList.remove('on'));
    if (t.classList.contains('bar')) t.classList.add('on');
    tt.textContent = t.getAttribute('data-tip');
    const r = host.getBoundingClientRect();
    tt.style.opacity = 1;
    const w = tt.offsetWidth;
    tt.style.left = Math.max(0, Math.min(r.width - w, ev.clientX - r.left - w / 2)) + 'px';
    tt.style.top = Math.max(-8, ev.clientY - r.top - 44) + 'px';
  };
  host.addEventListener('pointermove', show);
  host.addEventListener('pointerdown', show);
  host.addEventListener('pointerleave', () => {
    tt.style.opacity = 0;
    host.querySelectorAll('.on').forEach((e) => e.classList.remove('on'));
  });
}

/** Grafik batang vertikal. data: [{label, value, tip, cls}] */
function barChart(host, data, { height = 180, aria = '', showValues = false, fmt = fInt, minLabelGap = 40 } = {}) {
  onDraw(() => {
    host.replaceChildren();
    const W = Math.max(240, host.clientWidth || 300);
    const H = height;
    const m = { t: showValues ? 18 : 8, b: 22, l: 2, r: 2 };
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': aria });
    const n = data.length || 1;
    const bw = (W - m.l - m.r) / n;
    const max = Math.max(1, ...data.map((d) => d.value));
    const ih = H - m.t - m.b;
    for (const f of [0.5, 1]) {
      const y = H - m.b - ih * f;
      svg.appendChild(s('line', { x1: 0, x2: W, y1: y, y2: y, class: 'gridline' }));
    }
    const step = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(W / minLabelGap))));
    const values = showValues && bw >= 34;
    data.forEach((d, i) => {
      const bh = Math.max(d.value > 0 ? 2 : 0, (ih * d.value) / max);
      const x = m.l + i * bw + bw * 0.14;
      const w = Math.max(1, bw * 0.72);
      const r = s('rect', {
        x, y: H - m.b - bh, width: w, height: bh, rx: Math.min(6, w / 2.5),
        class: 'bar ' + (d.cls || ''), 'data-tip': d.tip || `${d.label}: ${fmt(d.value)}`,
      });
      svg.appendChild(r);
      // area sentuh penuh setinggi grafik, supaya bar pendek tetap mudah ditap
      svg.appendChild(s('rect', { x: m.l + i * bw, y: 0, width: bw, height: H - m.b, fill: 'transparent', 'data-tip': d.tip || `${d.label}: ${fmt(d.value)}` }));
      if (values) {
        const t = s('text', { x: x + w / 2, y: H - m.b - bh - 5, 'text-anchor': 'middle', class: 'val' });
        t.textContent = fmt(d.value);
        svg.appendChild(t);
      }
      if ((n - 1 - i) % step === 0) {
        const t = s('text', { x: x + w / 2, y: H - 6, 'text-anchor': 'middle', class: 'axis' });
        t.textContent = d.label;
        svg.appendChild(t);
      }
    });
    host.appendChild(svg);
    tipify(host);
  });
}

function sparkline(host, values) {
  onDraw(() => {
    host.replaceChildren();
    const W = Math.max(80, host.clientWidth || 120);
    const H = 42;
    const max = Math.max(...values, 1);
    const min = Math.min(...values, 0);
    const span = max - min || 1;
    const pts = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * W, H - 3 - ((v - min) / span) * (H - 8)]);
    const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, height: H, 'aria-hidden': 'true', preserveAspectRatio: 'none' });
    svg.appendChild(s('path', { d: line + ` L${W} ${H} L0 ${H} Z`, class: 'area' }));
    svg.appendChild(s('path', { d: line, class: 'line' }));
    const last = pts[pts.length - 1];
    svg.appendChild(s('circle', { cx: last[0], cy: last[1], r: 3, fill: 'var(--accent)' }));
    host.appendChild(svg);
  });
}

function hbars(rows) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return h('div', { class: 'hbars' }, rows.map((r) =>
    h('div', { class: 'hrow' },
      h('span', { class: 'nm', title: r.label }, r.label),
      h('span', { class: 'v' }, r.text),
      h('div', { class: 'track' }, h('div', { class: 'fill', style: `width:${(r.value / max) * 100}%` })))));
}

function table(cols, rows) {
  return h('div', { class: 'scroll' }, h('table', null,
    h('thead', null, h('tr', null, cols.map((c) => h('th', { class: c.num ? 'n' : '' }, c.label)))),
    h('tbody', null, rows.map((r) => h('tr', null, cols.map((c) => {
      const v = r[c.key];
      const cls = [c.num ? 'n' : '', c.name ? 'nm' : '', c.tone ? c.tone(v) : ''].join(' ');
      return h('td', { class: cls, title: c.name ? String(v) : null }, v == null ? '—' : c.fmt ? c.fmt(v) : String(v));
    }))))));
}

function heatmap(rows) {
  const g = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const o of rows) if (o.s === 1) g[dowOf(o.dn)][o.h]++;
  const max = Math.max(1, ...g.flat());
  const wrap = h('div', { class: 'heat', role: 'img', 'aria-label': 'Pesanan per hari dan jam' });
  for (let d = 0; d < 7; d++) {
    wrap.appendChild(h('span', { class: 'rl' }, DOW[d]));
    for (let hr = 0; hr < 24; hr++) {
      const v = g[d][hr];
      wrap.appendChild(h('span', {
        class: 'c', 'data-tip': `${DOWL[d]} ${String(hr).padStart(2, '0')}:00 · ${fInt(v)} pesanan`,
        style: `opacity:${v ? 0.08 + 0.92 * (v / max) : 0.04}`,
      }));
    }
  }
  wrap.appendChild(h('span'));
  for (let hr = 0; hr < 24; hr++) wrap.appendChild(h('span', { class: 'cl' }, hr % 6 === 0 ? String(hr).padStart(2, '0') : ''));
  const host = h('div', { class: 'chart' }, wrap);
  tipify(host);
  let best = [0, 0];
  for (let d = 0; d < 7; d++) for (let hr = 0; hr < 24; hr++) if (g[d][hr] > g[best[0]][best[1]]) best = [d, hr];
  return { el: host, best, grid: g };
}

/* ================= Overview ================= */
function renderOverview() {
  const page = $('#page-overview');
  page.replaceChildren();
  const A = DATA.anchor;
  const all = DATA.orders;
  const thisW = pick(all, A - 6, A);
  const lastW = pick(all, A - 13, A - 7);
  const a = agg(thisW);
  const b = agg(lastW);
  const weeks = [];
  for (let k = 11; k >= 0; k--) { const e = A - 7 * k; weeks.push({ end: e, ...agg(pick(all, e - 6, e)) }); }

  // Hero
  const heroSpark = h('div', { class: 'spark' });
  const hero = card('g-green hero wide',
    h('div', { class: 'lbl' }, 'Net sales · 7 hari terakhir'),
    h('div', { class: 'big' }, fRp(a.net)),
    chip(change(a.net, b.net), { suffix: ' vs minggu lalu' }),
    heroSpark,
    h('div', { class: 'foot' }, h('span', null, '12 minggu terakhir'), h('span', null, `${fDay(A - 6)} – ${fDayY(A)}`)));
  sparkline(heroSpark, weeks.map((w) => w.net));

  const kpi = (cls, label, value, chg, sparkVals, unitSmall) => {
    const sp = h('div', { class: 'spark' });
    sparkline(sp, sparkVals);
    return card(cls, h('div', { class: 'lbl' }, label), h('div', { class: 'big' }, value, unitSmall ? h('small', null, unitSmall) : null), chg, sp);
  };

  const grid = h('div', { class: 'grid' },
    hero,
    kpi('g-peach', 'Pesanan terkirim', fInt(a.orders), chip(change(a.orders, b.orders)), weeks.map((w) => w.orders)),
    kpi('g-lilac', 'Rata-rata order', fRp(a.aov), chip(change(a.aov, b.aov)), weeks.map((w) => w.aov)),
    kpi('g-pink', 'Tingkat batal', fPct(a.cancelRate), chip(a.cancelRate - b.cancelRate, { goodUp: false, unit: ' pt' }), weeks.map((w) => w.cancelRate)),
    kpi('g-sky', 'Waktu persiapan', a.prep == null ? '—' : fDec(a.prep), a.prep == null || b.prep == null ? chip(null) : chip(change(a.prep, b.prep), { goodUp: false }), weeks.map((w) => w.prep || 0), 'menit'));
  page.appendChild(grid);

  // Tren mingguan + prakiraan
  const trendHost = h('div', { class: 'chart' });
  barChart(trendHost, weeks.map((w, i) => ({
    label: fDay(w.end - 6), value: w.net, cls: i === weeks.length - 1 ? 'last' : '',
    tip: `${fDay(w.end - 6)} – ${fDay(w.end)}: ${fRp(w.net)} · ${fInt(w.orders)} pesanan`,
  })), { aria: 'Net sales per minggu, 12 minggu terakhir', fmt: fRp, minLabelGap: 52 });
  const trend = card('', head('Net sales per minggu', '12 minggu'), trendHost);

  const F = buildForecast(all);
  const fc = card('g-peach',
    head('Prakiraan minggu depan', `${fDay(F.from)} – ${fDay(F.to)}`),
    h('div', { class: 'lbl' }, 'Total pesanan'),
    h('div', { class: 'big' }, '±' + fInt(F.fcSum)),
    chip(change(F.fcSum, F.last7), { suffix: ' vs 7 hari terakhir' }),
    h('p', { class: 'note' }, 'Menu yang diperkirakan paling banyak dipesan:'),
    h('ul', { class: 'mlist' }, F.menus.slice(0, 5).map((m) =>
      h('li', null, h('span', { class: 'nm' }, m.name), h('span', { class: 'v' }, '±' + fInt(m.fc7) + ' porsi')))),
    h('p', { class: 'note' }, `Uji mundur minggu lalu meleset rata-rata ${fPct(F.wapeTotal)} per hari untuk total pesanan. Detail per menu ada di Analytics.`));

  // Brand & cabang
  const byBrandT = groupBy(thisW, 'b');
  const byBrandL = groupBy(lastW, 'b');
  const brands = [...byBrandT].map(([id, rows]) => {
    const t = agg(rows);
    const l = agg(byBrandL.get(id) || []);
    return { id, name: DATA.dict.brand[id], net: t.net, orders: t.orders, chg: change(t.net, l.net), lastNet: l.net };
  }).sort((x, y) => y.net - x.net);
  const brandCard = card('',
    head('Kontribusi brand', '7 hari terakhir'),
    hbars(brands.slice(0, 8).map((r) => ({
      label: r.name, value: r.net,
      text: `${fRp(r.net)} · ${fPct(a.net ? (r.net / a.net) * 100 : 0)}`,
    }))),
    brands.length > 8 ? h('p', { class: 'note' }, `+${brands.length - 8} brand lain, lihat Analytics.`) : null);

  const byBrT = groupBy(thisW, 'br');
  const byBrL = groupBy(lastW, 'br');
  const branchCard = card('',
    head('Cabang', '7 hari terakhir'),
    h('ul', { class: 'mlist' }, [...byBrT].sort((x, y) => agg(y[1]).net - agg(x[1]).net).map(([id, rows]) => {
      const t = agg(rows);
      const l = agg(byBrL.get(id) || []);
      return h('li', null,
        h('span', { class: 'nm' }, DATA.dict.branch[id], h('br'), h('span', { class: 'hint' }, `${fInt(t.orders)} pesanan · batal ${fPct(t.cancelRate)}`)),
        h('span', { class: 'v', style: 'text-align:right' }, fRp(t.net), h('br'), chip(change(t.net, l.net))));
    })));

  // Insight otomatis
  const ins = [];
  const nc = change(a.net, b.net);
  if (nc != null) ins.push({ tone: nc >= 0 ? 'good' : 'bad', icon: nc >= 0 ? '↗' : '↘', text: `Net sales ${nc >= 0 ? 'naik' : 'turun'} ${fDec(Math.abs(nc))}% dibanding minggu lalu (${fRp(a.net)}).` });
  const movers = brands.filter((r) => r.lastNet > 0 && r.orders >= 20 && r.chg != null);
  if (movers.length) {
    const up = movers.reduce((x, y) => (y.chg > x.chg ? y : x));
    const dn = movers.reduce((x, y) => (y.chg < x.chg ? y : x));
    if (up.chg > 0) ins.push({ tone: 'good', icon: '★', text: `${up.name} tumbuh paling cepat: +${fDec(up.chg)}% net sales.` });
    if (dn.chg < -5 && dn !== up) ins.push({ tone: 'bad', icon: '!', text: `${dn.name} turun ${fDec(Math.abs(dn.chg))}% net sales, perlu dicek.` });
  }
  const hm = heatmap(pick(all, A - 27, A));
  ins.push({ tone: 'info', icon: '◷', text: `Jam tersibuk 4 minggu terakhir: ${DOWL[hm.best[0]]} pukul ${String(hm.best[1]).padStart(2, '0')}:00.` });
  if (a.canc) {
    const rc = new Map();
    for (const o of thisW) if (o.s === 2) rc.set(o.r, (rc.get(o.r) || 0) + 1);
    const top = [...rc].sort((x, y) => y[1] - x[1])[0];
    ins.push({ tone: 'warm', icon: '✕', text: `${fInt(a.canc)} pesanan batal minggu ini; terbanyak karena “${reasonLabel(DATA.dict.reason[top[0]])}”.` });
  } else ins.push({ tone: 'good', icon: '✓', text: 'Tidak ada pesanan batal minggu ini.' });
  const fcc = change(F.fcSum, F.last7);
  if (fcc != null) ins.push({ tone: 'info', icon: '→', text: `Minggu depan diperkirakan ±${fInt(F.fcSum)} pesanan (${fcc >= 0 ? '+' : ''}${fDec(fcc)}%).` });

  const insight = card('', head('Insight minggu ini'),
    h('ul', { class: 'insights' }, ins.map((i) => h('li', null, h('span', { class: 'ic ' + i.tone, 'aria-hidden': 'true' }, i.icon), h('span', null, i.text)))));

  page.appendChild(h('div', { class: 'stack two' }, insight, fc, trend, brandCard, branchCard));
}

/* ================= Analytics ================= */
function periodRange() {
  const A = DATA.anchor;
  if (state.period === 'all') return [DATA.min, A];
  return [A - Number(state.period) + 1, A];
}

function renderAnalytics() {
  draws.length = 0;
  const page = $('#page-analytics');
  const keepScroll = window.scrollY;
  page.replaceChildren();
  const A = DATA.anchor;
  const [from, to] = periodRange();
  const len = to - from + 1;
  const rows = pick(DATA.orders, from, to, state.brand, state.branch);
  const prevRows = state.period === 'all' ? null : pick(DATA.orders, from - len, from - 1, state.brand, state.branch);
  const a = agg(rows);
  const b = prevRows ? agg(prevRows) : null;

  // Filter
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Periode' },
    [['7', '7 hari'], ['30', '30 hari'], ['90', '90 hari'], ['all', 'Semua']].map(([v, t]) =>
      h('button', { type: 'button', 'aria-pressed': String(state.period === v), onclick: () => { state.period = v; renderAnalytics(); } }, t)));
  const sel = (label, list, cur, on) => h('select', { 'aria-label': label, onchange: (e) => on(Number(e.target.value)) },
    h('option', { value: '-1' }, 'Semua ' + label.toLowerCase()),
    list.map((n, i) => [n, i]).sort((x, y) => x[0].localeCompare(y[0])).map(([n, i]) => {
      const o = h('option', { value: String(i) }, n);
      if (i === cur) o.selected = true;
      return o;
    }));
  page.appendChild(h('div', { class: 'filters' }, seg, h('div', { class: 'selects' },
    sel('Brand', DATA.dict.brand, state.brand, (v) => { state.brand = v; renderAnalytics(); }),
    sel('Cabang', DATA.dict.branch, state.branch, (v) => { state.branch = v; renderAnalytics(); }))));

  page.appendChild(h('p', { class: 'note', style: 'margin:0 2px 10px' },
    `${fDayY(from)} – ${fDayY(to)}` + (b ? ` · dibanding ${len} hari sebelumnya` : '')));

  const k = (cls, label, value, c, unit) => card(cls, h('div', { class: 'lbl' }, label), h('div', { class: 'big' }, value, unit ? h('small', null, unit) : null), c);
  const noCmp = () => null;
  page.appendChild(h('div', { class: 'grid' },
    k('g-green', 'Net sales', fRp(a.net), b ? chip(change(a.net, b.net)) : noCmp()),
    k('g-peach', 'Pesanan terkirim', fInt(a.orders), b ? chip(change(a.orders, b.orders)) : noCmp()),
    k('g-lilac', 'Rata-rata order', fRp(a.aov), b ? chip(change(a.aov, b.aov)) : noCmp()),
    k('', 'Diskon dari gross', fPct(a.discRate), b ? chip(a.discRate - b.discRate, { goodUp: false, unit: ' pt' }) : noCmp()),
    k('g-pink', 'Tingkat batal', fPct(a.cancelRate), b ? chip(a.cancelRate - b.cancelRate, { goodUp: false, unit: ' pt' }) : noCmp()),
    k('g-sky', 'Waktu persiapan', a.prep == null ? '—' : fDec(a.prep), b && a.prep != null && b.prep != null ? chip(change(a.prep, b.prep), { goodUp: false }) : noCmp(), 'menit')));

  if (!rows.length) {
    page.appendChild(card('', h('p', { class: 'note' }, 'Tidak ada pesanan untuk filter ini.')));
    finish();
    return;
  }

  /* ---- Demand ---- */
  page.appendChild(h('h2', { class: 'section-title', id: 'demand' }, 'Demand'));
  const trendHost = h('div', { class: 'chart' });
  let trendData;
  let trendTitle;
  if (len <= 31) {
    trendTitle = 'Net sales harian';
    trendData = [];
    for (let d = from; d <= to; d++) {
      const g = agg(rows.filter((o) => o.dn === d));
      trendData.push({ label: fDay(d), value: g.net, tip: `${DOW[dowOf(d)]}, ${fDay(d)}: ${fRp(g.net)} · ${fInt(g.orders)} pesanan` });
    }
  } else if (len <= 120) {
    trendTitle = 'Net sales per minggu';
    trendData = [];
    for (let e = to; e >= from; e -= 7) {
      const st = Math.max(from, e - 6);
      const g = agg(rows.filter((o) => o.dn >= st && o.dn <= e));
      trendData.unshift({ label: fDay(st), value: g.net, tip: `${fDay(st)} – ${fDay(e)}: ${fRp(g.net)} · ${fInt(g.orders)} pesanan` });
    }
  } else {
    trendTitle = 'Net sales per bulan';
    const m = new Map();
    for (const o of rows) {
      const d = dDate(o.dn);
      const key = d.getUTCFullYear() * 12 + d.getUTCMonth();
      if (!m.has(key)) m.set(key, []);
      m.get(key).push(o);
    }
    trendData = [...m].sort((x, y) => x[0] - y[0]).map(([key, rs]) => {
      const g = agg(rs);
      const lbl = MON[key % 12] + ' ' + String(Math.floor(key / 12)).slice(2);
      return { label: lbl, value: g.net, tip: `${lbl}: ${fRp(g.net)} · ${fInt(g.orders)} pesanan` };
    });
  }
  barChart(trendHost, trendData, { aria: trendTitle, fmt: fRp, showValues: true, minLabelGap: 46 });

  const hourHost = h('div', { class: 'chart' });
  const perHour = new Array(24).fill(0);
  for (const o of rows) if (o.s === 1) perHour[o.h]++;
  barChart(hourHost, perHour.map((v, i) => ({ label: String(i).padStart(2, '0'), value: v, tip: `${String(i).padStart(2, '0')}:00 – ${String(i).padStart(2, '0')}:59 · ${fInt(v)} pesanan` })), { aria: 'Pesanan per jam', height: 150, minLabelGap: 30 });

  const hm = heatmap(rows);
  page.appendChild(h('div', { class: 'stack two' },
    card('', head(trendTitle), trendHost),
    card('', head('Jam sibuk', `puncak ${DOWL[hm.best[0]]} ${String(hm.best[1]).padStart(2, '0')}:00`), hm.el),
    card('', head('Pesanan per jam'), hourHost),
    card('', head('Menu terlaris', 'porsi terjual'), (() => {
      const m = new Map();
      let tot = 0;
      for (const o of rows) if (o.s === 1) for (let i = 0; i < o.items.length; i += 2) { m.set(o.items[i], (m.get(o.items[i]) || 0) + o.items[i + 1]); tot += o.items[i + 1]; }
      return hbars([...m].sort((x, y) => y[1] - x[1]).slice(0, 10).map(([id, q]) => ({ label: DATA.dict.menu[id], value: q, text: `${fInt(q)} · ${fPct((q / tot) * 100)}` })));
    })())));

  /* ---- Brand & cabang ---- */
  page.appendChild(h('h2', { class: 'section-title', id: 'brand' }, 'Brand & cabang'));
  const prevBy = (key) => (prevRows ? groupBy(prevRows, key) : new Map());
  const summarize = (key, dict) => {
    const pb = prevBy(key);
    return [...groupBy(rows, key)].map(([id, rs]) => {
      const g = agg(rs);
      return { name: dict[id], orders: g.orders, net: g.net, aov: g.aov, disc: g.discRate, cancel: g.cancelRate, prep: g.prep, chg: prevRows ? change(g.net, agg(pb.get(id) || []).net) : null };
    }).sort((x, y) => y.net - x.net);
  };
  const tone = (v) => (v == null ? '' : v >= 0 ? 'good' : 'bad');
  const cols = (nameLabel) => [
    { key: 'name', label: nameLabel, name: true },
    { key: 'net', label: 'Net sales', num: true, fmt: fRp },
    { key: 'chg', label: 'Δ', num: true, fmt: (v) => (v >= 0 ? '+' : '') + fDec(v) + '%', tone },
    { key: 'orders', label: 'Pesanan', num: true, fmt: fInt },
    { key: 'aov', label: 'Rata-rata', num: true, fmt: fRp },
    { key: 'disc', label: 'Diskon', num: true, fmt: fPct },
    { key: 'cancel', label: 'Batal', num: true, fmt: fPct },
    { key: 'prep', label: 'Persiapan', num: true, fmt: (v) => fDec(v) + ' mnt' },
  ];
  page.appendChild(h('div', { class: 'stack' },
    card('', head('Per brand', b ? 'Δ = net sales vs periode sebelumnya' : null), table(cols('Brand'), summarize('b', DATA.dict.brand))),
    card('', head('Per cabang'), table(cols('Cabang'), summarize('br', DATA.dict.branch)))));

  /* ---- Prakiraan ---- */
  page.appendChild(h('h2', { class: 'section-title', id: 'forecast' }, 'Prakiraan 7 hari ke depan'));
  const F = buildForecast(pick(DATA.orders, A - 69, A, state.brand, state.branch));
  const fcHost = h('div', { class: 'chart' });
  const fcData = [];
  for (let i = 42; i < 70; i++) { const d = A - (69 - i); fcData.push({ label: fDay(d), value: F.total[i], tip: `${DOW[dowOf(d)]}, ${fDay(d)}: ${fInt(F.total[i])} pesanan` }); }
  F.fcTotal.forEach((v, j) => { const d = A + j + 1; fcData.push({ label: fDay(d), value: v, cls: 'fc', tip: `${DOW[dowOf(d)]}, ${fDay(d)}: ±${fInt(v)} pesanan (prakiraan)` }); });
  barChart(fcHost, fcData, { aria: 'Pesanan harian 28 hari terakhir dan prakiraan 7 hari', minLabelGap: 48 });

  page.appendChild(h('div', { class: 'stack two' },
    card('g-peach',
      head('Total pesanan harian', `${fDay(F.from)} – ${fDay(F.to)}`),
      h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:var(--bar)' }), 'Aktual'), h('span', null, h('i', { style: 'background:var(--bar-fc)' }), 'Prakiraan')),
      fcHost,
      h('p', { class: 'note' }, `Prakiraan 7 hari: ±${fInt(F.fcSum)} pesanan. Uji mundur minggu lalu: rata-rata meleset ${fPct(F.wapeTotal)} per hari (total) dan ${fPct(F.wapeMenu)} per menu per hari.`)),
    card('',
      head('Prakiraan per menu', 'porsi, 15 teratas'),
      F.menus.length
        ? table([
          { key: 'name', label: 'Menu', name: true },
          { key: 'last7', label: '7 hari lalu', num: true, fmt: fInt },
          { key: 'fc7', label: 'Prakiraan', num: true, fmt: (v) => '±' + fInt(v) },
          { key: 'chg', label: 'Δ', num: true, fmt: (v) => (v >= 0 ? '+' : '') + fDec(v) + '%', tone },
          { key: 'peak', label: 'Puncak' },
        ], F.menus.slice(0, 15))
        : h('p', { class: 'note' }, 'Belum cukup riwayat menu untuk filter ini.'))));

  /* ---- Kualitas ---- */
  page.appendChild(h('h2', { class: 'section-title', id: 'kualitas' }, 'Kualitas layanan'));
  const rc = new Map();
  for (const o of rows) if (o.s === 2) rc.set(o.r, (rc.get(o.r) || 0) + 1);
  const prov = [...groupBy(rows, 'p')].map(([id, rs]) => { const g = agg(rs); return { name: DATA.dict.provider[id], orders: g.orders, net: g.net, cancel: g.cancelRate }; }).sort((x, y) => y.net - x.net);
  page.appendChild(h('div', { class: 'stack two' },
    card('', head('Alasan batal', `${fInt(a.canc)} pesanan`),
      rc.size ? hbars([...rc].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([id, n]) => ({ label: reasonLabel(DATA.dict.reason[id]), value: n, text: fInt(n) }))) : h('p', { class: 'note' }, 'Tidak ada pembatalan pada filter ini.')),
    card('', head('Per platform'), table([
      { key: 'name', label: 'Platform', name: true },
      { key: 'orders', label: 'Pesanan', num: true, fmt: fInt },
      { key: 'net', label: 'Net sales', num: true, fmt: fRp },
      { key: 'cancel', label: 'Batal', num: true, fmt: fPct },
    ], prov))));

  page.appendChild(h('details', { class: 'def' }, h('summary', null, 'Definisi'),
    h('p', null, 'Pesanan terkirim dan net sales hanya menghitung status DELIVERED. Tingkat batal = pesanan batal ÷ (terkirim + batal). Diskon = kolom Discount ÷ Gross Order Value. Waktu persiapan hanya dari order yang mencatatnya. Hari terakhir yang belum lengkap tidak dihitung.'),
    h('p', null, 'Prakiraan: untuk tiap hari ke depan diambil rata-rata 4 hari yang sama di minggu-minggu sebelumnya, lalu dikali faktor tren 14 hari terakhir (diredam, dibatasi 0,7–1,3). Uji mundur membuat prakiraan minggu lalu dari data sebelumnya lalu membandingkannya dengan kenyataan.')));

  finish();
  function finish() {
    requestAnimationFrame(() => { runDraws(); window.scrollTo(0, keepScroll); });
  }
}

/* ================= router ================= */
function render() {
  draws.length = 0;
  const tab = location.hash === '#analytics' ? 'analytics' : 'overview';
  state.tab = tab;
  document.querySelectorAll('[data-tab]').forEach((a) => {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  $('#page-overview').hidden = tab !== 'overview';
  $('#page-analytics').hidden = tab !== 'analytics';
  $('#sub').textContent = tab === 'overview' ? 'Ringkasan performa ghost kitchen minggu ini.' : 'Analisis detail per periode, brand dan cabang.';
  if (tab === 'overview') { renderOverview(); requestAnimationFrame(runDraws); } else renderAnalytics();
}

let rt;
window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(runDraws, 150); });
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

/* ================= data terenkripsi ================= */
const PW_KEY = 'kabeh-dashboard-pw';
const b64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

async function decryptEnvelope(env, password) {
  const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: b64(env.salt), iterations: env.iter, hash: 'SHA-256' },
    km, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const gz = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(env.iv) }, key, b64(env.ct)); // gagal bila password salah
  const text = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(text);
}

function askPassword(message) {
  const gate = $('#gate');
  const form = $('#gate-form');
  const input = $('#gate-pw');
  const err = $('#gate-err');
  const go = $('#gate-go');
  gate.hidden = false;
  err.hidden = !message;
  err.textContent = message || '';
  go.disabled = false;
  go.textContent = 'Buka dashboard';
  input.value = '';
  input.focus();
  return new Promise((resolve) => {
    form.onsubmit = (ev) => {
      ev.preventDefault();
      go.disabled = true;
      go.textContent = 'Membuka…';
      resolve({ password: input.value, remember: $('#gate-remember').checked });
    };
  });
}

async function loadData() {
  let res = await fetch('data.enc.json', { cache: 'no-cache' });
  if (res.status === 404) {
    // pengembangan lokal: data tanpa enkripsi
    res = await fetch('data.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('data belum tersedia (HTTP ' + res.status + ')');
    return res.json();
  }
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const env = await res.json();
  if (!(crypto && crypto.subtle)) throw new Error('browser ini tidak mendukung dekripsi (perlu HTTPS)');
  let pw = localStorage.getItem(PW_KEY);
  let message = '';
  for (;;) {
    let remember = true;
    if (!pw) ({ password: pw, remember } = await askPassword(message));
    try {
      const data = await decryptEnvelope(env, pw);
      if (remember) localStorage.setItem(PW_KEY, pw);
      $('#gate').hidden = true;
      $('#lock').hidden = false;
      return data;
    } catch (e) {
      localStorage.removeItem(PW_KEY);
      pw = null;
      message = 'Password salah. Coba lagi.';
    }
  }
}

$('#lock').addEventListener('click', () => { localStorage.removeItem(PW_KEY); location.reload(); });

async function init() {
  $('#page-overview').replaceChildren(h('div', { class: 'grid' }, h('div', { class: 'skel wide' }), h('div', { class: 'skel' }), h('div', { class: 'skel' }), h('div', { class: 'skel' }), h('div', { class: 'skel' })));
  try {
    DATA = decode(await loadData());
  } catch (e) {
    $('#page-overview').replaceChildren();
    const err = $('#error');
    err.hidden = false;
    err.textContent = 'Data belum bisa dimuat (' + e.message + '). Coba muat ulang halaman, atau hubungi admin dashboard.';
    $('#sub').textContent = '';
    return;
  }
  const chipEl = $('#data-date');
  chipEl.hidden = false;
  chipEl.textContent = 'Data s/d ' + fDayY(DATA.anchor);
  chipEl.title = 'Diperbarui ' + new Date(DATA.generatedAt).toLocaleString('id-ID');
  render();
}
init();
