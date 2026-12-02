import { useRef, useState } from 'react';
import { api, newKey } from '../api.js';
import { useAction, Field, AsyncButton, ErrorSummary, Empty } from './ui.jsx';
import { useGroup } from './GroupContext.jsx';
import { EXPENSE_CATEGORIES, fmtCents, fmtDate, todayStr } from '../format.js';

const LABELS = { title: 'Title', amount: 'Amount', currency: 'Currency', category: 'Category', payerId: 'Paid by', date: 'Date', notes: 'Notes' };

function ExpenseForm({ initial, onCancel, onSaved }) {
  const { groupId, members, me } = useGroup();
  const [f, setF] = useState(initial ?? { title: '', amount: '', currency: 'USD', category: 'other', payerId: me.id, date: todayStr(), notes: '' });
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [run, pending] = useAction();
  const key = useRef(newKey());
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const local = {};
    if (!f.title.trim()) local.title = 'Title is required.';
    if (!(Number(f.amount) > 0)) local.amount = 'Enter an amount greater than 0.';
    if (!/^[A-Za-z]{3}$/.test(f.currency.trim())) local.currency = 'Use a 3-letter code like USD.';
    if (!f.date) local.date = 'Choose a date.';
    if (Object.keys(local).length) { setErrors(local); setMsg('Some fields need attention.'); return; }
    setErrors({}); setMsg('');
    const body = { ...f, currency: f.currency.trim().toUpperCase() };
    const out = await run(
      () => (initial?.id ? api.patch(`/groups/${groupId}/expenses/${initial.id}`, body) : api.post(`/groups/${groupId}/expenses`, body, { key: key.current })),
      { success: initial?.id ? 'Expense updated.' : 'Expense added.', onError: (x) => { setErrors(x.fields); setMsg(x.message); } },
    );
    if (out) { key.current = newKey(); onSaved(); }
  };

  return (
    <form className="expense-form" onSubmit={submit} noValidate aria-label={initial?.id ? `Edit expense ${initial.title}` : 'Add an expense'}>
      <ErrorSummary message={msg} fields={errors} labels={LABELS} />
      <Field label="Title" required value={f.title} onChange={set('title')} error={errors.title} maxLength={120} />
      <div className="row">
        <Field label="Amount" required value={f.amount} onChange={set('amount')} error={errors.amount} inputMode="decimal" />
        <Field label="Currency" required value={f.currency} onChange={set('currency')} error={errors.currency} maxLength={3} className="w-sm" />
      </div>
      <div className="row">
        <Field as="select" label="Category" required value={f.category} onChange={set('category')} error={errors.category}>
          {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Field>
        <Field as="select" label="Paid by" required value={f.payerId} onChange={set('payerId')} error={errors.payerId}>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Field>
      </div>
      <Field label="Date" type="date" required value={f.date} onChange={set('date')} error={errors.date} />
      <Field as="textarea" label="Notes" rows={2} value={f.notes} onChange={set('notes')} error={errors.notes} maxLength={1000} />
      <div className="actions">
        <AsyncButton type="submit" pending={pending}>{initial?.id ? 'Save expense' : 'Add expense'}</AsyncButton>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/** Manual expense records only. No payments, splitting, or settling. */
export default function ExpensePanel({ expenses, subtotals, onChanged }) {
  const { groupId } = useGroup();
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [run, pending] = useAction();

  const remove = (e) => {
    if (!window.confirm(`Remove the expense "${e.title}"?`)) return;
    run(async () => { await api.del(`/groups/${groupId}/expenses/${e.id}`); await onChanged(); }, { success: 'Expense removed.' });
  };

  return (
    <section className="card panel expense-panel" aria-labelledby="exp-h">
      <div className="exp-side">
      <div className="section-head">
        <h2 id="exp-h" className="h-sm">Shared expenses</h2>
        {!adding && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setAdding(true); setEditingId(null); }}>Add expense</button>}
      </div>
      <div className="totals" aria-label="Group expense totals by currency">
        <p className="muted small">Group total</p>
        {subtotals.length
          ? <p className="total-line">{subtotals.map((s) => <span key={s.currency} className="total">{fmtCents(s.cents, s.currency)}</span>)}</p>
          : <p className="total-line"><span className="total">Nothing recorded</span></p>}
        {subtotals.length > 1 && <p className="muted small">Shown per currency. Nothing is converted.</p>}
      </div>
      {adding && <ExpenseForm onCancel={() => setAdding(false)} onSaved={async () => { setAdding(false); await onChanged(); }} />}
      </div>
      <div className="exp-list">
      {expenses.length ? (
        <ul className="expenses">
          {expenses.map((e) => (
            <li key={e.id} className="expense">
              {editingId === e.id ? (
                <ExpenseForm
                  initial={{ id: e.id, title: e.title, amount: String(e.amountCents / 100), currency: e.currency, category: e.category, payerId: e.payer.id, date: e.date, notes: e.notes }}
                  onCancel={() => setEditingId(null)}
                  onSaved={async () => { setEditingId(null); await onChanged(); }}
                />
              ) : (
                <>
                  <div className="expense-main">
                    <span className="expense-title">{e.title}</span>
                    <span className="expense-amt">{fmtCents(e.amountCents, e.currency)}</span>
                  </div>
                  <p className="muted small">{EXPENSE_CATEGORIES[e.category]} · paid by {e.payer.name} · {fmtDate(e.date, { year: 'numeric' })}</p>
                  {e.notes && <p className="small">{e.notes}</p>}
                  <div className="card-actions">
                    <button type="button" className="btn-link small" onClick={() => { setEditingId(e.id); setAdding(false); }}>Edit<span className="sr-only"> {e.title}</span></button>
                    <button type="button" className="btn-link small danger" disabled={pending} onClick={() => remove(e)}>Remove<span className="sr-only"> {e.title}</span></button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : <Empty title="No expenses yet">Record shared costs here. Nothing is charged or split automatically.</Empty>}
      </div>
    </section>
  );
}
