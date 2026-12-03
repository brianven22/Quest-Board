import { useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { api, newKey } from '../api.js';
import { useAction, Field, AsyncButton, ErrorSummary } from '../components/ui.jsx';
import { useGroup } from '../components/GroupContext.jsx';
import CouncilOptionFields, { EMPTY_OPTION, cleanOption } from '../components/CouncilOptionFields.jsx';

/** Call a Council: a question plus one or more short options for the group to vote on. */
export default function CouncilForm() {
  const { groupId } = useGroup();
  const { reload: reloadBoard } = useOutletContext();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [question, setQuestion] = useState('');
  const [details, setDetails] = useState('');
  const [options, setOptions] = useState(() => [{ ...EMPTY_OPTION, title: params.get('option') || '', notes: params.get('notes') || '' }]);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [run, pending] = useAction();
  const key = useRef(newKey());
  const back = `/g/${groupId}/side-quests`;

  const setOption = (i, v) => setOptions((xs) => xs.map((x, j) => (j === i ? v : x)));

  const submit = async (e) => {
    e.preventDefault();
    const local = {};
    if (!question.trim()) local.question = 'Ask the group a question, like “Friday night?”';
    options.forEach((o, i) => { if (!o.title.trim()) local[`options.${i}.title`] = 'Name this option, or remove it.'; });
    if (Object.keys(local).length) { setErrors(local); setMsg('Some fields need attention.'); return; }
    setErrors({}); setMsg('');
    const out = await run(
      () => api.post(`/groups/${groupId}/councils`, { question, details, options: options.map(cleanOption) }, { key: key.current }),
      { success: 'Council called. Friends can vote now.', onError: (x) => { setErrors(x.fields); setMsg(x.message); } },
    );
    if (out) { await reloadBoard(); nav(`${back}#c-${out.id}`); }
  };

  return (
    <main id="main" tabIndex={-1} className="page narrow">
      <p><Link to={back}>← Side Quests</Link></p>
      <h1>Call a Council</h1>
      <p className="muted">Put an outing to the group. With one option, friends tap <strong>I’m in</strong>. Anyone can add an alternative, and then everyone ranks. An organizer locks in the winner, which becomes a Side Quest.</p>
      <form className="card panel form" onSubmit={submit} noValidate>
        <ErrorSummary message={msg} fields={errors} />
        <Field label="Question" required value={question} onChange={(e) => setQuestion(e.target.value)} error={errors.question} maxLength={120} placeholder="Friday night?" />
        <Field as="textarea" label="Details" hint="Optional. Budget, who’s free, anything to know." rows={2} value={details} onChange={(e) => setDetails(e.target.value)} error={errors.details} maxLength={2000} />
        {options.map((o, i) => (
          <fieldset key={i} className="list-editor">
            <legend>Option {i + 1}</legend>
            <CouncilOptionFields value={o} onChange={(v) => setOption(i, v)} errors={errors} prefix={`options.${i}.`} label="Option" />
            {options.length > 1 && (
              <button type="button" className="btn-link small danger" onClick={() => setOptions((xs) => xs.filter((_, j) => j !== i))}>Remove option {i + 1}</button>
            )}
          </fieldset>
        ))}
        {options.length < 6 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOptions((xs) => [...xs, { ...EMPTY_OPTION }])}>+ Add another option</button>
        )}
        <div className="actions sticky-actions">
          <AsyncButton type="submit" pending={pending} pendingText="Calling…">Call the Council</AsyncButton>
          <Link className="btn btn-ghost" to={back}>Cancel</Link>
        </div>
      </form>
    </main>
  );
}
