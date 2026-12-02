import { useMemo, useState } from 'react';
import WatchForm from './WatchForm.jsx';
import { Chip } from './PortfolioView.jsx';
import { money, pct, tone, valueWatch } from './calc.js';

export default function WatchlistView({ sheetId, data, prices, refresh }) {
  const [editing, setEditing] = useState(null);
  const [source, setSource] = useState('all');
  const items = useMemo(() => data.watchlist.map((w) => valueWatch(w, prices)), [data, prices]);
  const sources = useMemo(() => [...new Set(items.map((w) => w.source).filter(Boolean))].sort(), [items]);
  const shown = items
    .filter((w) => source === 'all' || w.source === source)
    .sort((a, b) => Number(b.targetHit || b.stopHit) - Number(a.targetHit || a.stopHit) || (b.sincePct ?? -999) - (a.sincePct ?? -999));

  return (
    <div className="stack">
      {items.length === 0 ? (
        <div className="card empty-state">
          <h2>Your watchlist is empty</h2>
          <p className="muted">
            Track stocks, ETFs or funds you've been told about. Note who recommended it, a target and a stop-loss, and see
            how it has moved since you added it.
          </p>
          <button className="primary" onClick={() => setEditing({})}>
            + Add to watchlist
          </button>
        </div>
      ) : (
        <>
          {sources.length > 0 && (
            <div className="chips" role="group" aria-label="Recommended by">
              <Chip on={source === 'all'} onClick={() => setSource('all')}>Everyone</Chip>
              {sources.map((s) => (
                <Chip key={s} on={source === s} onClick={() => setSource(s)}>
                  {s}
                </Chip>
              ))}
            </div>
          )}
          <ul className="list">
            {shown.map((w) => (
              <li key={w.id}>
                <button className={`item ${w.targetHit ? 'hit' : w.stopHit ? 'stop' : ''}`} onClick={() => setEditing(w)}>
                  <div className="item-main">
                    <div className="item-title">
                      {w.displayName}
                      {w.targetHit && <span className="tag good">Target hit</span>}
                      {w.stopHit && <span className="tag bad">Below stop-loss</span>}
                    </div>
                    <div className="muted small">
                      {w.kind === 'mf' ? 'MF' : w.symbol}
                      {w.added ? ` · added at ${money(w.added, 2)}` : ''}
                      {w.added_date ? ` on ${fmtDate(w.added_date)}` : ''}
                      {w.source ? ` · ${w.source}` : ''}
                    </div>
                    {(w.target > 0 || w.stop > 0) && (
                      <div className="muted small">
                        {w.target > 0 && `Target ${money(w.target, 2)}`}
                        {w.target > 0 && w.toTargetPct !== null && !w.targetHit && ` (${pct(w.toTargetPct)} away)`}
                        {w.target > 0 && w.stop > 0 && ' · '}
                        {w.stop > 0 && `SL ${money(w.stop, 2)}`}
                      </div>
                    )}
                  </div>
                  <div className="item-nums">
                    <div className="num">{money(w.price, 2)}</div>
                    <div className="small">
                      Today <span className={tone(w.dayPct)}>{pct(w.dayPct)}</span>
                    </div>
                    {w.sincePct !== null && (
                      <div className="small">
                        Since added <span className={tone(w.sincePct)}>{pct(w.sincePct)}</span>
                      </div>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
          <button className="fab primary" onClick={() => setEditing({})}>
            + Add to watchlist
          </button>
        </>
      )}

      {editing && (
        <WatchForm
          sheetId={sheetId}
          item={editing}
          sources={sources}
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

export function fmtDate(s) {
  const d = new Date(`${String(s).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? String(s) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
}
