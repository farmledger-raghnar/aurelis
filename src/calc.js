// Turning rows + prices into numbers for the screens.
import { priceKey } from './prices.js';

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const yes = (v) => v === true || String(v).toUpperCase() === 'TRUE';

export const KIND_LABEL = { stock: 'Stock', etf: 'ETF', mf: 'Mutual fund' };

export function todayIST() {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

export function isMarketDayIST() {
  const day = new Date(Date.now() + 5.5 * 3600 * 1000).getUTCDay();
  return day !== 0 && day !== 6;
}

// Margin interest builds up daily from the buy date: borrowed × rate% × days / 365.
export function mtfInterest(h, asOf = todayIST()) {
  if (!yes(h.is_mtf)) return 0;
  const borrowed = num(h.mtf_borrowed);
  const rate = num(h.mtf_rate);
  if (!borrowed || !rate || !h.buy_date) return 0;
  // A date typed straight into the sheet comes back as a day number.
  const bought =
    typeof h.buy_date === 'number' ? Date.UTC(1899, 11, 30) + h.buy_date * 86400000 : Date.parse(String(h.buy_date));
  if (Number.isNaN(bought)) return 0;
  const days = Math.max(0, (Date.parse(asOf) - bought) / 86400000);
  return (borrowed * rate * days) / 36500;
}

export function valueHolding(h, prices) {
  const q = prices?.[priceKey(h)] || {};
  const units = num(h.units);
  const invested = units * num(h.buy_price);
  const price = q.price ?? null;
  const value = price === null ? null : units * price;
  const dayChange = price !== null && q.prev ? units * (price - q.prev) : null;
  const interest = mtfInterest(h);
  const pnl = value === null ? null : value - invested - interest;
  return {
    ...h,
    isMtf: yes(h.is_mtf),
    units,
    buyPrice: num(h.buy_price),
    invested,
    price,
    prev: q.prev ?? null,
    navDate: q.date || '',
    value,
    dayChange,
    dayPct: price !== null && q.prev ? ((price - q.prev) / q.prev) * 100 : null,
    interest,
    pnl,
    pnlPct: pnl === null || !invested ? null : (pnl / invested) * 100,
    displayName: h.name || q.name || h.symbol,
  };
}

export function summarise(rows) {
  const priced = rows.filter((r) => r.value !== null);
  const sum = (list, f) => list.reduce((a, r) => a + (f(r) || 0), 0);
  const invested = sum(rows, (r) => r.invested);
  const pricedInvested = sum(priced, (r) => r.invested);
  const value = sum(priced, (r) => r.value);
  const interest = sum(rows, (r) => r.interest);
  const pnl = value - pricedInvested - sum(priced, (r) => r.interest);
  const dayChange = sum(rows, (r) => r.dayChange);
  const prevValue = value - dayChange;
  const byKind = {};
  for (const r of priced) byKind[r.kind] = (byKind[r.kind] || 0) + r.value;
  return {
    invested,
    value,
    pnl,
    pnlPct: pricedInvested ? (pnl / pricedInvested) * 100 : 0,
    dayChange,
    dayPct: prevValue ? (dayChange / prevValue) * 100 : 0,
    interest,
    missing: rows.length - priced.length,
    byKind,
    count: rows.length,
  };
}

export function valueWatch(w, prices) {
  const q = prices?.[priceKey(w)] || {};
  const price = q.price ?? null;
  const added = num(w.added_price);
  const target = num(w.target);
  const stop = num(w.stop_loss);
  return {
    ...w,
    price,
    displayName: w.name || q.name || w.symbol,
    dayPct: price !== null && q.prev ? ((price - q.prev) / q.prev) * 100 : null,
    sincePct: price !== null && added ? ((price - added) / added) * 100 : null,
    toTargetPct: price !== null && target ? ((target - price) / price) * 100 : null,
    targetHit: price !== null && target > 0 && price >= target,
    stopHit: price !== null && stop > 0 && price <= stop,
    added,
    target,
    stop,
  };
}

// ---- Formatting ----------------------------------------------------------------

const inr0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Hide numbers: when on, every ₹ amount and unit count shows as dots (for showing the app to someone).
// Percentages stay visible. The choice is remembered on this device.
const HIDE_KEY = 'portfolio.hideNumbers';
let hidden = (() => {
  try {
    return localStorage.getItem(HIDE_KEY) === '1';
  } catch {
    return false;
  }
})();
export const numbersHidden = () => hidden;
export function setNumbersHidden(on) {
  hidden = Boolean(on);
  try {
    localStorage.setItem(HIDE_KEY, hidden ? '1' : '0');
  } catch {
    /* private mode: just don't remember it */
  }
}
const MASK = '••••';

export const money = (n, dp = 0) =>
  n === null || n === undefined || Number.isNaN(n) ? '—' : hidden ? `₹${MASK}` : `₹${(dp ? inr2 : inr0).format(n)}`;
export const signedMoney = (n, dp = 0) =>
  n === null || n === undefined ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n), dp)}`;
export const pct = (n) => (n === null || n === undefined || Number.isNaN(n) ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)}%`);
export const units = (n) => (hidden ? '••' : new Intl.NumberFormat('en-IN', { maximumFractionDigits: 4 }).format(n));
export const tone = (n) => (n > 0 ? 'up' : n < 0 ? 'down' : 'flat');

// Short ₹ amounts for chart axes: ₹4.2L, ₹1.1Cr
export function shortMoney(n) {
  if (hidden) return `₹${MASK}`;
  const a = Math.abs(n);
  const s = a >= 1e7 ? `${(a / 1e7).toFixed(2)}Cr` : a >= 1e5 ? `${(a / 1e5).toFixed(1)}L` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}K` : a.toFixed(0);
  return `${n < 0 ? '−' : ''}₹${s}`;
}
