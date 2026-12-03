import { Field } from './ui.jsx';

export const EMPTY_OPTION = { title: '', where: '', date: '', time: '', cost: '', currency: 'USD', notes: '', link: '' };

/** The short form for one Council option. Only the option name is required. */
export default function CouncilOptionFields({ value, onChange, errors = {}, prefix = '', label = 'Option' }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  const err = (k) => errors[`${prefix}${k}`];
  return (
    <div className="option-fields">
      <Field label={label} required value={value.title} onChange={set('title')} error={err('title')} maxLength={120} placeholder="Thai at Sukho" />
      <div className="row">
        <Field label="Where" value={value.where} onChange={set('where')} error={err('where')} maxLength={200} />
        <Field label="Date" type="date" value={value.date} onChange={set('date')} error={err('date')} className="w-date" />
        <Field label="Time" type="time" value={value.time} onChange={set('time')} error={err('time')} className="w-sm" />
      </div>
      <div className="row">
        <Field label="Rough cost per person" value={value.cost} onChange={set('cost')} error={err('cost')} inputMode="decimal" className="w-sm" />
        <Field label="Currency" value={value.currency} onChange={(e) => onChange({ ...value, currency: e.target.value.toUpperCase() })} error={err('currency')} maxLength={3} className="w-xs" />
        <Field label="Link" type="url" value={value.link} onChange={set('link')} error={err('link')} placeholder="https://" />
      </div>
      <Field as="textarea" label="Notes" rows={2} value={value.notes} onChange={set('notes')} error={err('notes')} maxLength={1000} />
    </div>
  );
}

/** Drops empty optional values so the server sees clean input. */
export const cleanOption = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => String(v ?? '').trim() !== ''));
