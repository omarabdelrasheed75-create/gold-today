'use strict';
const GOLD_URL = 'https://api.gold-api.com/price/XAU';
const SILVER_URL = 'https://api.gold-api.com/price/XAG';
const FX_URL = 'https://open.er-api.com/v6/latest/USD';
const OZ_G = 31.1034768;
const REFRESH_MS = 60000;
const CACHE_KEY = 'gold_v1_snapshot';

const $ = (id) => document.getElementById(id);
const fmt = (n, d = 0) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtTime = (iso) => {
  try {
    return new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Africa/Cairo' }).format(new Date(iso));
  } catch (e) { return ''; }
};

let cur = 'EGP';
let state = { usd: null, usdTime: null, xau: null, xag: null, egp: null, fxTime: null, fetchedAt: null, prev: null, stale: false };

function render() {
  const hasPrice = state.xau != null && state.egp != null;
  $('dot').className = 'dot ' + (hasPrice ? (state.stale ? 'stale' : 'live') : '');
  if (!hasPrice) {
    $('stamp').textContent = 'تعذّر جلب السعر';
    return;
  }
  const perGramUsd = state.xau / OZ_G;
  const karat = { '24': perGramUsd, '21': perGramUsd * 21 / 24, '18': perGramUsd * 18 / 24, pound: perGramUsd * 21 / 24 * 8 };

  $('ounce').textContent = fmt(state.xau, 2);
  $('ounceEgp').textContent = fmt(state.xau * state.egp) + ' جنيه';
  $('ounceTime').textContent = 'آخر تحديث للسعر: ' + fmtTime(state.usdTime || state.fetchedAt);
  $('egpRate').textContent = 'الدولار = ' + fmt(state.egp, 2) + ' جنيه';
  $('stamp').textContent = fmtTime(state.fetchedAt);

  for (const el of document.querySelectorAll('[data-k]')) {
    const k = el.dataset.k;
    const usd = karat[k];
    const val = cur === 'EGP' ? usd * state.egp : usd;
    const unit = cur === 'EGP' ? 'جنيه' : 'دولار';
    const dec = cur === 'EGP' ? 0 : 2;
    const txt = fmt(val, dec) + ' <small>' + unit + '</small>';
    if (el.dataset.last && el.dataset.last !== txt) {
      el.closest('.row').classList.remove('flash');
      void el.offsetWidth;
      el.closest('.row').classList.add('flash');
    }
    el.dataset.last = txt;
    el.innerHTML = txt;
  }

  if (state.xag != null) {
    const sg = state.xag / OZ_G;
    $('silverOz').innerHTML = (cur === 'EGP' ? fmt(state.xag * state.egp) + ' <small>جنيه</small>' : fmt(state.xag, 2) + ' <small>دولار</small>');
    $('silverG').innerHTML = (cur === 'EGP' ? fmt(sg * state.egp, 1) + ' <small>جنيه</small>' : fmt(sg, 3) + ' <small>دولار</small>');
  }

  const chgEl = $('ounceChg');
  if (state.prev != null && state.prev !== state.xau) {
    const d = state.xau - state.prev;
    chgEl.className = 'chg ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'flat');
    chgEl.textContent = (d > 0 ? '▲ +' : '▼ ') + fmt(d, 2) + ' منذ آخر تحديث';
  } else { chgEl.className = 'chg flat'; chgEl.textContent = ''; }

  $('footTime').textContent = 'آخر تحديث: ' + fmtTime(state.fetchedAt) + ' بتوقيت القاهرة';
  const banner = $('staleBanner');
  if (banner) {
    if (state.stale) banner.textContent = 'السعر ده آخر سعر محفوظ من ' + fmtTime(state.fetchedAt) + '، مش مباشر.';
    banner.classList.toggle('show', !!state.stale);
  }
}

function saveSnapshot() {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(state)); } catch (e) {}
}
function loadSnapshot() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return false;
    const s = JSON.parse(raw);
    if (s && s.xau != null && s.egp != null) {
      state = Object.assign({}, s, { stale: true, prev: s.prev });
      return true;
    }
  } catch (e) {}
  return false;
}

async function getJSON(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(url + ' -> ' + r.status);
  return r.json();
}

async function refresh() {
  try {
    const [gold, silver, fx] = await Promise.allSettled([getJSON(GOLD_URL), getJSON(SILVER_URL), getJSON(FX_URL)]);
    const g = gold.status === 'fulfilled' ? gold.value : null;
    const s = silver.status === 'fulfilled' ? silver.value : null;
    const f = fx.status === 'fulfilled' ? fx.value : null;
    if (!g || typeof g.price !== 'number') throw new Error('no gold price');
    if (state.xau != null && state.xau !== g.price) state.prev = state.xau;
    state.xau = g.price;
    state.usdTime = g.updatedAt || null;
    if (s && typeof s.price === 'number') state.xag = s.price;
    if (f && f.rates && typeof f.rates.EGP === 'number') { state.egp = f.rates.EGP; state.fxTime = f.time_last_update_utc; }
    if (state.egp == null) throw new Error('no fx rate');
    state.fetchedAt = new Date().toISOString();
    state.stale = false;
    saveSnapshot();
    render();
  } catch (err) {
    if (!loadSnapshot()) {
      $('dot').className = 'dot';
      $('stamp').textContent = 'مفيش اتصال';
      const n = $('note');
      if (n) n.textContent = 'مش قادرين نجيب السعر دلوقتي (مفيش اتصال بالإنترنت أو المصدر مش متاح). بنعرض آخر سعر محفوظ لو موجود، ومبنكتبش رقم من عندنا.';
      const b = $('staleBanner');
      if (b) { b.textContent = 'السعر مش مباشر — مفيش اتصال. جرّب تحديث الصفحة.'; b.classList.add('show'); }
      return;
    }
    render();
    $('dot').className = 'dot stale';
    $('stamp').textContent = 'آخر سعر محفوظ';
    const b = $('staleBanner');
    if (b) { b.textContent = 'السعر ده آخر سعر محفوظ من ' + fmtTime(state.fetchedAt) + '، مش مباشر.'; b.classList.add('show'); }
  }
}

document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    cur = btn.dataset.cur;
    document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('on', b === btn));
    render();
  });
});

const banner = document.createElement('div');
banner.className = 'stale-banner';
banner.id = 'staleBanner';
const main = document.querySelector('main');
main.insertBefore(banner, main.firstChild);

if (loadSnapshot()) render();
refresh();
setInterval(refresh, REFRESH_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
