// Everything the app keeps lives in one Google Sheet that the app creates in your
// Drive ("Aurelis"). Tabs:
//   Holdings  - what you own, one row per purchase lot, any broker
//   Watchlist - stocks/ETFs/funds you're following
//   History   - one row per trading day: invested vs value (for the chart)
//   Money     - money you have (banks, cash at home, FD/RD, lent, other) and debts you owe
//   Money History - one row per month: money you have vs debts (for the Money chart)
//   Prices    - GOOGLEFINANCE formulas the app adds; Google fills in the prices
//   _Meta     - app settings (don't edit)
import { getToken } from './google.js';

const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';

export const SHEET_TITLE = 'Aurelis';
export const TEMPLATE_NAME = 'portfolio-tracker';
export const SCHEMA_VERSION = 1;

export const TABS = {
  holdings: 'Holdings',
  watchlist: 'Watchlist',
  history: 'History',
  money: 'Money',
  moneyHistory: 'Money History',
  prices: 'Prices',
  meta: '_Meta',
};

export const HOLDING_HEADERS = [
  'id', 'kind', 'symbol', 'name', 'broker', 'units', 'buy_price', 'buy_date',
  'is_mtf', 'mtf_borrowed', 'mtf_rate', 'notes', 'created_at', 'updated_at', 'is_deleted',
];
export const WATCH_HEADERS = [
  'id', 'kind', 'symbol', 'name', 'added_date', 'added_price', 'target', 'stop_loss',
  'source', 'notes', 'created_at', 'updated_at', 'is_deleted',
];
export const HISTORY_HEADERS = [
  'date', 'invested', 'value', 'day_change', 'stock_value', 'etf_value', 'mf_value', 'updated_at',
];
export const PRICE_HEADERS = ['key', 'price', 'prev_close', 'name'];
// side: 'have' or 'owe'. kind (for 'have'): bank, cash, fd, lent, other.
export const MONEY_HEADERS = [
  'id', 'side', 'kind', 'name', 'note', 'amount', 'as_of', 'rate', 'maturity',
  'created_at', 'updated_at', 'is_deleted',
];
export const MONEY_HISTORY_HEADERS = ['month', 'have', 'owe', 'updated_at'];

const TAB_IDS = { Holdings: 101, Watchlist: 102, History: 103, Prices: 104, _Meta: 105, Money: 106, 'Money History': 107 };

// ---- Low-level calls --------------------------------------------------------

export function offlineError() {
  const err = new Error("You're offline. Showing the last prices saved on this device.");
  err.offline = true;
  return err;
}

async function call(url, { method = 'GET', body } = {}) {
  const token = getToken();
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw offlineError();
  }
  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.json()).error?.message || '';
    } catch {
      /* ignore */
    }
    const err = new Error(
      res.status === 401
        ? 'Your Google sign-in has expired. Tap Sign in to continue.'
        : res.status === 429
          ? 'Google is busy. Wait a minute and try again.'
          : res.status === 404
            ? "Your Aurelis sheet wasn't found. It may have been deleted."
            : detail || `Google returned an error (${res.status}).`,
    );
    err.status = res.status;
    err.needsSignIn = res.status === 401;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

const api = (id, path, opts) => call(`${SHEETS}/${id}${path}`, opts);
const range = (tab, cells) => encodeURIComponent(`'${tab}'!${cells}`);

export const sheetUrl = (id) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

