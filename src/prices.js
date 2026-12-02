// Prices: stocks and ETFs from the sheet's GOOGLEFINANCE formulas (about 15-20
// minutes delayed), mutual fund NAVs from mfapi.in (published once a day by AMFI).
import { ensurePriceRows, equityKey, readPrices } from './sheets.js';

const MF = 'https://api.mfapi.in/mf';
const MF_CACHE_KEY = 'portfolio.mfnav';
const MF_MAX_AGE = 2 * 60 * 60 * 1000; // NAVs change once a day; refetch at most every 2 hours
const PRICE_CACHE_KEY = 'portfolio.prices';

export const priceKey = (item) => (item.kind === 'mf' ? `MF:${item.symbol}` : equityKey(item.symbol));

// ---- Mutual funds -------------------------------------------------------------

function readMfCache() {
  try {
    return JSON.parse(localStorage.getItem(MF_CACHE_KEY) || '{}');
  } catch {
    return {};
  }
}

export async function searchFunds(text) {
  const q = text.trim();
  if (q.length < 3) return [];
  const res = await fetch(`${MF}/search?q=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Error('Fund search is not answering. Try again in a minute.');
  const list = await res.json();
  return list.slice(0, 40).map((f) => ({ code: String(f.schemeCode), name: f.schemeName }));
}

const isoDate = (d) => d.toISOString().slice(0, 10);
const fromDmy = (s) => {
  const [d, m, y] = s.split('-');
  return `${y}-${m}-${d}`;
};

async function fetchFund(code) {
  const end = new Date();
  const start = new Date(end.getTime() - 15 * 24 * 3600 * 1000);
  const res = await fetch(`${MF}/${encodeURIComponent(code)}?startDate=${isoDate(start)}&endDate=${isoDate(end)}`);
  if (!res.ok) throw new Error(`NAV for fund ${code} could not be loaded.`);
  const body = await res.json();
  const [latest, previous] = body.data || [];
  if (!latest) throw new Error(`No recent NAV found for fund ${code}.`);
  return {
    price: Number(latest.nav),
    prev: previous ? Number(previous.nav) : null,
    date: fromDmy(latest.date),
    name: body.meta?.scheme_name || '',
    at: Date.now(),
  };
}

export async function fundNavs(codes, { force = false } = {}) {
  const cache = readMfCache();
  const due = [...new Set(codes)].filter((c) => force || !cache[c] || Date.now() - cache[c].at > MF_MAX_AGE);
  const results = await Promise.allSettled(due.map((c) => fetchFund(c)));
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') cache[due[i]] = r.value;
  });
  localStorage.setItem(MF_CACHE_KEY, JSON.stringify(cache));
  return cache;
}

export const fundNav = async (code) => (await fundNavs([code], { force: true }))[code];

// ---- Everything together -------------------------------------------------------

export function cachedPrices() {
  try {
    return JSON.parse(localStorage.getItem(PRICE_CACHE_KEY) || 'null');
  } catch {
    return null;
  }
}

// Returns { prices: {key: {price, prev, name, date?}}, at }.
export async function loadPrices(sheetId, items, { force = false } = {}) {
  const equityKeys = items.filter((i) => i.kind !== 'mf').map(priceKey);
  const fundCodes = items.filter((i) => i.kind === 'mf').map((i) => String(i.symbol));

  const [sheetPrices, navs] = await Promise.all([
    (async () => {
      let p = await readPrices(sheetId);
      if (await ensurePriceRows(sheetId, equityKeys, p)) {
        await wait(2500); // new formulas need a moment on Google's side
        p = await readPrices(sheetId);
      }
      return p;
    })(),
    fundNavs(fundCodes, { force }).catch(() => readMfCache()),
  ]);

  const prices = { ...sheetPrices };
  for (const code of fundCodes) if (navs[code]) prices[`MF:${code}`] = navs[code];
  const result = { prices, at: Date.now() };
  localStorage.setItem(PRICE_CACHE_KEY, JSON.stringify(result));
  return result;
}

// Used by the add forms: confirms a symbol exists and shows its name and price.
export async function lookupEquity(sheetId, symbol) {
  const key = equityKey(symbol);
  if (!/^[A-Z0-9&._:-]+$/.test(key)) throw new Error('Use only the NSE code, e.g. RELIANCE or NIFTYBEES.');
  let p = await readPrices(sheetId);
  await ensurePriceRows(sheetId, [key], p);
  for (let attempt = 0; attempt < 8; attempt++) {
    p = await readPrices(sheetId);
    const q = p[key];
    if (q && !q.loading && q.price !== null) return { key, ...q };
    if (q && !q.loading && attempt >= 2) break;
    await wait(1200);
  }
  throw new Error(`Google Finance doesn't know "${key}". Check the NSE symbol (it's on the stock's NSE page or your broker app).`);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
