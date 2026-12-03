// Numbers for the Money tab.
import { todayIST } from './calc.js';

export const HAVE_KINDS = [
  ['bank', 'Bank account'],
  ['cash', 'Cash at home'],
  ['fd', 'FD / RD'],
  ['lent', 'Lent to someone'],
  ['other', 'Other'],
];
export const GROUP_LABEL = {
  bank: 'Bank accounts',
  cash: 'Cash at home',
  fd: 'Fixed deposits / RD',
  lent: 'Money I lent',
  other: 'Other',
};
export const SHORT_LABEL = { bank: 'Banks', cash: 'Home', fd: 'FD/RD', lent: 'Lent', other: 'Other' };

const STALE_DAYS = 30;

// Sheets gives back dates as text (what the app writes) or as day numbers (typed in the sheet).
export function isoOf(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (typeof v === 'number') return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

export const daysSince = (iso) => (iso ? Math.round((Date.parse(todayIST()) - Date.parse(iso)) / 86400000) : null);

export function shape(rows) {
  const items = rows.map((r) => {
    const asOf = isoOf(r.as_of);
    const age = daysSince(asOf);
    return {
      ...r,
      kind: r.side === 'owe' ? 'debt' : HAVE_KINDS.some(([k]) => k === r.kind) ? r.kind : 'other',
      amount: Number(r.amount) || 0,
      asOf,
      maturity: isoOf(r.maturity),
      age,
      // Lent money and debts don't go stale: the date is when it started.
      stale: r.side === 'have' && r.kind !== 'lent' && age !== null && age > STALE_DAYS,
    };
  });
  const have = items.filter((i) => i.side !== 'owe');
  const owe = items.filter((i) => i.side === 'owe');
  const sum = (list) => list.reduce((a, i) => a + i.amount, 0);
  const byKind = {};
  for (const i of have) byKind[i.kind] = (byKind[i.kind] || 0) + i.amount;
  return { have, owe, haveTotal: sum(have), oweTotal: sum(owe), byKind };
}

export const thisMonth = () => todayIST().slice(0, 7);

export function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' });
}
