import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, newKey } from '../api.js';
import { useAction, useResource, AsyncButton, Badge, ErrorSummary } from './ui.jsx';
import { useGroup } from './GroupContext.jsx';
import ReactionMenu from './ReactionMenu.jsx';
import RankBallot from './RankBallot.jsx';
import CouncilOptionFields, { EMPTY_OPTION, cleanOption } from './CouncilOptionFields.jsx';
import { fmtDate, fmtMoney, plural } from '../format.js';
import { MapPin, Calendar, Lock } from './icons.jsx';

function optionFacts(d) {
  const f = [];
  if (d.place) f.push(<span key="p"><MapPin /> {d.place}</span>);
  if (d.date) f.push(<span key="d"><Calendar /> {fmtDate(d.date)}{d.time ? ` · ${d.time}` : ''}</span>);
  const c = d.costs?.[0];
  if (c) f.push(<span key="c">~{fmtMoney(c.amount, c.currency)}{c.basis === 'per_person' ? ' pp' : ''}</span>);
  return f;
}

/** Inline form for adding an alternative to an open Council. */
export function AddOptionForm({ roundId, onAdded, onCancel }) {
  const { groupId } = useGroup();
  const [value, setValue] = useState({ ...EMPTY_OPTION });
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [run, pending] = useAction();
  const key = useRef(newKey());
  const submit = async (e) => {
    e.preventDefault();
    if (!value.title.trim()) { setErrors({ 'options.0.title': 'Name your alternative.' }); setMsg('Some fields need attention.'); return; }
    setErrors({}); setMsg('');
    const out = await run(() => api.post(`/groups/${groupId}/councils/${roundId}/options`, cleanOption(value), { key: key.current }), {
      success: 'Alternative added. Everyone can rank the options now.',
      onError: (x) => { setErrors(x.fields); setMsg(x.message); },
    });
    if (out) { key.current = newKey(); setValue({ ...EMPTY_OPTION }); await onAdded?.(); }
  };
  return (
    <form className="add-option" onSubmit={submit} noValidate aria-label="Add an alternative">
      <ErrorSummary message={msg} fields={errors} />
      <CouncilOptionFields value={value} onChange={setValue} errors={errors} prefix="options.0." label="Your alternative" />
      <div className="actions">
        <AsyncButton type="submit" pending={pending} className="btn btn-primary btn-sm">Add alternative</AsyncButton>
        {onCancel && <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

/** A Council: a question, short options, voting inline, and the organizer's lock-in. */
export default function CouncilCard({ round, onChanged }) {
  const { groupId, isOrganizer, me } = useGroup();
  const [adding, setAdding] = useState(false);
  const [run, pending] = useAction();
  const open = round.status === 'open';
  const opts = round.options;
  const single = opts.length === 1;
  const base = `/groups/${groupId}/rounds/${round.id}`;
  // My own ranking is only needed for multi-option ballots; it comes from my private ballot endpoint.
  const mine = useResource(!single && opts.length > 1 ? `${base}/ballot/me` : null);

  const toggleIn = () => run(async () => {
    await api.put(`${base}/ballot`, { rankings: round.iVoted ? [] : [opts[0].id] });
    await onChanged?.();
  }, { success: round.iVoted ? 'You’re out. Your vote was removed.' : 'You’re in. Only the total is shown.' });

  const lockIn = (o) => {
    if (!window.confirm(`Lock in "${o.title}"? It becomes a Side Quest and voting closes.`)) return;
    run(async () => {
      await api.put(`${base}/winner`, { pitchId: o.id });
      await api.post(`${base}/make-quest`);
      if (open) await api.put(`${base}/status`, { status: 'closed' });
      await onChanged?.();
    }, { success: `"${o.title}" is locked in. Next: pick dates on its Side Quest card.` });
  };
  const setStatus = (status) => run(async () => { await api.put(`${base}/status`, { status }); await onChanged?.(); },
    { success: status === 'closed' ? 'Council closed.' : 'Council reopened.' });

  return (
    <article id={`c-${round.id}`} className={`card council-card ${open ? '' : 'is-closed'}`} aria-labelledby={`ch-${round.id}`}>
      <header className="card-head">
        <h3 id={`ch-${round.id}`} className="card-title"><span className="council-eyebrow">Council</span> {round.title}</h3>
        <div className="badges">
          {round.winner ? <Badge tone="gold">Locked in</Badge> : <Badge tone={open ? 'green' : 'dark'}>{open ? 'Voting' : 'Closed'}</Badge>}
        </div>
      </header>
      {round.description && <p className="card-body">{round.description}</p>}

      {round.winner ? (
        <p className="winner-line"><strong>Locked in:</strong> {round.winner.title}{round.questId && <> · <Link to={`/g/${groupId}/side-quests#q-${round.questId}`}>see the Side Quest</Link></>}</p>
      ) : (
        <ul className="council-options">
          {opts.map((o) => (
            <li key={o.id} className="council-option">
              <div className="co-main">
                <span className="co-title">{o.title}</span>
                {optionFacts(o.details).length > 0 && <span className="meta co-facts">{optionFacts(o.details)}</span>}
                {o.details.notes && <span className="co-notes">{o.details.notes}</span>}
                <span className="muted small">Suggested by {o.author.id === me.id ? 'you' : o.author.name}</span>
              </div>
              <div className="co-side">
                <span className="co-count" aria-label={single ? `${plural(o.firstChoice, 'person')} in` : `${plural(o.firstChoice, 'first-choice vote')}`}>
                  <strong>{o.firstChoice}</strong> {single ? 'in' : 'top pick'}
                </span>
                {isOrganizer && (
                  <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => lockIn(o)}>
                    Lock it in<span className="sr-only">: {o.title}</span>
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {open && !round.winner && (
        single ? (
          <div className="im-in">
            <AsyncButton
              type="button"
              pending={pending}
              className={`btn ${round.iVoted ? 'btn-secondary' : 'btn-primary'} im-in-btn`}
              aria-pressed={round.iVoted}
              onClick={toggleIn}
            >
              {round.iVoted ? '✓ I’m in' : 'I’m in'}
            </AsyncButton>
            <span className="muted small"><Lock /> Only the total is shown, never who.</span>
          </div>
        ) : (
          <div className="council-ballot">
            <p className="small"><strong>Tap in order of preference.</strong></p>
            {mine.data && (
              <RankBallot roundId={round.id} pitches={opts} myBallot={mine.data.rankings} open={open} onSaved={async () => { await mine.reload(); await onChanged?.(); }} />
            )}
          </div>
        )
      )}

      {open && !round.winner && (adding
        ? <AddOptionForm roundId={round.id} onAdded={async () => { setAdding(false); await onChanged?.(); }} onCancel={() => setAdding(false)} />
        : <button type="button" className="btn-link small" onClick={() => setAdding(true)}>+ Add an alternative</button>)}

      <footer className="card-foot">
        <ReactionMenu targetType="round" targetId={round.id} summary={round.reactions} label={round.title} />
        <div className="card-actions">
          <span className="muted small">{plural(round.ballotCount, 'vote')}</span>
          <Link className="btn-link small" to={`/g/${groupId}/rounds/${round.id}`}>Details<span className="sr-only">: {round.title}</span></Link>
          {isOrganizer && !round.winner && (open
            ? <button type="button" className="btn-link small" disabled={pending} onClick={() => setStatus('closed')}>Close</button>
            : <button type="button" className="btn-link small" disabled={pending} onClick={() => setStatus('open')}>Reopen</button>)}
        </div>
      </footer>
    </article>
  );
}
