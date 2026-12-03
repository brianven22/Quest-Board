import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { api, newKey } from '../api.js';
import { useResource, useAction, Field, AsyncButton, ErrorSummary, LoadingBlock, ErrorBlock } from '../components/ui.jsx';
import { useGroup } from '../components/GroupContext.jsx';
import { EMPTY_DETAILS, toPayload, fromPitch, CostsEditor, LinksEditor, TripDetailFields } from '../components/TripFields.jsx';

const LABELS = {
  title: 'Name', details: 'The plan', destination: 'Destination', startDate: 'Start date', endDate: 'End date',
  nights: 'Nights', housingUrl: 'Housing link',
};

/** Server errors for trip fields come back as "trip.<field>"; the form uses bare field names. */
const unprefix = (fields = {}) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k.replace(/^trip\./, ''), v]));

/** The all-out form: a Main Quest is a fully planned big trip. */
export default function MainQuestForm() {
  const { questId } = useParams();
  const { groupId } = useGroup();
  const { reload: reloadBoard } = useOutletContext();
  const nav = useNavigate();
  const existing = useResource(questId ? `/groups/${groupId}/quests/${questId}` : null);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [d, setD] = useState(questId ? null : structuredClone(EMPTY_DETAILS.trip));
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [run, pending] = useAction();
  const key = useRef(newKey());
  const back = `/g/${groupId}/main`;

  useEffect(() => {
    const q = existing.data?.quest;
    if (q) {
      setTitle(q.title);
      setSummary(q.details);
      const { pitchType, ...trip } = q.pitchDetails || {}; // eslint-disable-line no-unused-vars
      setD(fromPitch('trip', { destination: q.location, ...trip }));
    }
  }, [existing.data]);

  if (questId && existing.error) return <main id="main" tabIndex={-1} className="page narrow"><ErrorBlock error={existing.error} /></main>;
  if (!d) return <main id="main" tabIndex={-1} className="page"><LoadingBlock /></main>;

  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const bind = (k) => ({ value: d[k] ?? '', onChange: (e) => set(k, e.target.value), error: errors[k] });

  const submit = async (e) => {
    e.preventDefault();
    const local = {};
    if (!title.trim()) local.title = 'Give the Main Quest a name.';
    if (!d.destination.trim()) local.destination = 'Destination is required.';
    if (Object.keys(local).length) { setErrors(local); setMsg('Some fields need attention.'); return; }
    setErrors({}); setMsg('');
    const trip = toPayload('trip', d);
    const out = await run(
      () => (questId
        ? api.patch(`/groups/${groupId}/quests/${questId}`, { title, details: summary, trip })
        : api.post(`/groups/${groupId}/quests`, { kind: 'main', title, details: summary, trip }, { key: key.current })),
      {
        success: questId ? 'Main Quest saved.' : 'Main Quest added. An organizer confirms the dates.',
        onError: (x) => { setErrors(unprefix(x.fields)); setMsg(x.message); },
      },
    );
    if (out) { await reloadBoard(); nav(`${back}#q-${questId || out.id}`); }
  };

  return (
    <main id="main" tabIndex={-1} className="page narrow">
      <p><Link to={back}>← Main Quests</Link></p>
      <h1>{questId ? 'Edit Main Quest' : 'New Main Quest'}</h1>
      <p className="muted">The big, all-out trip. Only the name and destination are required, but the more you plan here, the easier it is for everyone to say yes.</p>
      <form className="card panel form" onSubmit={submit} noValidate>
        <ErrorSummary message={msg} fields={errors} labels={LABELS} />
        <Field label="Name" required value={title} onChange={(e) => setTitle(e.target.value)} error={errors.title} maxLength={120} placeholder="Summer 2027: ski week in the mountains" />
        <Field label="Destination" required {...bind('destination')} maxLength={120} />
        <Field as="textarea" label="The plan" hint="Sell it: why this trip, and what makes it great for the group?" rows={4} value={summary} onChange={(e) => setSummary(e.target.value)} error={errors.details} maxLength={5000} />
        <TripDetailFields d={d} set={set} bind={bind} errors={errors} />
        {!questId && <p className="hint">Dates you enter here go into a date poll. An organizer confirms the final dates.</p>}
        <CostsEditor d={d} set={set} errors={errors} />
        <LinksEditor d={d} set={set} errors={errors} />
        <Field as="textarea" label="Notes and sources" rows={2} {...bind('notes')} maxLength={2000} />
        <div className="actions sticky-actions">
          <AsyncButton type="submit" pending={pending}>{questId ? 'Save Main Quest' : 'Add Main Quest'}</AsyncButton>
          <Link className="btn btn-ghost" to={back}>Cancel</Link>
        </div>
      </form>
    </main>
  );
}
