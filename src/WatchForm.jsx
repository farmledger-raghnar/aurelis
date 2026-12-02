import { useState } from 'react';
import Modal, { Segmented } from './Modal.jsx';
import SymbolField from './SymbolField.jsx';
import { TABS, addRecord, deleteRecord, updateRecord } from './sheets.js';
import { todayIST } from './calc.js';

export default function WatchForm({ sheetId, item, sources, onClose, onSaved }) {
  const editing = Boolean(item?.id);
  const [kind, setKind] = useState(item?.kind || 'stock');
  const [pick, setPick] = useState(item?.symbol ? { symbol: String(item.symbol), name: item.name } : null);
  const [form, setForm] = useState({
    added_price: item?.added_price ?? '',
    added_date: item?.added_date || todayIST(),
    target: item?.target || '',
    stop_loss: item?.stop_loss || '',
    source: item?.source || '',
    notes: item?.notes || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save(e) {
    e.preventDefault();
    setError('');
    if (!pick) return setError(kind === 'mf' ? 'Pick the fund first.' : 'Enter the symbol and tap Check first.');
    const record = {
      kind,
      symbol: pick.symbol,
      name: pick.name,
      added_date: form.added_date,
      added_price: Number(form.added_price) || '',
      target: Number(form.target) || '',
      stop_loss: Number(form.stop_loss) || '',
      source: form.source.trim(),
      notes: form.notes.trim(),
    };
    setSaving(true);
    try {
      if (editing) await updateRecord(sheetId, TABS.watchlist, item.id, record);
      else await addRecord(sheetId, TABS.watchlist, record);
      onSaved();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Remove ${pick?.name || 'this'} from the watchlist?`)) return;
    setSaving(true);
    try {
      await deleteRecord(sheetId, TABS.watchlist, item.id);
      onSaved();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title={editing ? 'Edit watchlist item' : 'Add to watchlist'} onClose={onClose}>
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
          onPick={(p) => {
            setPick(p);
            if (p?.price && !editing) setForm((f) => ({ ...f, added_price: p.price }));
          }}
        />

        <div className="grid2">
          <label>
            Price when added (₹)
            <input type="number" inputMode="decimal" step="any" min="0" value={form.added_price} onChange={set('added_price')} />
          </label>
          <label>
            Date added
            <input type="date" value={form.added_date} onChange={set('added_date')} max={todayIST()} />
          </label>
        </div>
        <div className="grid2">
          <label>
            Target (₹)
            <input type="number" inputMode="decimal" step="any" min="0" value={form.target} onChange={set('target')} placeholder="Optional" />
          </label>
          <label>
            Stop-loss (₹)
            <input type="number" inputMode="decimal" step="any" min="0" value={form.stop_loss} onChange={set('stop_loss')} placeholder="Optional" />
          </label>
        </div>
        <label>
          Recommended by
          <input list="sources" value={form.source} onChange={set('source')} placeholder="e.g. a friend, a research report" />
          <datalist id="sources">
            {sources.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <label>
          Notes
          <input value={form.notes} onChange={set('notes')} placeholder="Why it's on the list" />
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