const columnLetter = (index) => {
  let s = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

// ---- Finding or creating the sheet -----------------------------------------

const SHEET_ID_KEY = 'portfolio.sheetId';

// The app marks the sheet it creates with a private label, so on a new phone or
// PC it finds the same sheet again after sign-in.
export async function findOrCreateSheet(user) {
  const remembered = localStorage.getItem(SHEET_ID_KEY);
  if (remembered) {
    try {
      const meta = await readMeta(remembered);
      if (meta.template === TEMPLATE_NAME) {
        await renameIfOld(remembered);
        await setUpSheet(remembered); // adds tabs that newer versions of the app need
        return remembered;
      }
    } catch (err) {
      if (err.offline || err.needsSignIn) throw err;
    }
    localStorage.removeItem(SHEET_ID_KEY);
  }

  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false and " +
      "appProperties has { key='app' and value='portfolio-tracker' }",
  );
  const found = await call(`${DRIVE}?q=${q}&orderBy=createdTime&fields=files(id,name)&pageSize=5`);
  let id = found.files?.[0]?.id;
  if (id) await renameIfOld(id);

  if (!id) {
    const created = await call(DRIVE, {
      method: 'POST',
      body: {
        name: SHEET_TITLE,
        mimeType: 'application/vnd.google-apps.spreadsheet',
        appProperties: { app: 'portfolio-tracker' },
      },
    });
    id = created.id;
  }
  // Also finishes a sheet whose setup was interrupted earlier.
  await setUpSheet(id, user);
  localStorage.setItem(SHEET_ID_KEY, id);
  return id;
}

// Sheets made before the app was named Aurelis get the new name too (once per device).
async function renameIfOld(id) {
  if (localStorage.getItem('portfolio.renamed') === id) return;
  try {
    const file = await call(`${DRIVE}/${id}?fields=name`);
    if (file.name === 'Portfolio Tracker') await call(`${DRIVE}/${id}`, { method: 'PATCH', body: { name: SHEET_TITLE } });
    localStorage.setItem('portfolio.renamed', id);
  } catch {
    /* not important enough to stop the app */
  }
}

export function forgetSheet() {
  localStorage.removeItem(SHEET_ID_KEY);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Adds whichever of the app's tabs are missing. Safe to run again: tabs that
// already exist (and their rows) are left alone.
async function setUpSheet(id, user) {
  // A brand-new file can take a moment before the Sheets side can open it.
  let info;
  for (let attempt = 0; ; attempt++) {
    try {
      info = await api(id, '?fields=sheets.properties(sheetId,title)');
      break;
    } catch (err) {
      if (attempt >= 4 || err.offline || err.needsSignIn) throw err;
      await wait(1500);
    }
  }
  const present = new Map(info.sheets.map((s) => [s.properties.title, s.properties.sheetId]));
  const allOrder = [TABS.holdings, TABS.watchlist, TABS.history, TABS.money, TABS.moneyHistory, TABS.prices, TABS.meta];
  const order = allOrder.filter((t) => !present.has(t));
  if (!order.length) return;
  // Google's default empty tab ("Sheet1"), removed once ours exist.
  const existing = [...present.entries()].filter(([title]) => /^(Sheet|Blad|Feuille)\d+$/.test(title)).map(([, sheetId]) => sheetId);

  // Indian number/date style and IST. Nice to have, so a failure here doesn't stop setup.
  await api(id, ':batchUpdate', {
    method: 'POST',
    body: {
      requests: [
        {
          updateSpreadsheetProperties: {
            properties: { locale: 'en_IN', timeZone: 'Asia/Kolkata' },
            fields: 'locale,timeZone',
          },
        },
      ],
    },
  }).catch(() => {});
  const headers = {
    [TABS.holdings]: HOLDING_HEADERS,
    [TABS.watchlist]: WATCH_HEADERS,
    [TABS.history]: HISTORY_HEADERS,
    [TABS.money]: MONEY_HEADERS,
    [TABS.moneyHistory]: MONEY_HISTORY_HEADERS,
    [TABS.prices]: PRICE_HEADERS,
    [TABS.meta]: ['key', 'value'],
  };

  await api(id, ':batchUpdate', {
    method: 'POST',
    body: {
      requests: [
        ...order.map((title) => ({
          addSheet: {
            properties: {
              sheetId: TAB_IDS[title],
              title,
              index: Math.min(allOrder.indexOf(title), present.size),
              gridProperties: { frozenRowCount: 1 },
              tabColor: title === TABS.meta || title === TABS.prices ? { red: 0.6, green: 0.6, blue: 0.6 } : undefined,
            },
          },
        })),
        ...existing.map((sheetId) => ({ deleteSheet: { sheetId } })),
        ...order.map((title) => ({
          repeatCell: {
            range: { sheetId: TAB_IDS[title], startRowIndex: 0, endRowIndex: 1 },
            cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 0.9, green: 0.95, blue: 0.93 } } },
            fields: 'userEnteredFormat(textFormat,backgroundColor)',
          },
        })),
      ],
    },
  });

  await api(id, '/values:batchUpdate', {
    method: 'POST',
    body: {
      valueInputOption: 'RAW',
      data: [
        ...order
          .filter((t) => t !== TABS.meta)
          .map((t) => ({ range: `'${t}'!A1`, values: [headers[t]] })),
        ...(present.has(TABS.meta) ? [] : [{
          range: `'${TABS.meta}'!A1`,
          values: [
            ['key', 'value'],
            ['template', TEMPLATE_NAME],
            ['schema_version', SCHEMA_VERSION],
            ['created_at', new Date().toISOString()],
            ['created_by', user?.email || ''],
          ],
        }]),
      ],
    },
  });
}

