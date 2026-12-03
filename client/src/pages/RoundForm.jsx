import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { api, newKey } from '../api.js';
import { useResource, useAction, Field, AsyncButton, ErrorSummary, LoadingBlock, ErrorBlock } from '../components/ui.jsx';
import { useGroup } from '../components/GroupContext.jsx';
import { PITCH_TYPES } from '../format.js';

const LABELS = { title: 'Title', description: 'Description', pitchType: 'Pitch type', limitMode: 'Pitches per person', deadline: 'Suggested deadline' };

export default function RoundForm() {
  const { roundId } = useParams();
  const { groupId } = useGroup();
  const { reload: reloadBoard } = useOutletContext();
  const nav = useNavigate();
  const existing = useResource(roundId ? `/groups/${groupId}/rounds/${roundId}` : null);
  const [f, setF] = useState({ title: '', description: '', pitchType: '', limitMode: '', deadline: '' });
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [run, pending] = useAction();
  const key = useRef(newKey());

  useEffect(() => {
    const r = existing.data?.round;
    if (r) setF({ title: r.title, description: r.description, pitchType: r.pitchType, limitMode: r.limitMode, deadline: r.deadline || '' });
  }, [existing.data]);

  if (roundId && existing.error) return <main id="main" tabIndex={-1} className="page narrow"><ErrorBlock error={existing.error} /></main>;
  if (roundId && !existing.data) return <main id="main" tabIndex={-1} className="page"><LoadingBlock /></main>;

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const local = {};
    if (!f.title.trim()) local.title = 'Title is required.';
    if (!roundId && !f.pitchType) local.pitchType = 'Choose a pitch type.';
    if (!roundId && !f.limitMode) local.limitMode = 'Choose how many pitches each person can make.';
    if (Object.keys(local).length) { setErrors(local); setMsg('Some fields need attention.'); return; }
    setErrors({}); setMsg('');
    const body = roundId
      ? { title: f.title, description: f.description, deadline: f.deadline || null }
      : { ...f, deadline: f.deadline || null };
    const out = await run(
      () => (roundId ? api.patch(`/groups/${groupId}/rounds/${roundId}`, body) : api.post(`/groups/${groupId}/rounds`, body, { key: key.current })),
      { success: roundId ? 'Vote updated.' : 'Vote started. Time to pitch!', onError: (x) => { setErrors(x.fields); setMsg(x.message); } },
    );
    if (out) { reloadBoard(); nav(`/g/${groupId}/rounds/${roundId || out.id}`); }
  };

  return (
    <main id="main" tabIndex={-1} className="page narrow">
      <p><Link to={roundId ? `/g/${groupId}/rounds/${roundId}` : `/g/${groupId}/side-quests`}>← Back</Link></p>
      <h1>{roundId ? 'Edit vote' : 'Start a vote'}</h1>
      <form className="card panel form" onSubmit={submit} noValidate>
        <ErrorSummary message={msg} fields={errors} labels={LABELS} />
        <Field label="Title" required value={f.title} onChange={set('title')} error={errors.title} maxLength={120} placeholder="Next summer’s big trip" />
        <Field as="textarea" label="Description" hint="What are you deciding? Any constraints like budget or dates?" rows={3} value={f.description} onChange={set('description')} error={errors.description} maxLength={2000} />

        {!roundId && <>
          <fieldset className={`choice ${errors.pitchType ? 'has-error' : ''}`} aria-describedby={errors.pitchType ? 'pt-err' : undefined}>
            <legend>Pitch type <span className="req" aria-hidden="true">*</span></legend>
            <p className="hint">Every pitch in this round uses the same form, so they’re easy to compare.</p>
            {Object.entries(PITCH_TYPES).map(([k, v]) => (
              <label key={k} className="choice-opt">
                <input type="radio" name="pitchType" value={k} checked={f.pitchType === k} onChange={set('pitchType')} />
                <span><strong>{v.label}</strong><span className="muted small"> · {v.hint}</span></span>
              </label>
            ))}
            {errors.pitchType && <p className="field-error" id="pt-err">{errors.pitchType}</p>}
          </fieldset>
          <fieldset className={`choice ${errors.limitMode ? 'has-error' : ''}`} aria-describedby={errors.limitMode ? 'lm-err' : undefined}>
            <legend>Pitches per person <span className="req" aria-hidden="true">*</span></legend>
            <label className="choice-opt">
              <input type="radio" name="limitMode" value="one_each" checked={f.limitMode === 'one_each'} onChange={set('limitMode')} />
              <span><strong>One pitch each</strong><span className="muted small"> · everyone brings their best idea (drafts count)</span></span>
            </label>
            <label className="choice-opt">
              <input type="radio" name="limitMode" value="unlimited" checked={f.limitMode === 'unlimited'} onChange={set('limitMode')} />
              <span><strong>Unlimited</strong><span className="muted small"> · pitch as many options as you like</span></span>
            </label>
            {errors.limitMode && <p className="field-error" id="lm-err">{errors.limitMode}</p>}
          </fieldset>
        </>}

        <Field label="Suggested deadline" type="date" hint="Informational only. Voting stays open until an organizer closes it." value={f.deadline} onChange={set('deadline')} error={errors.deadline} />
        <div className="actions">
          <AsyncButton type="submit" pending={pending}>{roundId ? 'Save vote' : 'Start vote'}</AsyncButton>
          <Link className="btn btn-ghost" to={roundId ? `/g/${groupId}/rounds/${roundId}` : `/g/${groupId}/side-quests`}>Cancel</Link>
        </div>
      </form>
    </main>
  );
}
