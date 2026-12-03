import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getSavedUser,
  hasValidToken,
  missingConfig,
  onTokenRenewed,
  prepareSignIn,
  renewOnTap,
  signIn,
  signOut,
} from './google.js';
import { findOrCreateSheet, forgetSheet, readAll, saveMoneyMonth, saveSnapshot, sheetUrl } from './sheets.js';
import { shape, thisMonth } from './money.js';
import { cachedPrices, loadPrices } from './prices.js';
import { isMarketDayIST, numbersHidden, setNumbersHidden, summarise, todayIST, valueHolding } from './calc.js';
import PortfolioView from './PortfolioView.jsx';
import WatchlistView from './WatchlistView.jsx';
import HistoryView from './HistoryView.jsx';
import MoneyView from './MoneyView.jsx';

const DATA_CACHE_KEY = 'portfolio.data';
const SNAPSHOT_KEY = 'portfolio.lastSnapshot';
const AUTO_REFRESH_MS = 3 * 60 * 1000;

function readCachedData() {
  try {
    return JSON.parse(localStorage.getItem(DATA_CACHE_KEY) || 'null');
  } catch {
    return null;
  }
}

export default function App() {
  const missing = missingConfig();
  const [user, setUser] = useState(getSavedUser);
  const [sheetId, setSheetId] = useState(null);
  const [data, setData] = useState(readCachedData);
  const [quotes, setQuotes] = useState(cachedPrices);
  const [tab, setTab] = useState('portfolio');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsSignIn, setNeedsSignIn] = useState(!hasValidToken());
  const [menuOpen, setMenuOpen] = useState(false);
  const [hide, setHide] = useState(numbersHidden);
  const toggleHide = () => {
    setNumbersHidden(!hide);
    setHide(!hide);
  };
  const loading = useRef(false);

  useEffect(() => {
    prepareSignIn();
    const stopRenew = renewOnTap();
    const stopListen = onTokenRenewed(() => setNeedsSignIn(false));
    return () => {
      stopRenew();
      stopListen();
    };
  }, []);

  const handleError = useCallback((err) => {
    if (err.needsSignIn) setNeedsSignIn(true);
    setError(err.message || String(err));
  }, []);

  // Loads rows and prices. `force` also refetches fund NAVs.
  const refresh = useCallback(
    async ({ force = false } = {}) => {
      if (loading.current || !hasValidToken()) return;
      loading.current = true;
      setBusy(true);
      setError('');
      try {
        const id = sheetId || (await findOrCreateSheet(getSavedUser()));
        if (!sheetId) setSheetId(id);
        const rows = await readAll(id);
        setData(rows);
        await maybeSaveMoneyMonth(id, rows).catch(() => {});
        localStorage.setItem(DATA_CACHE_KEY, JSON.stringify(rows));
        const q = await loadPrices(id, [...rows.holdings, ...rows.watchlist], { force });
        setQuotes(q);
        await maybeSnapshot(id, rows, q.prices).catch(() => {});
      } catch (err) {
        handleError(err);
      } finally {
        loading.current = false;
        setBusy(false);
      }
    },
    [sheetId, handleError],
  );

  // First load once signed in, then every few minutes while the app is on screen.
  useEffect(() => {
    if (!user || needsSignIn) return undefined;
    refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, AUTO_REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - (quotes?.at || 0) > 60000) refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, needsSignIn, sheetId]);

  async function onSignIn() {
    setError('');
    try {
      const u = await signIn();
      setUser(u);
      setNeedsSignIn(false);
    } catch (err) {
      setError(err.message);
    }
  }

  function onSignOut() {
    signOut();
    forgetSheet();
    localStorage.removeItem(DATA_CACHE_KEY);
    setUser(null);
    setSheetId(null);
    setData(null);
    setMenuOpen(false);
  }

  const prices = quotes?.prices || {};
  const holdings = useMemo(() => (data?.holdings || []).map((h) => valueHolding(h, prices)), [data, prices]);

  if (missing.length) {
    return (
      <div className="screen center">
        <Logo size={64} />
        <h1>Almost ready</h1>
        <p className="muted">
          The file <code>.env</code> needs <code>{missing.join(', ')}</code>. Copy it from the Farm Ledger folder.
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="screen center">
        <Logo size={96} className="splash-logo" />
        <h1 className="wordmark-big">AURELIS</h1>
        <p className="tagline">Every holding, one view.</p>
        <p className="muted narrow">
          Stocks, ETFs and mutual funds from all your brokers in one place. Everything is saved in a Google Sheet in
          your own Drive.
        </p>
        <button className="primary big" onClick={onSignIn}>
          Sign in with Google
        </button>
        {error && <p className="error">{error}</p>}
      </div>
    );
  }

  const context = { sheetId, data, prices, holdings, refresh, onError: handleError, busy };

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
        <div className="brand">
          <Logo size={34} />
          <div>
            <div className="wordmark">AURELIS</div>
            <div className="brand-sub">{quotes?.at ? `Prices ${ago(quotes.at)}` : 'Loading prices…'}</div>
          </div>
        </div>
        <div className="row">
          <button
            className={`icon ${hide ? 'eye-on' : ''}`}
            onClick={toggleHide}
            aria-pressed={hide}
            aria-label={hide ? 'Show numbers' : 'Hide numbers'}
            title={hide ? 'Show numbers' : 'Hide numbers'}
          >
            <EyeIcon off={hide} />
          </button>
          <button className="icon" onClick={() => refresh({ force: true })} disabled={busy} aria-label="Refresh prices">
            <span className={busy ? 'spin' : ''}>↻</span>
          </button>
          <div className="menu">
            <button className="icon" onClick={() => setMenuOpen((o) => !o)} aria-label="Menu" aria-expanded={menuOpen}>
              ⋮
            </button>
            {menuOpen && (
              <div className="menu-list" onClick={() => setMenuOpen(false)}>
                <div className="menu-note">{user.email}</div>
                {sheetId && (
                  <a href={sheetUrl(sheetId)} target="_blank" rel="noreferrer">
                    Open the Google Sheet
                  </a>
                )}
                <button onClick={onSignOut}>Sign out</button>
              </div>
            )}
          </div>
        </div>
        </div>
      </header>

      {(needsSignIn || error) && (
        <div className={`banner ${needsSignIn ? '' : 'warn'}`}>
          <span>{needsSignIn ? 'Sign-in expired. Showing the last saved numbers.' : error}</span>
          {needsSignIn ? (
            <button className="small" onClick={onSignIn}>
              Sign in
            </button>
          ) : (
            <button className="small ghost" onClick={() => setError('')} aria-label="Dismiss">
              ✕
            </button>
          )}
        </div>
      )}

      <main className="content">
        {!data ? (
          <div className="empty">
            {busy || !error ? (
              <>
                <span className="spin">↻</span> Setting up your sheet…
              </>
            ) : (
              <button onClick={() => refresh({ force: true })}>Try again</button>
            )}
          </div>
        ) : tab === 'portfolio' ? (
          <PortfolioView {...context} />
        ) : tab === 'watchlist' ? (
          <WatchlistView {...context} />
        ) : tab === 'money' ? (
          <MoneyView {...context} />
        ) : (
          <HistoryView {...context} />
        )}
      </main>

      <nav className="tabs" aria-label="Sections">
        <div className="tabs-inner">
        {[
          ['portfolio', 'Portfolio', '◔'],
          ['watchlist', 'Watchlist', '☆'],
          ['money', 'Money', '₹'],
          ['history', 'History', '∿'],
        ].map(([key, label, icon]) => (
          <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)} aria-current={tab === key}>
            <span aria-hidden="true">{icon}</span>
            {label}
          </button>
        ))}
        </div>
      </nav>
    </div>
  );
}

