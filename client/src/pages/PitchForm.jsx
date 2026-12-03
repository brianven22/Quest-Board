import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { api, newKey } from '../api.js';
import { useResource, useAction, Field, AsyncButton, ErrorSummary, LoadingBlock, ErrorBlock } from '../components/ui.jsx';
import { useGroup } from '../components/GroupContext.jsx';
import { PITCH_TYPES } from '../format.js';
import { EMPTY_DETAILS, toPayload, fromPitch, CostsEditor, LinksEditor, TripDetailFields } from '../components/TripFields.jsx';

const LABELS = {
  title: 'Title', body: 'The pitch', destination: 'Destination', place: 'Place', startDate: 'Start date', endDate: 'End date',
  nights: 'Nights', housingUrl: 'Housing link', date: 'Date', time: 'Time', priceLevel: 'Price level',
};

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
    } else if (!pitchId) setD(structuredClone(EMPTY_DETAILS[type]));
  }, [type, pitchId, pitchRes.data]);

  const err = roundRes.error || pitchRes.error;
  if (err) return <main id="main" tabIndex={-1} className="page narrow"><ErrorBlock error={err} /></main>;
  if (!type || !d) return <main id="main" tabIndex={-1} className="page"><LoadingBlock /></main>;
  const round = roundRes.data.round;
  if (round.status !== 'open') {
    return <main id="main" tabIndex={-1} className="page narrow"><p className="notice">This Council is closed, so options can’t be added or edited.</p><Link to={`/g/${groupId}/rounds/${roundId}`}>Back to the Council</Link></main>;
  }

  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const bind = (k) => ({ value: d[k] ?? '', onChange: (e) => set(k, e.target.value), error: errors[k] });

  const submit = async (nextStatus) => {
    const local = {};
    if (!title.trim()) local.title = 'Title is required.';
    if (!body.trim()) local.body = 'The pitch is required. Sell the idea in a few sentences.';
    if (type === 'trip' && !d.destination.trim()) local.destination = 'Destination is required.';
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
        {type === 'outing' && <Field label="Place" hint="Restaurant, venue, trailhead…" {...bind('place')} maxLength={120} />}
        <Field as="textarea" label="The pitch" hint="Why this idea? What makes it great for this group?" required rows={4} value={body} onChange={(e) => setBody(e.target.value)} error={errors.body} maxLength={5000} />

        {type === 'trip' && <TripDetailFields d={d} set={set} bind={bind} errors={errors} />}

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