export async function readMeta(id) {
  const data = await api(id, `/values/${range(TABS.meta, 'A2:B')}`);
  return Object.fromEntries((data.values || []).map(([k, v]) => [k, v]));
}

// ---- Rows -------------------------------------------------------------------

const toRow = (headers, record) => headers.map((h) => (record[h] === undefined || record[h] === null ? '' : record[h]));

async function readRecords(id, tab) {
  const data = await api(id, `/values/${range(tab, 'A1:Z')}?valueRenderOption=UNFORMATTED_VALUE`);
  const [headers = [], ...rows] = data.values || [];
  return rows.map((row) => Object.fromEntries(headers.map((h, i) => [String(h).trim(), row[i] ?? ''])));
}

const isDeleted = (r) => String(r.is_deleted).toUpperCase() === 'TRUE';

// Holdings, watchlist, history and money in one request.
export async function readAll(id) {
  const ranges = [TABS.holdings, TABS.watchlist, TABS.history, TABS.money, TABS.moneyHistory]
    .map((t) => `ranges=${range(t, 'A1:Z')}`)
    .join('&');
  const data = await api(id, `/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE`);
  const [holdings, watchlist, history, money, moneyHistory] = data.valueRanges.map((vr) => {
    const [headers = [], ...rows] = vr.values || [];
    return rows.map((row) => Object.fromEntries(headers.map((h, i) => [String(h).trim(), row[i] ?? ''])));
  });
  return {
    holdings: holdings.filter((r) => r.id && !isDeleted(r)),
    watchlist: watchlist.filter((r) => r.id && !isDeleted(r)),
    history: history.filter((r) => r.date),
    money: money.filter((r) => r.id && !isDeleted(r)),
    moneyHistory: moneyHistory.filter((r) => r.month),
  };
}

const HEADERS_OF = { [TABS.holdings]: HOLDING_HEADERS, [TABS.watchlist]: WATCH_HEADERS, [TABS.money]: MONEY_HEADERS };