// Saves today's totals to the History tab, at most every 15 minutes per device,
// only on weekdays and only when every holding has a price.
async function maybeSnapshot(id, rows, prices) {
  if (!rows.holdings.length || !isMarketDayIST()) return;
  const last = Number(localStorage.getItem(SNAPSHOT_KEY) || 0);
  if (Date.now() - last < 15 * 60 * 1000) return;
  const valued = rows.holdings.map((h) => valueHolding(h, prices));
  const s = summarise(valued);
  if (s.missing) return;
  await saveSnapshot(id, {
    date: todayIST(),
    invested: Math.round(s.invested * 100) / 100,
    value: Math.round(s.value * 100) / 100,
    day_change: Math.round(s.dayChange * 100) / 100,
    stock_value: Math.round((s.byKind.stock || 0) * 100) / 100,
    etf_value: Math.round((s.byKind.etf || 0) * 100) / 100,
    mf_value: Math.round((s.byKind.mf || 0) * 100) / 100,
  });
  localStorage.setItem(SNAPSHOT_KEY, String(Date.now()));
}

// Keeps this month's row in the Money History tab up to date, writing only when
// the totals changed, so the row left behind is the month-end position.
async function maybeSaveMoneyMonth(id, rows) {
  const m = shape(rows.money || []);
  if (!m.have.length && !m.owe.length) return;
  const month = thisMonth();
  const saved = (rows.moneyHistory || []).find((r) => String(r.month) === month);
  const have = Math.round(m.haveTotal * 100) / 100;
  const owe = Math.round(m.oweTotal * 100) / 100;
  if (saved && Number(saved.have) === have && Number(saved.owe) === owe) return;
  await saveMoneyMonth(id, { month, have, owe });
  rows.moneyHistory = [...(rows.moneyHistory || []).filter((r) => String(r.month) !== month), { month, have, owe }];
}

function ago(t) {
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const d = new Date(t);
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

function EyeIcon({ off }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M4 4l16 16" />}
    </svg>
  );
}

export function Logo({ size = 32, className = '' }) {
  return (
    <img src={`${import.meta.env.BASE_URL}favicon.svg`} width={size} height={size} alt="" className={`logo ${className}`} />
  );
}
