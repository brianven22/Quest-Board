import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { api, newKey } from '../api.js';
import { useResource, useAction, Field, AsyncButton, ErrorSummary, LoadingBlock, ErrorBlock } from '../components/ui.jsx';
import { useGroup } from '../components/GroupContext.jsx';
import { PITCH_TYPES } from '../format.js';

const EMPTY = {
  trip: { destination: '', startDate: '', endDate: '', nights: '', activities: [], housing: '', housingUrl: '', gettingThere: '', itinerary: [], costs: [], links: [], notes: '' },
  outing: { place: '', address: '', date: '', time: '', duration: '', priceLevel: '', booking: '', bringOrOrder: '', costs: [], links: [], notes: '' },
  custom: { costs: [], links: [], notes: '' },
};

const LABELS = {
  title: 'Title', body: 'The pitch', destination: 'Destination', place: 'Place', startDate: 'Start date', endDate: 'End date',
  nights: 'Nights', housingUrl: 'Housing link', date: 'Date', time: 'Time', priceLevel: 'Price level',
};

/** Normalize form state into the API shape: drop blank rows, cast numbers. */
function toPayload(type, d) {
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

function fromPitch(type, details) {
  const d = { ...EMPTY[type], ...details };
  for (const k of ['nights', 'priceLevel', 'startDate', 'endDate', 'date']) if (k in d && d[k] == null) d[k] = '';
  if ('nights' in d) d.nights = String(d.nights ?? '');
  if ('priceLevel' in d) d.priceLevel = String(d.priceLevel ?? '');
  d.costs = (d.costs || []).map((c) => ({ ...c, amount: String(c.amount) }));
  return d;
}

/** Generic repeating-row editor used for activities, itinerary, costs and links. */
function ListEditor({ legend, items, onChange, blank, render, addLabel, hint }) {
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

function CostsEditor({ d, set, errors }) {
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

function LinksEditor({ d, set, errors }) {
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

export default function PitchForm() {
  const { roundId, pitchId } = useParams();
  const { groupId } = useGroup();
  const { reload: reloadBoard } = useOutletContext();
  const nav = useNavigate();
  const roundRes = useResource(`/groups/${groupId}/rounds/${roundId}`);
  const pitchRes = useResource(pitchId ? `/groups/${groupId}/rounds/${roundId}/pitches/${pitchId}` : null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [d, setD] = useState(null);
  const [status, setStatus] = useState('draft');
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [conflictId, setConflictId] = useState(null);
  const [run, pending] = useAction();
  const key = useRef(newKey());
  const type = roundRes.data?.round.pitchType;

  useEffect(() => {
    if (!type) return;
    if (pitchId && pitchRes.data) {
      const p = pitchRes.data.pitch;
      setTitle(p.title); setBody(p.body); setStatus(p.status); setD(fromPitch(type, p.details));
    } else if (!pitchId) setD(structuredClone(EMPTY[type]));
  }, [type, pitchId, pitchRes.data]);

  const err = roundRes.error || pitchRes.error;
  if (err) return <main id="main" tabIndex={-1} className="page narrow"><ErrorBlock error={err} /></main>;
  if (!type || !d) return <main id="main" tabIndex={-1} className="page"><LoadingBlock /></main>;
  const round = roundRes.data.round;
  if (round.status !== 'open') {
    return <main id="main" tabIndex={-1} className="page narrow"><p className="notice">This round is closed, so pitches can’t be added or edited.</p><Link to={`/g/${groupId}/rounds/${roundId}`}>Back to the round</Link></main>;
  }

  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const bind = (k) => ({ value: d[k] ?? '', onChange: (e) => set(k, e.target.value), error: errors[k] });

  const submit = async (nextStatus) => {
    const local = {};
    if (!title.trim()) local.title = 'Title is required.';
    if (!body.trim()) local.body = 'The pitch is required. Sell the idea in a few sentences.';
    if (type === 'trip' && !d.destination.trim()) local.destination = 'Destination is required.';
    if (type === 'outing' && !d.place.trim()) local.place = 'Place is required.';
    if (Object.keys(local).length) { setErrors(local); setMsg('Some fields need attention.'); return; }
    setErrors({}); setMsg(''); setConflictId(null);
    const payload = { title, body, status: nextStatus, details: toPayload(type, d) };
    const base = `/groups/${groupId}/rounds/${roundId}/pitches`;
    const out = await run(
      () => (pitchId ? api.patch(`${base}/${pitchId}`, payload) : api.post(base, payload, { key: key.current })),
      {
        success: nextStatus === 'published' ? 'Pitch published. The group can see and rank it.' : 'Draft saved. Only you can see it.',
        onError: (x) => { setErrors(x.fields); setMsg(x.message); setConflictId(x.body?.existingPitchId || null); },
      },
    );
    if (out) {
      reloadBoard();
      nav(`/g/${groupId}/rounds/${roundId}/pitches/${pitchId || out.id}`);
    }
  };

  return (
    <main id="main" tabIndex={-1} className="page narrow">
      <p><Link to={`/g/${groupId}/rounds/${roundId}`}>← {round.title}</Link></p>
      <h1>{pitchId ? 'Edit your pitch' : 'Write a pitch'}</h1>
      <p className="muted">{PITCH_TYPES[type].label} round. {PITCH_TYPES[type].hint}. Only the starred fields are required; the more you fill in, the easier it is to compare.</p>
      <form className="card panel form" onSubmit={(e) => { e.preventDefault(); submit(status === 'published' ? 'published' : 'draft'); }} noValidate>
        <ErrorSummary message={msg} fields={errors} labels={LABELS} />
        {conflictId && <p><Link to={`/g/${groupId}/rounds/${roundId}/pitches/${conflictId}/edit`}>Edit your existing pitch instead</Link></p>}

        <Field label="Title" required value={title} onChange={(e) => setTitle(e.target.value)} error={errors.title} maxLength={120} placeholder={type === 'trip' ? 'Powder week in the mountains' : type === 'outing' ? 'Dinner at the noodle house' : ''} />
        {type === 'trip' && <Field label="Destination" required {...bind('destination')} maxLength={120} />}
        {type === 'outing' && <Field label="Place" hint="Restaurant, venue, trailhead…" required {...bind('place')} maxLength={120} />}
        <Field as="textarea" label="The pitch" hint="Why this idea? What makes it great for this group?" required rows={4} value={body} onChange={(e) => setBody(e.target.value)} error={errors.body} maxLength={5000} />

        {type === 'trip' && <>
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
        </>}

        {type === 'outing' && <>
          <Field label="Address" {...bind('address')} maxLength={300} />
          <div className="row">
            <Field label="Proposed date" type="date" {...bind('date')} />
            <Field label="Time" type="time" className="w-sm" {...bind('time')} />
            <Field label="Duration" className="w-sm" placeholder="2 hours" {...bind('duration')} maxLength={80} />
          </div>
          <Field as="select" label="Price level" {...bind('priceLevel')}>
            <option value="">Not set</option>
            <option value="1">$ (budget)</option>
            <option value="2">$$ (moderate)</option>
            <option value="3">$$$ (pricey)</option>
            <option value="4">$$$$ (splurge)</option>
          </Field>
          <Field as="textarea" label="Booking or reservation notes" rows={2} {...bind('booking')} maxLength={500} />
          <Field as="textarea" label="What to bring or order" rows={2} {...bind('bringOrOrder')} maxLength={1000} />
        </>}

        <CostsEditor d={d} set={set} errors={errors} />
        <LinksEditor d={d} set={set} errors={errors} />
        <Field as="textarea" label="Notes and sources" rows={2} {...bind('notes')} maxLength={2000} />

        <div className="actions sticky-actions">
          {status === 'published' ? <>
            <AsyncButton type="button" pending={pending} onClick={() => submit('published')}>Save changes</AsyncButton>
            <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => submit('draft')}>Move back to drafts</button>
          </> : <>
            <AsyncButton type="button" pending={pending} onClick={() => submit('published')} pendingText="Publishing…">Publish pitch</AsyncButton>
            <button type="button" className="btn btn-secondary" disabled={pending} onClick={() => submit('draft')}>Save draft</button>
          </>}
          <Link className="btn btn-ghost" to={`/g/${groupId}/rounds/${roundId}`}>Cancel</Link>
        </div>
        {status === 'published' && <p className="muted small">Moving a pitch back to drafts removes it from everyone’s ranking.</p>}
      </form>
    </main>
  );
}