export async function addRecord(id, tab, record) {
  const now = new Date().toISOString();
  const full = { ...record, id: record.id || newId(), created_at: now, updated_at: now, is_deleted: false };
  await api(id, `/values/${range(tab, 'A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    body: { values: [toRow(HEADERS_OF[tab], full)] },
  });
  return full;
}

// The row is looked up by id just before writing, in case rows were sorted in the sheet.
export async function updateRecord(id, tab, recordId, changes) {
  const headers = HEADERS_OF[tab];
  const ids = await api(id, `/values/${range(tab, 'A:A')}`);
  const index = (ids.values || []).findIndex((r, i) => i > 0 && String(r[0]) === String(recordId));
  if (index < 1) throw new Error("This item wasn't found in the sheet. Pull down to refresh.");
  const n = index + 1;
  const rowRange = range(tab, `A${n}:${columnLetter(headers.length - 1)}${n}`);
  const current = await api(id, `/values/${rowRange}?valueRenderOption=UNFORMATTED_VALUE`);
  const stored = Object.fromEntries(headers.map((h, i) => [h, current.values?.[0]?.[i] ?? '']));
  const record = { ...stored, ...changes, updated_at: new Date().toISOString() };
  await api(id, `/values/${rowRange}?valueInputOption=RAW`, { method: 'PUT', body: { values: [toRow(headers, record)] } });
  return record;
}

export const deleteRecord = (id, tab, recordId) => updateRecord(id, tab, recordId, { is_deleted: true });

// ---- Prices tab (GOOGLEFINANCE) ---------------------------------------------

// "RELIANCE" -> "NSE:RELIANCE". A code typed with its own exchange (BOM:500325) is kept.
export function equityKey(symbol) {
  const s = String(symbol || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!s) return '';
  return s.includes(':') ? s : `NSE:${s}`;
}

const safeKey = (key) => /^[A-Z0-9&._:-]+$/.test(key);

export async function readPrices(id) {
  const data = await api(id, `/values/${range(TABS.prices, 'A2:D')}?valueRenderOption=UNFORMATTED_VALUE`);
  const prices = {};
  for (const [key, price, prev, name] of data.values || []) {
    if (!key) continue;
    const loading = [price, prev].some((v) => String(v).toLowerCase().startsWith('loading'));
    prices[String(key).toUpperCase()] = {
      price: typeof price === 'number' ? price : null,
      prev: typeof prev === 'number' ? prev : null,
      name: typeof name === 'string' && !name.startsWith('#') ? name : '',
      loading,
    };
  }
  return prices;
}

// Adds a row of GOOGLEFINANCE formulas for every symbol that doesn't have one yet.
export async function ensurePriceRows(id, keys, known) {
  const have = known || (await readPrices(id));
  const missing = [...new Set(keys)].filter((k) => k && safeKey(k) && !have[k]);
  if (!missing.length) return false;
  const f = (k, attr) => `=IFERROR(GOOGLEFINANCE("${k}","${attr}"),"#N/A")`;
  await api(id, `/values/${range(TABS.prices, 'A1')}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    body: { values: missing.map((k) => [`'${k}`, f(k, 'price'), f(k, 'closeyest'), f(k, 'name')]) },
  });
  return true;
}

// ---- History tab ------------------------------------------------------------

// One row per day: written again during the day so the last visit's numbers stick.
export async function saveSnapshot(id, snap) {
  const col = await api(id, `/values/${range(TABS.history, 'A:A')}`);
  const index = (col.values || []).findIndex((r, i) => i > 0 && String(r[0]) === snap.date);
  const row = [toRow(HISTORY_HEADERS, { ...snap, updated_at: new Date().toISOString() })];
  if (index > 0) {
    const n = index + 1;
    await api(id, `/values/${range(TABS.history, `A${n}:H${n}`)}?valueInputOption=RAW`, { method: 'PUT', body: { values: row } });
  } else {
    await api(id, `/values/${range(TABS.history, 'A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
      method: 'POST',
      body: { values: row },
    });
  }
}

export function newId() {
  const time = Date.now().toString(36).toUpperCase().padStart(9, '0');
  const random = Array.from(crypto.getRandomValues(new Uint8Array(3)), (b) => b.toString(36).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `${time}${random}`;
}

// ---- Money History tab ------------------------------------------------------

// One row per month (YYYY-MM). Rewritten during the month, so the row keeps the
// month-end position: the last numbers seen before the month changed.
export async function saveMoneyMonth(id, snap) {
  const col = await api(id, `/values/${range(TABS.moneyHistory, 'A:A')}`);
  const index = (col.values || []).findIndex((r, i) => i > 0 && String(r[0]) === snap.month);
  const row = [toRow(MONEY_HISTORY_HEADERS, { ...snap, updated_at: new Date().toISOString() })];
  if (index > 0) {
    const n = index + 1;
    await api(id, `/values/${range(TABS.moneyHistory, `A${n}:D${n}`)}?valueInputOption=RAW`, { method: 'PUT', body: { values: row } });
  } else {
    await api(id, `/values/${range(TABS.moneyHistory, 'A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
      method: 'POST',
      body: { values: row },
    });
  }
}
