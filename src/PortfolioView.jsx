import { useMemo, useState } from 'react';
import HoldingForm from './HoldingForm.jsx';
import { KIND_LABEL, money, pct, signedMoney, summarise, tone, units } from './calc.js';

const SORTS = {
  value: ['Value', (a, b) => (b.value ?? -1) - (a.value ?? -1)],
  day: ['Today %', (a, b) => (b.dayPct ?? -999) - (a.dayPct ?? -999)],
  pnl: ['Total P&L %', (a, b) => (b.pnlPct ?? -999) - (a.pnlPct ?? -999)],
  name: ['Name', (a, b) => a.displayName.localeCompare(b.displayName)],
};

// Lots of the same stock at different brokers, added together.
function combine(rows) {
  const groups = new Map();
  for (const r of rows) {
    const key = `${r.kind}:${r.symbol}`;
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { ...r, brokers: [r.broker], lots: 1 });
      continue;
    }
    g.units += r.units;
    g.invested += r.invested;
    g.interest += r.interest;
    g.value = g.value === null || r.value === null ? null : g.value + r.value;
    g.dayChange = g.dayChange === null || r.dayChange === null ? null : g.dayChange + r.dayChange;
    g.pnl = g.pnl === null || r.pnl === null ? null : g.pnl + r.pnl;
    g.isMtf ||= r.isMtf;
    if (!g.brokers.includes(r.broker)) g.brokers.push(r.broker);
    g.lots += 1;
  }
  return [...groups.values()].map((g) => ({
    ...g,
    buyPrice: g.units ? g.invested / g.units : 0,
    pnlPct: g.pnl === null || !g.invested ? null : (g.pnl / g.invested) * 100,
    broker: g.brokers.join(', '),
  }));
}

