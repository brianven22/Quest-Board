import { Field } from './ui.jsx';

export const EMPTY_DETAILS = {
  trip: { destination: '', startDate: '', endDate: '', nights: '', activities: [], housing: '', housingUrl: '', gettingThere: '', itinerary: [], costs: [], links: [], notes: '' },
  outing: { place: '', address: '', date: '', time: '', duration: '', priceLevel: '', booking: '', bringOrOrder: '', costs: [], links: [], notes: '' },
  custom: { costs: [], links: [], notes: '' },
};


/** Normalize form state into the API shape: drop blank rows, cast numbers. */
export function toPayload(type, d) {
  const out = { ...d };
  const blank = (o) => Object.values(o).every((v) => String(v ?? '').trim() === '' || v === 'per_person' || v === 'USD');
  out.costs = (d.costs || []).filter((c) => !blank(c)).map((c) => ({ ...c, amount: c.amount === '' ? '' : Number(c.amount) }));
  out.links = (d.links || []).filter((l) => !blank(l));
  if (type === 'trip') {
    out.activities = d.activities.map((a) => a.trim()).filter(Boolean);
    out.itinerary = d.itinerary.filter((i) => !blank(i));
  }
  return out;
}

export function fromPitch(type, details) {
  const d = { ...EMPTY_DETAILS[type], ...details };
  for (const k of ['nights', 'priceLevel', 'startDate', 'endDate', 'date']) if (k in d && d[k] == null) d[k] = '';
  if ('nights' in d) d.nights = String(d.nights ?? '');
  if ('priceLevel' in d) d.priceLevel = String(d.priceLevel ?? '');
  d.costs = (d.costs || []).map((c) => ({ ...c, amount: String(c.amount) }));
  return d;
}

/** Generic repeating-row editor used for activities, itinerary, costs and links. */
export function ListEditor({ legend, items, onChange, blank, render, addLabel, hint }) {
  const add = () => onChange([...items, structuredClone(blank)]);
  const del = (i) => onChange(items.filter((_, j) => j !== i));
  const upd = (i, v) => onChange(items.map((x, j) => (j === i ? v : x)));
  return (
    <fieldset className="list-editor">
      <legend>{legend}</legend>
      {hint && <p className="hint">{hint}</p>}
      {items.map((it, i) => (
        <div key={i} className="list-row">
          {render(it, (v) => upd(i, v), i)}
          <button type="button" className="btn-link small danger" onClick={() => del(i)}>Remove<span className="sr-only"> {legend} item {i + 1}</span></button>
        </div>
      ))}
      <button type="button" className="btn btn-ghost btn-sm" onClick={add}>{addLabel}</button>
    </fieldset>
  );
}

export function CostsEditor({ d, set, errors }) {
  return (
    <ListEditor
      legend="Estimated costs"
      hint="Add line items like housing, flights, tickets. Each can have its own currency; nothing is converted."
      items={d.costs}
      onChange={(v) => set('costs', v)}
      blank={{ label: '', amount: '', currency: 'USD', basis: 'per_person' }}
      addLabel="+ Add a cost"
      render={(c, upd, i) => (
        <div className="row cost-row">
          <Field label="Item" value={c.label} onChange={(e) => upd({ ...c, label: e.target.value })} error={errors[`costs.${i}.label`]} maxLength={80} />
          <Field label="Amount" value={c.amount} onChange={(e) => upd({ ...c, amount: e.target.value })} error={errors[`costs.${i}.amount`]} inputMode="decimal" className="w-sm" />
          <Field label="Currency" value={c.currency} onChange={(e) => upd({ ...c, currency: e.target.value.toUpperCase() })} error={errors[`costs.${i}.currency`]} maxLength={3} className="w-xs" />
          <Field as="select" label="Basis" value={c.basis} onChange={(e) => upd({ ...c, basis: e.target.value })} className="w-sm">
            <option value="per_person">per person</option>
            <option value="total">total</option>
          </Field>
        </div>
      )}
    />
  );
}

export function LinksEditor({ d, set, errors }) {
  return (
    <ListEditor
      legend="Links"
      items={d.links}
      onChange={(v) => set('links', v)}
      blank={{ label: '', url: '' }}
      addLabel="+ Add a link"
      render={(l, upd, i) => (
        <div className="row">
          <Field label="Label" value={l.label} onChange={(e) => upd({ ...l, label: e.target.value })} maxLength={80} />
          <Field label="URL" type="url" value={l.url} onChange={(e) => upd({ ...l, url: e.target.value })} error={errors[`links.${i}.url`]} placeholder="https://" />
        </div>
      )}
    />
  );
}

/** Dates, activities, housing, travel and itinerary: the heart of a full trip plan. */
export function TripDetailFields({ d, set, bind, errors }) {
  return (
    <>
          <div className="row">
        <Field label="Start date" type="date" {...bind('startDate')} />
        <Field label="End date" type="date" min={d.startDate || undefined} {...bind('endDate')} />
        <Field label="Nights" inputMode="numeric" className="w-sm" {...bind('nights')} />
      </div>
      <ListEditor
        legend="Activities" items={d.activities} onChange={(v) => set('activities', v)} blank="" addLabel="+ Add an activity"
        render={(a, upd, i) => <Field label={`Activity ${i + 1}`} value={a} onChange={(e) => upd(e.target.value)} error={errors[`activities.${i}`]} maxLength={200} />}
      />
      <Field as="textarea" label="Housing" rows={2} {...bind('housing')} maxLength={1000} />
      <Field label="Housing link" type="url" placeholder="https://" {...bind('housingUrl')} />
      <Field as="textarea" label="Getting there" rows={2} {...bind('gettingThere')} maxLength={1000} />
      <ListEditor
        legend="Itinerary" items={d.itinerary} onChange={(v) => set('itinerary', v)} blank={{ label: '', plan: '' }} addLabel="+ Add a day"
        render={(it, upd, i) => (
          <div className="row">
            <Field label="Day" className="w-sm" value={it.label} onChange={(e) => upd({ ...it, label: e.target.value })} error={errors[`itinerary.${i}.label`]} placeholder={`Day ${i + 1}`} maxLength={60} />
            <Field label="Plan" value={it.plan} onChange={(e) => upd({ ...it, plan: e.target.value })} error={errors[`itinerary.${i}.plan`]} maxLength={1000} />
          </div>
        )}
      />
    </>
  );
}
