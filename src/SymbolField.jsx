import { useEffect, useState } from 'react';
import { fundNav, lookupEquity, searchFunds } from './prices.js';
import { money } from './calc.js';

// Choosing what to track. Stocks/ETFs: type the NSE symbol and tap Check.
// Mutual funds: type part of the fund name and pick it from the list.
// Calls onPick({symbol, name, price}) once it's confirmed.
export default function SymbolField({ kind, sheetId, value, onPick, disabled }) {
  const [text, setText] = useState(value?.symbol && kind !== 'mf' ? value.symbol : '');
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('');
  const [checking, setChecking] = useState(false);

  // Fund search as you type (after a short pause).
  useEffect(() => {
    if (kind !== 'mf' || disabled) return undefined;
    if (text.trim().length < 3) {
      setResults([]);
      return undefined;
    }
    const t = setTimeout(() => {
      searchFunds(text)
        .then((r) => {
          setResults(r);
          setStatus(r.length ? '' : 'No funds match. Try fewer words, e.g. "parag flexi".');
        })
        .catch((e) => setStatus(e.message));
    }, 400);
    return () => clearTimeout(t);
  }, [text, kind, disabled]);

  async function checkEquity() {
    if (!text.trim()) return;
    setChecking(true);
    setStatus('Asking Google Finance…');
    try {
      const q = await lookupEquity(sheetId, text);
      const symbol = q.key.startsWith('NSE:') ? q.key.slice(4) : q.key;
      setText(symbol);
      setStatus('');
      onPick({ symbol, name: q.name || symbol, price: q.price });
    } catch (e) {
      setStatus(e.message);
    } finally {
      setChecking(false);
    }
  }

  async function pickFund(f) {
    setResults([]);
    setChecking(true);
    setStatus('Getting the latest NAV…');
    try {
      const nav = await fundNav(f.code);
      setStatus('');
      onPick({ symbol: f.code, name: f.name, price: nav?.price ?? null });
    } catch (e) {
      onPick({ symbol: f.code, name: f.name, price: null });
      setStatus(e.message);
    } finally {
      setChecking(false);
    }
  }

  if (value?.symbol) {
    return (
      <div className="picked">
        <div>
          <div className="picked-name">{value.name}</div>
          <div className="muted small">
            {kind === 'mf' ? `Scheme ${value.symbol}` : `NSE: ${value.symbol}`}
            {value.price ? ` · now ${money(value.price, 2)}` : ''}
          </div>
        </div>
        {!disabled && (
          <button type="button" className="small ghost" onClick={() => onPick(null)}>
            Change
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="stack tight">
      {kind === 'mf' ? (
        <input
          type="search"
          placeholder="Fund name, e.g. parag parikh flexi direct"
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoFocus
          aria-label="Search mutual funds"
        />
      ) : (
        <div className="row nowrap">
          <input
            placeholder={kind === 'etf' ? 'NSE symbol, e.g. NIFTYBEES' : 'NSE symbol, e.g. RELIANCE'}
            value={text}
            onChange={(e) => setText(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), checkEquity())}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            aria-label="NSE symbol"
          />
          <button type="button" onClick={checkEquity} disabled={checking || !text.trim()}>
            {checking ? '…' : 'Check'}
          </button>
        </div>
      )}
      {status && <p className="muted small">{status}</p>}
      {results.length > 0 && (
        <ul className="results">
          {results.map((f) => (
            <li key={f.code}>
              <button type="button" onClick={() => pickFund(f)}>
                {f.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
