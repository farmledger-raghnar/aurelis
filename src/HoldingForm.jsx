import { useState } from 'react';
import Modal, { Segmented } from './Modal.jsx';
import SymbolField from './SymbolField.jsx';
import { TABS, addRecord, deleteRecord, updateRecord } from './sheets.js';
import { money, todayIST } from './calc.js';

const COMMON_BROKERS = ['Angel One', 'Zerodha', 'Groww', 'Upstox', 'ICICI Direct', 'HDFC Securities', 'Kotak', 'Dhan'];

// Add or edit one holding (one purchase lot at one broker).
export default function HoldingForm({ sheetId, holding, brokers, onClose, onSaved }) {
  const editing = Boolean(holding?.id);
  const [kind, setKind] = useState(holding?.kind || 'stock');
  const [pick, setPick] = useState(holding?.symbol ? { symbol: String(holding.symbol), name: holding.name } : null);
  const [form, setForm] = useState({
    units: holding?.units ?? '',
    buy_price: holding?.buyPrice ?? holding?.buy_price ?? '',
    buy_date: holding?.buy_date || todayIST(),
    broker: holding?.broker || brokers[0] || '',
    is_mtf: Boolean(holding?.isMtf),
    mtf_borrowed: holding?.mtf_borrowed ?? '',
    mtf_rate: holding?.mtf_rate ?? '',
    notes: holding?.notes || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const total = Number(form.units) * Number(form.buy_price);
  const brokerOptions = [...new Set([...brokers, ...COMMON_BROKERS])];

  async function save(e) {
    e.preventDefault();
    setError('');
    if (!pick) return setError(kind === 'mf' ? 'Pick the fund first.' : 'Enter the symbol and tap Check first.');
    if (!(Number(form.units) > 0)) return setError('Enter how many units you hold.');
    if (!(Number(form.buy_price) > 0)) return setError('Enter the average buy price per unit.');
    if (!form.broker.trim()) return setError('Enter the broker (or platform) where you hold it.');
    if (form.is_mtf && !(Number(form.mtf_borrowed) > 0)) return setError('Enter how much was borrowed for the MTF position.');

    const record = {
      kind,
      symbol: pick.symbol,
      name: pick.name,
      broker: form.broker.trim(),
      units: Number(form.units),
      buy_price: Number(form.buy_price),
      buy_date: form.buy_date,
      is_mtf: form.is_mtf,
      mtf_borrowed: form.is_mtf ? Number(form.mtf_borrowed) : '',
      mtf_rate: form.is_mtf ? Number(form.mtf_rate) || 0 : '',
      notes: form.notes.trim(),
    };
    setSaving(true);
    try {
      if (editing) await updateRecord(sheetId, TABS.holdings, holding.id, record);
      else await addRecord(sheetId, TABS.holdings, record);
      onSaved();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Remove ${pick?.name || 'this holding'} (${form.broker}) from your portfolio? The row stays in the sheet, marked deleted.`)) return;
    setSaving(true);
    try {
      await deleteRecord(sheetId, TABS.holdings, holding.id);
      onSaved();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title={editing ? 'Edit holding' : 'Add holding'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <Segmented
          options={[
            ['stock', 'Stock'],
            ['etf', 'ETF'],
            ['mf', 'Mutual fund'],
          ]}
          value={kind}
          onChange={(k) => {
            setKind(k);
            setPick(null);
          }}
          disabled={editing}
        />
        <SymbolField
          key={kind}
          kind={kind}
          sheetId={sheetId}
          value={pick}
          disabled={editing}
          onPick={setPick}
        />

        <div className="grid2">
          <label>
            Units
            <input type="number" inputMode="decimal" step="any" min="0" value={form.units} onChange={set('units')} />
          </label>
          <label>
            Avg buy price (₹)
            <input type="number" inputMode="decimal" step="any" min="0" value={form.buy_price} onChange={set('buy_price')} />
          </label>
        </div>
        {total > 0 && <p className="muted small">Invested: {money(total, 2)}</p>}

        <div className="grid2">
          <label>
            Broker
            <input list="brokers" value={form.broker} onChange={set('broker')} placeholder="e.g. Zerodha" />
            <datalist id="brokers">
              {brokerOptions.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </label>
          <label>
            Buy date
            <input type="date" value={form.buy_date} onChange={set('buy_date')} max={todayIST()} />
          </label>
        </div>

        {kind !== 'mf' && (
          <label className="check">
            <input type="checkbox" checked={form.is_mtf} onChange={set('is_mtf')} />
            Bought with MTF (margin)
          </label>
        )}
        {form.is_mtf && kind !== 'mf' && (
          <div className="grid2">
            <label>
              Borrowed (₹)
              <input type="number" inputMode="decimal" step="any" min="0" value={form.mtf_borrowed} onChange={set('mtf_borrowed')} />
            </label>
            <label>
              Interest % a year
              <input type="number" inputMode="decimal" step="any" min="0" value={form.mtf_rate} onChange={set('mtf_rate')} placeholder="e.g. 14.99" />
            </label>
          </div>
        )}

        <label>
          Notes
          <input value={form.notes} onChange={set('notes')} placeholder="Optional" />
        </label>

        {error && <p className="error">{error}</p>}
        <div className="row spread">
          {editing ? (
            <button type="button" className="danger ghost" onClick={remove} disabled={saving}>
              Remove
            </button>
          ) : (
            <span />
          )}
          <button className="primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
