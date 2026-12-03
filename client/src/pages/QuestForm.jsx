import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { api, newKey } from '../api.js';
import { useResource, useAction, Field, AsyncButton, ErrorSummary, LoadingBlock, ErrorBlock } from '../components/ui.jsx';
import { useGroup } from '../components/GroupContext.jsx';

const LABELS = { title: 'Title', location: 'Location', details: 'Details' };

export default function QuestForm() {
  const { questId } = useParams();
  const [params] = useSearchParams();
  const { groupId } = useGroup();
  const { reload: reloadBoard } = useOutletContext();
  const nav = useNavigate();
  const existing = useResource(questId ? `/groups/${groupId}/quests/${questId}` : null);
  const [kind, setKind] = useState(params.get('kind') === 'log' ? 'log' : 'side');
  const [f, setF] = useState({ title: params.get('title') || '', location: params.get('location') || '', details: params.get('details') || '' });
  const [dates, setDates] = useState([]);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [run, pending] = useAction();
  const key = useRef(newKey());

  useEffect(() => {
    const q = existing.data?.quest;
    if (q) { setKind(q.kind); setF({ title: q.title, location: q.location, details: q.details }); }
  }, [existing.data]);

  if (questId && existing.error) return <main id="main" tabIndex={-1} className="page narrow"><ErrorBlock error={existing.error} /></main>;
  if (questId && !existing.data) return <main id="main" tabIndex={-1} className="page"><LoadingBlock /></main>;

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const back = `/g/${groupId}/${kind === 'log' ? 'quest-log' : 'side-quests'}`;

  const submit = async (e) => {
    e.preventDefault();
    const local = {};
    if (!f.title.trim()) local.title = 'Title is required.';
    dates.forEach((d, i) => { if (!d.start) local[`dates.${i}.start`] = `Date ${i + 1}: choose a start date or remove it.`; });
    if (Object.keys(local).length) { setErrors(local); setMsg('Some fields need attention.'); return; }
    setErrors({}); setMsg('');
    const out = await run(
      () => (questId
        ? api.patch(`/groups/${groupId}/quests/${questId}`, f)
        : api.post(`/groups/${groupId}/quests`, { ...f, kind, dates: kind === 'side' ? dates.map((d) => ({ start: d.start, end: d.end || null })) : [] }, { key: key.current })),
      { success: questId ? 'Saved.' : kind === 'side' ? 'Side Quest added.' : 'Added to the Quest Log.', onError: (x) => { setErrors(x.fields); setMsg(x.message); } },
    );
    if (out) { await reloadBoard(); nav(back); }
  };

  return (
    <main id="main" tabIndex={-1} className="page narrow">
      <p><Link to={back}>← Back</Link></p>
      <h1>{questId ? `Edit ${kind === 'side' ? 'Side Quest' : 'Quest Log idea'}` : kind === 'side' ? 'New Side Quest' : 'Add to the Quest Log'}</h1>
      <form className="card panel form" onSubmit={submit} noValidate>
        <ErrorSummary message={msg} fields={errors} labels={LABELS} />
        {!questId && (
          <fieldset className="choice">
            <legend>Type</legend>
            <label className="choice-opt"><input type="radio" name="kind" value="side" checked={kind === 'side'} onChange={() => setKind('side')} /> <span><strong>Side Quest</strong><span className="muted small"> · an outing or gathering with dates</span></span></label>
            <label className="choice-opt"><input type="radio" name="kind" value="log" checked={kind === 'log'} onChange={() => setKind('log')} /> <span><strong>Quest Log</strong><span className="muted small"> · a someday idea, no dates needed</span></span></label>
          </fieldset>
        )}
        <Field label="Title" required value={f.title} onChange={set('title')} error={errors.title} maxLength={120} />
        <Field label="Location" value={f.location} onChange={set('location')} error={errors.location} maxLength={200} />
        <Field as="textarea" label="Details" rows={4} value={f.details} onChange={set('details')} error={errors.details} maxLength={5000} />

        {kind === 'side' && !questId && (
          <fieldset className="list-editor">
            <legend>Candidate dates</legend>
            <p className="hint">Add one or more dates or date ranges. Members privately mark which ones they could make; an organizer confirms the final date. Leave empty to keep it unscheduled.</p>
            {dates.map((d, i) => (
              <div key={i} className="list-row">
                <div className="row">
                  <Field label={`Date ${i + 1} start`} type="date" value={d.start} onChange={(e) => setDates((xs) => xs.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} error={errors[`dates.${i}.start`]} />
                  <Field label="End (optional)" type="date" min={d.start || undefined} value={d.end} onChange={(e) => setDates((xs) => xs.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} error={errors[`dates.${i}.end`]} />
                </div>
                <button type="button" className="btn-link small danger" onClick={() => setDates((xs) => xs.filter((_, j) => j !== i))}>Remove<span className="sr-only"> date {i + 1}</span></button>
              </div>
            ))}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDates((xs) => [...xs, { start: '', end: '' }])}>+ Add a candidate date</button>
          </fieldset>
        )}
        {kind === 'side' && questId && <p className="muted small">Manage suggested dates in the date poll on the Side Quest’s card.</p>}

        <div className="actions">
          <AsyncButton type="submit" pending={pending}>{questId ? 'Save changes' : 'Add quest'}</AsyncButton>
          <Link className="btn btn-ghost" to={back}>Cancel</Link>
        </div>
      </form>
    </main>
  );
}