export default function PortfolioView({ sheetId, holdings, refresh }) {
  const [broker, setBroker] = useState('all');
  const [kind, setKind] = useState('all');
  const [sort, setSort] = useState('value');
  const [combined, setCombined] = useState(() => localStorage.getItem('portfolio.combine') === '1');
  const [editing, setEditing] = useState(null); // null | {} (new) | holding

  const brokers = useMemo(() => [...new Set(holdings.map((h) => h.broker).filter(Boolean))].sort(), [holdings]);
  const kinds = useMemo(() => [...new Set(holdings.map((h) => h.kind))], [holdings]);

  const filtered = holdings.filter((h) => (broker === 'all' || h.broker === broker) && (kind === 'all' || h.kind === kind));
  const summary = summarise(filtered);
  const list = (combined ? combine(filtered) : filtered).sort(SORTS[sort][1]);

  const byBroker = useMemo(() => {
    const m = {};
    for (const h of holdings) if (h.value !== null) m[h.broker] = (m[h.broker] || 0) + h.value;
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [holdings]);

  function toggleCombined() {
    localStorage.setItem('portfolio.combine', combined ? '0' : '1');
    setCombined(!combined);
  }

  return (
    <div className="stack">
      <section className="card summary" aria-label="Summary">
        <div className="muted small">{broker === 'all' && kind === 'all' ? 'Current value' : `Current value · ${[broker !== 'all' && broker, kind !== 'all' && KIND_LABEL[kind]].filter(Boolean).join(' · ')}`}</div>
        <div className="big-number">{money(summary.value)}</div>
        <div className="summary-grid">
          <Stat label="Today" value={signedMoney(summary.dayChange)} sub={pct(summary.dayPct)} t={tone(summary.dayChange)} />
          <Stat label="Total P&L" value={signedMoney(summary.pnl)} sub={pct(summary.pnlPct)} t={tone(summary.pnl)} />
          <Stat label="Invested" value={money(summary.invested)} sub={`${summary.count} holding${summary.count === 1 ? '' : 's'}`} />
        </div>
        {summary.interest > 0 && <p className="muted small">P&L is after {money(summary.interest)} MTF interest so far.</p>}
        {summary.missing > 0 && (
          <p className="muted small">
            {summary.missing} holding{summary.missing === 1 ? ' has' : 's have'} no price yet, so {summary.missing === 1 ? "it isn't" : "they aren't"} in the value.
          </p>
        )}
        {summary.value > 0 && <AllocationBar byKind={summary.byKind} total={summary.value} />}
      </section>

      {holdings.length === 0 ? (
        <div className="card empty-state">
          <h2>Add your first holding</h2>
          <p className="muted">
            Enter what you own at each broker: Angel One, Zerodha, Groww or any other. One row per stock per broker. If you
            bought the same stock twice at one broker, enter the total units and average price.
          </p>
          <button className="primary" onClick={() => setEditing({})}>
            + Add holding
          </button>
        </div>
      ) : (
        <>
          <div className="filters">
            <div className="chips" role="group" aria-label="Broker">
              <Chip on={broker === 'all'} onClick={() => setBroker('all')}>All brokers</Chip>
              {brokers.map((b) => (
                <Chip key={b} on={broker === b} onClick={() => setBroker(b)}>
                  {b}
                </Chip>
              ))}
            </div>
            {kinds.length > 1 && (
              <div className="chips" role="group" aria-label="Type">
                <Chip on={kind === 'all'} onClick={() => setKind('all')}>All types</Chip>
                {['stock', 'etf', 'mf']
                  .filter((k) => kinds.includes(k))
                  .map((k) => (
                    <Chip key={k} on={kind === k} onClick={() => setKind(k)}>
                      {KIND_LABEL[k]}s
                    </Chip>
                  ))}
              </div>
            )}
            <div className="row spread">
              <label className="check small">
                <input type="checkbox" checked={combined} onChange={toggleCombined} />
                Combine same stock across brokers
              </label>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
                {Object.entries(SORTS).map(([k, [label]]) => (
                  <option key={k} value={k}>
                    Sort: {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <ul className="list">
            {list.map((h) => (
              <li key={combined ? `${h.kind}:${h.symbol}` : h.id}>
                <button
                  className="item"
                  onClick={() => (combined && h.lots > 1 ? null : setEditing(holdings.find((x) => x.id === h.id)))}
                  aria-label={`${h.displayName}, ${combined && h.lots > 1 ? 'combined' : 'edit'}`}
                >
                  <div className="item-main">
                    <div className="item-title">
                      {h.displayName}
                      {h.isMtf && <span className="tag mtf">MTF</span>}
                    </div>
                    <div className="muted small">
                      {h.kind === 'mf' ? 'MF' : h.symbol} · {units(h.units)} × {money(h.buyPrice, 2)} · {h.broker}
                    </div>
                  </div>
                  <div className="item-nums">
                    <div className="num">{money(h.value)}</div>
                    <div className={`small ${tone(h.pnl)}`}>
                      {signedMoney(h.pnl)} ({pct(h.pnlPct)})
                    </div>
                    <div className="small muted">
                      {h.price === null ? 'no price' : `${money(h.price, 2)} `}
                      {h.dayPct !== null && <span className={tone(h.dayPct)}>{pct(h.dayPct)}</span>}
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
          {combined && <p className="muted small center-text">Turn off "Combine" to edit a single lot.</p>}

          {byBroker.length > 1 && broker === 'all' && (
            <section className="card">
              <h2>By broker</h2>
              <table className="mini">
                <tbody>
                  {byBroker.map(([b, v]) => (
                    <tr key={b}>
                      <td>{b}</td>
                      <td className="num">{money(v)}</td>
                      <td className="num muted">{((v / summary.value) * 100).toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}

      {holdings.length > 0 && (
        <button className="fab primary" onClick={() => setEditing({})}>
          + Add holding
        </button>
      )}

      {editing && (
        <HoldingForm
          sheetId={sheetId}
          holding={editing}
          brokers={brokers}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function Stat({ label, value, sub, t = '' }) {
  return (
    <div>
      <div className="muted small">{label}</div>
      <div className={`num ${t}`}>{value}</div>
      <div className={`small ${t || 'muted'}`}>{sub}</div>
    </div>
  );
}

export function Chip({ on, onClick, children }) {
  return (
    <button type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}

function AllocationBar({ byKind, total }) {
  const parts = ['stock', 'etf', 'mf'].filter((k) => byKind[k] > 0);
  return (
    <div className="alloc">
      <div className="alloc-bar" aria-hidden="true">
        {parts.map((k) => (
          <span key={k} className={`seg ${k}`} style={{ width: `${(byKind[k] / total) * 100}%` }} />
        ))}
      </div>
      <div className="alloc-legend">
        {parts.map((k) => (
          <span key={k}>
            <i className={`dot ${k}`} />
            {KIND_LABEL[k]}s {((byKind[k] / total) * 100).toFixed(0)}%
          </span>
        ))}
      </div>
    </div>
  );
}
