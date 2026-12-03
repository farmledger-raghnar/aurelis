import { useMemo, useState } from 'react';
import MoneyForm from './MoneyForm.jsx';
import { fmtDate } from './WatchlistView.jsx';
import { money, shortMoney } from './calc.js';
import { GROUP_LABEL, SHORT_LABEL, monthLabel, shape, thisMonth } from './money.js';

const ORDER = ['bank', 'cash', 'fd', 'lent', 'other'];

export default function MoneyView({ sheetId, data, refresh }) {
  const [editing, setEditing] = useState(null); // null | {side} (new) | item
  const [show, setShow] = useState('all'); // all | have | owe | left
  const pick = (v) => setShow((s) => (s === v ? 'all' : v));
  const m = useMemo(() => shape(data.money || []), [data.money]);
  const left = m.haveTotal - m.oweTotal;
  const places = m.have.length;

  const months = useMemo(() => {
    const map = new Map((data.moneyHistory || []).map((r) => [String(r.month), { have: Number(r.have) || 0, owe: Number(r.owe) || 0 }]));
    // This month always shows today's numbers, even before they're saved.
    if (m.have.length || m.owe.length) map.set(thisMonth(), { have: m.haveTotal, owe: m.oweTotal });
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([month, v]) => ({ month, ...v }));
  }, [data.moneyHistory, m]);

  const empty = !m.have.length && !m.owe.length;

  return (
    <div className="stack">
      {empty ? (
        <div className="card empty-state">
          <h2>Know what you have, and what you owe</h2>
          <p className="muted">
            List the money in your bank accounts, cash at home, FDs, money you've lent and anything else. Add your debts too,
            so you can see them and clear them. Investments stay on the Portfolio tab.
          </p>
          <div className="row">
            <button className="primary" onClick={() => setEditing({ side: 'have' })}>
              + Add money
            </button>
            <button className="danger" onClick={() => setEditing({ side: 'owe' })}>
              + Add debt
            </button>
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            className={`card summary tap ${show === 'have' ? 'on' : ''}`}
            aria-pressed={show === 'have'}
            onClick={() => pick('have')}
          >
            <div className="muted small">Money I have</div>
            <div className="big-number">{money(m.haveTotal)}</div>
            <div className="muted small">
              Across {places} place{places === 1 ? '' : 's'}
            </div>
            {m.haveTotal > 0 && (
              <div className="alloc">
                <div className="alloc-bar" aria-hidden="true">
                  {ORDER.filter((k) => m.byKind[k] > 0).map((k) => (
                    <span key={k} className={`seg k-${k}`} style={{ width: `${(m.byKind[k] / m.haveTotal) * 100}%` }} />
                  ))}
                </div>
                <div className="alloc-legend">
                  {ORDER.filter((k) => m.byKind[k] > 0).map((k) => (
                    <span key={k}>
                      <i className={`dot k-${k}`} />
                      {SHORT_LABEL[k]} {money(m.byKind[k])}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </button>

          <div className="grid2">
            <button
              type="button"
              className={`card compact tap ${show === 'owe' ? 'on' : ''}`}
              aria-pressed={show === 'owe'}
              onClick={() => pick('owe')}
            >
              <div className="muted small">Debts I owe</div>
              <div className={`mid-number ${m.oweTotal > 0 ? 'down' : ''}`}>{money(m.oweTotal)}</div>
              <div className="muted small">
                {m.owe.length ? `${m.owe.length} debt${m.owe.length === 1 ? '' : 's'} to clear` : 'No debts listed'}
              </div>
            </button>
            <button
              type="button"
              className={`card compact tap ${show === 'left' ? 'on' : ''}`}
              aria-pressed={show === 'left'}
              onClick={() => pick('left')}
            >
              <div className="muted small">Left after debts</div>
              <div className={`mid-number ${left < 0 ? 'down' : ''}`}>{left < 0 ? `−${money(-left)}` : money(left)}</div>
              <div className="muted small">Money I have − debts</div>
            </button>
          </div>

          {show !== 'all' && (
            <div className="showing">
              <span className="muted small">
                Showing {{ have: 'money I have', owe: 'debts I owe', left: 'how "left after debts" adds up' }[show]}
              </span>
              <button type="button" className="small ghost" onClick={() => setShow('all')}>
                Show all
              </button>
            </div>
          )}

          {show === 'left' && <LeftBreakdown m={m} left={left} />}

          {(show === 'all' || show === 'have') && m.have.length > 0 && (
            <>
              <div className="section-head">
                <h2>Where my money is</h2>
                <span className="num">{money(m.haveTotal)}</span>
              </div>
              {ORDER.filter((k) => m.have.some((i) => i.kind === k)).map((k) => (
                <div key={k} className="stack tight">
                  <div className="group-label">
                    <i className={`dot k-${k}`} />
                    {GROUP_LABEL[k]}
                  </div>
                  <ul className="list">
                    {m.have
                      .filter((i) => i.kind === k)
                      .sort((a, b) => b.amount - a.amount)
                      .map((i) => (
                        <li key={i.id}>
                          <MoneyRow item={i} onClick={() => setEditing(i)} />
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </>
          )}

          {(show === 'all' || show === 'owe') && (
          <>
          <div className="section-head">
            <h2>Debts to clear</h2>
            <span className={`num ${m.oweTotal > 0 ? 'down' : ''}`}>{money(m.oweTotal)}</span>
          </div>
          {m.owe.length ? (
            <ul className="list">
              {m.owe
                .sort((a, b) => b.amount - a.amount)
                .map((i) => (
                  <li key={i.id}>
                    <MoneyRow item={i} onClick={() => setEditing(i)} />
                  </li>
                ))}
            </ul>
          ) : (
            <p className="muted small">No debts listed. Tap "+ Debt" to add one.</p>
          )}
          </>
          )}

          {show === 'all' && months.length > 0 && <MonthChart months={months} />}
        </>
      )}

      {!empty && (
        <div className="fab-pair">
          <button className="danger fab-debt" onClick={() => setEditing({ side: 'owe' })}>
            + Debt
          </button>
          <button className="primary" onClick={() => setEditing({ side: 'have' })}>
            + Money
          </button>
        </div>
      )}

      {editing && (
        <MoneyForm
          sheetId={sheetId}
          item={editing.id ? editing : null}
          startSide={editing.side}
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

// Money I have, group by group, minus each debt, down to what's left.
function LeftBreakdown({ m, left }) {
  return (
    <section className="card breakdown" aria-label="How left after debts adds up">
      <table className="mini full">
        <tbody>
          {ORDER.filter((k) => m.byKind[k] > 0).map((k) => (
            <tr key={k}>
              <td>
                <i className={`dot k-${k}`} /> {GROUP_LABEL[k]}
              </td>
              <td className="num">{money(m.byKind[k])}</td>
            </tr>
          ))}
          <tr className="subtotal">
            <td>Money I have</td>
            <td className="num">{money(m.haveTotal)}</td>
          </tr>
          {[...m.owe]
            .sort((a, b) => b.amount - a.amount)
            .map((i) => (
              <tr key={i.id}>
                <td>{i.name}</td>
                <td className="num down">−{money(i.amount)}</td>
              </tr>
            ))}
          {!m.owe.length && (
            <tr>
              <td className="muted">No debts listed</td>
              <td className="num muted">{money(0)}</td>
            </tr>
          )}
          <tr className="total">
            <td>Left after debts</td>
            <td className={`num ${left < 0 ? 'down' : ''}`}>{left < 0 ? `−${money(-left)}` : money(left)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

function MoneyRow({ item: i, onClick }) {
  const owe = i.side === 'owe';
  const detail = [i.kind === 'fd' && i.rate ? `${i.rate}%` : '', i.kind === 'fd' && i.maturity ? `matures ${fmtDate(i.maturity)}` : '', i.note]
    .filter(Boolean)
    .join(' · ');
  const when = !i.asOf
    ? ''
    : owe
      ? `as on ${fmtDate(i.asOf)}`
      : i.kind === 'lent'
        ? `lent ${fmtDate(i.asOf)}`
        : i.age <= 0
          ? 'updated today'
          : `updated ${i.age} day${i.age === 1 ? '' : 's'} ago`;
  return (
    <button className={`item ${owe ? 'debt' : ''}`} onClick={onClick} aria-label={`${i.name}, ${money(i.amount)}, edit`}>
      <div className="item-main">
        <div className="item-title">{i.name}</div>
        {detail && <div className="muted small">{detail}</div>}
      </div>
      <div className="item-nums">
        <div className={`num ${owe ? 'down' : ''}`}>{money(i.amount)}</div>
        {when && <div className={`small ${i.stale ? 'stale' : 'muted'}`}>{i.stale ? `${when} · recheck` : when}</div>}
      </div>
    </button>
  );
}

// Month-end money vs debts, last 6 months. Tap a month for its numbers.
function MonthChart({ months }) {
  const [pick, setPick] = useState(months.length - 1);
  const max = Math.max(1, ...months.flatMap((x) => [x.have, x.owe]));
  const W = 320;
  const H = 150;
  const base = 124;
  const slot = W / months.length;
  const bw = Math.min(16, slot / 3.2);
  const h = (v) => (v / max) * (base - 12);
  const sel = months[Math.min(pick, months.length - 1)];
  const first = months[0];
  const last = months[months.length - 1];
  const debtChange = last.owe - first.owe;

  return (
    <section className="card">
      <div className="muted small">Month-end, last {months.length} month{months.length === 1 ? '' : 's'}</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="month-chart" role="img" aria-label="Money I have and debts at each month's end">
        <line x1="0" x2={W} y1={base} y2={base} className="baseline" />
        {months.map((x, i) => {
          const cx = slot * i + slot / 2;
          return (
            <g key={x.month} onClick={() => setPick(i)} className={i === pick ? 'picked' : ''} style={{ cursor: 'pointer' }}>
              <rect x={slot * i} y="0" width={slot} height={H} fill="transparent" />
              <rect x={cx - bw - 1.5} y={base - h(x.have)} width={bw} height={h(x.have)} rx="4" className="bar have" />
              <rect x={cx + 1.5} y={base - h(x.owe)} width={bw} height={h(x.owe)} rx="4" className="bar owe" />
              <text x={cx} y={H - 6} textAnchor="middle" className="axis">
                {monthLabel(x.month)}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="legend">
        <span>
          <i className="key have" /> Money I have
        </span>
        <span>
          <i className="key owe" /> Debts
        </span>
      </div>
      <p className="muted small month-pick">
        {monthLabel(sel.month)}: have {money(sel.have)} · debts {money(sel.owe)}
      </p>
      {months.length > 1 && debtChange !== 0 && (
        <p className="muted small">
          Debts {debtChange < 0 ? 'down' : 'up'} {shortMoney(Math.abs(debtChange))} since {monthLabel(first.month)}.
        </p>
      )}
      <p className="muted small">Saved automatically each month, from what you've entered.</p>
    </section>
  );
}
