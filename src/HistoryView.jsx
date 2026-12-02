import { useMemo, useRef, useState } from 'react';
import { Chip } from './PortfolioView.jsx';
import { fmtDate } from './WatchlistView.jsx';
import { money, pct, shortMoney, signedMoney, tone } from './calc.js';

const RANGES = [
  ['1M', 31],
  ['3M', 92],
  ['6M', 183],
  ['1Y', 366],
  ['All', Infinity],
];

// Sheets may hand back a date as text (what the app writes) or as a day number
// (if it was typed into the sheet by hand).
function isoOf(v) {
  if (typeof v === 'number') return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

export default function HistoryView({ data }) {
  const [rangeKey, setRangeKey] = useState('3M');
  const [showTable, setShowTable] = useState(false);

  const all = useMemo(
    () =>
      data.history
        .map((r) => ({ date: isoOf(r.date), invested: Number(r.invested) || 0, value: Number(r.value) || 0, day: Number(r.day_change) || 0 }))
        .filter((r) => r.value > 0)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [data.history],
  );
  const days = RANGES.find(([k]) => k === rangeKey)[1];
  const cutoff = days === Infinity ? '' : new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const rows = all.filter((r) => r.date >= cutoff);

  if (all.length === 0) {
    return (
      <div className="card empty-state">
        <h2>No history yet</h2>
        <p className="muted">
          Each weekday you open the app, it saves that day's total value to the <b>History</b> tab of your sheet. After a
          few days you'll see your portfolio's ups and downs here.
        </p>
        <p className="muted small">Days you don't open the app are skipped, and the chart joins the days on either side.</p>
      </div>
    );
  }

  const first = rows[0];
  const last = rows[rows.length - 1];
  const change = rows.length > 1 ? last.value - last.invested - (first.value - first.invested) : 0;
  const best = rows.reduce((a, r) => (r.day > (a?.day ?? -Infinity) ? r : a), null);
  const worst = rows.reduce((a, r) => (r.day < (a?.day ?? Infinity) ? r : a), null);

  return (
    <div className="stack">
      <div className="chips" role="group" aria-label="Period">
        {RANGES.map(([k]) => (
          <Chip key={k} on={rangeKey === k} onClick={() => setRangeKey(k)}>
            {k}
          </Chip>
        ))}
      </div>

      <section className="card">
        <div className="summary-grid">
          <div>
            <div className="muted small">Value now</div>
            <div className="num">{money(last.value)}</div>
          </div>
          <div>
            <div className="muted small">P&L change in period</div>
            <div className={`num ${tone(change)}`}>{signedMoney(change)}</div>
            <div className="muted small">new money excluded</div>
          </div>
          <div>
            <div className="muted small">Days recorded</div>
            <div className="num">{rows.length}</div>
          </div>
        </div>
        {rows.length > 1 ? <Chart rows={rows} /> : <p className="muted small">One day recorded in this period. The chart needs two.</p>}
      </section>

      {rows.length > 1 && (
        <section className="card">
          <div className="summary-grid two">
            <div>
              <div className="muted small">Best day</div>
              <div className={`num ${tone(best.day)}`}>{signedMoney(best.day)}</div>
              <div className="muted small">{fmtDate(best.date)}</div>
            </div>
            <div>
              <div className="muted small">Worst day</div>
              <div className={`num ${tone(worst.day)}`}>{signedMoney(worst.day)}</div>
              <div className="muted small">{fmtDate(worst.date)}</div>
            </div>
          </div>
        </section>
      )}

      <button className="ghost" onClick={() => setShowTable((s) => !s)} aria-expanded={showTable}>
        {showTable ? 'Hide' : 'Show'} day-by-day table
      </button>
      {showTable && (
        <section className="card">
          <table className="mini full">
            <thead>
              <tr>
                <th>Date</th>
                <th className="num">Value</th>
                <th className="num">Day</th>
                <th className="num">P&L</th>
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map((r) => (
                <tr key={r.date}>
                  <td>{fmtDate(r.date)}</td>
                  <td className="num">{money(r.value)}</td>
                  <td className={`num ${tone(r.day)}`}>{signedMoney(r.day)}</td>
                  <td className={`num ${tone(r.value - r.invested)}`}>{pct(((r.value - r.invested) / r.invested) * 100)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

// Value vs money invested over time, one ₹ axis, crosshair + tooltip on hover/touch.
function Chart({ rows }) {
  const W = 640;
  const H = 260;
  const pad = { l: 58, r: 14, t: 14, b: 28 };
  const [hover, setHover] = useState(null);
  const svgRef = useRef(null);

  const vals = rows.flatMap((r) => [r.value, r.invested]);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const span = hi - lo || hi * 0.05 || 1;
  lo -= span * 0.08;
  hi += span * 0.08;
  const t0 = Date.parse(rows[0].date);
  const t1 = Date.parse(rows[rows.length - 1].date);
  const x = (d) => pad.l + ((Date.parse(d) - t0) / (t1 - t0 || 1)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const line = (key) => rows.map((r, i) => `${i ? 'L' : 'M'}${x(r.date).toFixed(1)},${y(r[key]).toFixed(1)}`).join('');
  const ticks = Array.from({ length: 4 }, (_, i) => lo + ((hi - lo) * (i + 0.5)) / 4);
  const xTicks = [rows[0], rows[Math.floor(rows.length / 2)], rows[rows.length - 1]];

  function onMove(e) {
    const box = svgRef.current.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    let nearest = 0;
    rows.forEach((r, i) => {
      if (Math.abs(x(r.date) - px) < Math.abs(x(rows[nearest].date) - px)) nearest = i;
    });
    setHover(nearest);
  }

  const h = hover === null ? null : rows[hover];
  const last = rows[rows.length - 1];

  return (
    <div className="chart">
      <div className="legend" aria-hidden="true">
        <span>
          <i className="swatch value" /> Value
        </span>
        <span>
          <i className="swatch invested" /> Invested
        </span>
      </div>
      <div className="chart-box">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Portfolio value from ${fmtDate(rows[0].date)} to ${fmtDate(last.date)}: ${money(rows[0].value)} to ${money(last.value)}`}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="grid" />
              <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="axis">
                {shortMoney(t)}
              </text>
            </g>
          ))}
          {xTicks.map((r, i) => (
            <text key={i} x={x(r.date)} y={H - 8} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'} className="axis">
              {fmtDate(r.date)}
            </text>
          ))}
          <path d={line('invested')} className="line invested" />
          <path d={line('value')} className="line value" />
          {h && (
            <g>
              <line x1={x(h.date)} x2={x(h.date)} y1={pad.t} y2={H - pad.b} className="crosshair" />
              <circle cx={x(h.date)} cy={y(h.invested)} r="4.5" className="dot invested" />
              <circle cx={x(h.date)} cy={y(h.value)} r="4.5" className="dot value" />
            </g>
          )}
        </svg>
        {h && (
          <div className="tooltip" style={{ left: `${Math.min(82, Math.max(18, (x(h.date) / W) * 100))}%` }}>
            <b>{fmtDate(h.date)}</b>
            <div>Value {money(h.value)}</div>
            <div>Invested {money(h.invested)}</div>
            <div>
              Day <span className={tone(h.day)}>{signedMoney(h.day)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
