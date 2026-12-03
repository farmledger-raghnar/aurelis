import { useState } from 'react';
import Modal, { Segmented } from './Modal.jsx';
import { TABS, addRecord, deleteRecord, updateRecord } from './sheets.js';
import { todayIST } from './calc.js';
import { HAVE_KINDS, isoOf } from './money.js';

// Add or edit one place where money is kept, or one debt.
export default function MoneyForm({ sheetId, item, startSide = 'have', onClose, onSaved }) {
  const editing = Boolean(item?.id);
  const [side, setSide] = useState(item?.side || startSide);
  const [form, setForm] = useState({
    kind: item?.kind && item.kind !== 'debt' ? item.kind : 'bank',
    name: item?.name || '',
    note: item?.note || '',
    amount: item?.amount ?? '',
    as_of: item?.as_of ? isoOf(item.as_of) : todayIST(),
    rate: item?.rate ?? '',
    maturity: item?.maturity ? isoOf(item.maturity) : '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const isFd = side === 'have' && form.kind === 'fd';
  const isLent = side === 'have' && form.kind === 'lent';
  const namePlaceholder =
    side === 'owe'
      ? 'e.g. Credit card, Gold loan, Borrowed from …'
      : { bank: 'e.g. SBI Savings', cash: 'e.g. Home locker, Wallet', fd: 'e.g. SBI FD', lent: "Person's name", other: 'e.g. Chit fund' }[form.kind];

  async function save(e) {
    e.preventDefault();
    setError('');
    if (!form.name.trim()) return setError(isLent ? 'Enter who you lent it to.' : 'Enter a name.');
    const amount = Number(String(form.amount).replace(/,/g, ''));
    if (!(amount >= 0) || form.amount === '') return setError('Enter the amount in ₹.');
    const record = {
      side,
      kind: side === 'owe' ? 'debt' : form.kind,
      name: form.name.trim(),
      note: form.note.trim(),
      amount,
      as_of: form.as_of,
      rate: isFd ? Number(form.rate) || '' : '',
      maturity: isFd ? form.maturity : '',
    };
    setSaving(true);
    try {
      if (editing) await updateRecord(sheetId, TABS.money, item.id, record);
      else await addRecord(sheetId, TABS.money, record);
      onSaved();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  async function remove() {
    const what = side === 'owe' ? 'this debt (cleared?)' : form.name || 'this entry';
    if (!window.confirm(`Remove ${what}? The row stays in the sheet, marked deleted.`)) return;
    setSaving(true);
    try {
      await deleteRecord(sheetId, TABS.money, item.id);
      onSaved();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title={editing ? (side === 'owe' ? 'Edit debt' : 'Edit money') : 'Add to Money'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <Segmented
          options={[
            ['have', 'Money I have'],
            ['owe', 'Debt I owe'],
          ]}
          value={side}
          onChange={setSide}
          disabled={editing}
        />

        {side === 'have' && (
          <div className="stack tight">
            <span className="field-label">Where is it?</span>
            <div className="chips wrap" role="radiogroup" aria-label="Where is it?">
              {HAVE_KINDS.map(([k, label]) => (
                <button
                  type="button"
                  key={k}
                  role="radio"
                  aria-checked={form.kind === k}
                  className={`chip ${form.kind === k ? 'on' : ''}`}
                  onClick={() => setForm((f) => ({ ...f, kind: k }))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <label>
          {isLent ? 'Lent to' : 'Name'}
          <input value={form.name} onChange={set('name')} placeholder={namePlaceholder} autoFocus={!editing} />
        </label>
        <label>
          Short note
          <input
            value={form.note}
            onChange={set('note')}
            placeholder={side === 'owe' ? 'e.g. Pay before 18 Dec, return after harvest' : 'Optional, e.g. emergency fund'}
          />
        </label>

        <div className="grid2">
          <label>
            {side === 'owe' ? 'Amount owed (₹)' : 'Amount (₹)'}
            <input type="number" inputMode="decimal" step="any" min="0" value={form.amount} onChange={set('amount')} />
          </label>
          <label>
            {isLent ? 'Lent on' : 'As on'}
            <input type="date" value={form.as_of} onChange={set('as_of')} max={todayIST()} />
          </label>
        </div>

        {isFd && (
          <div className="grid2">
            <label>
              Interest % a year
              <input type="number" inputMode="decimal" step="any" min="0" value={form.rate} onChange={set('rate')} placeholder="e.g. 7.1" />
            </label>
            <label>
              Matures on
              <input type="date" value={form.maturity} onChange={set('maturity')} />
            </label>
          </div>
        )}

        {editing && <p className="muted small">Changed the amount? Update the date too, so you know it's fresh.</p>}
        {error && <p className="error">{error}</p>}
        <div className="row spread">
          {editing ? (
            <button type="button" className="danger ghost" onClick={remove} disabled={saving}>
              {side === 'owe' ? 'Cleared / remove' : 'Remove'}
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
