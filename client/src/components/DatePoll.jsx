import { useEffect, useId, useState } from 'react';
import { api } from '../api.js';
import { useAction, AsyncButton } from './ui.jsx';
import { useGroup } from './GroupContext.jsx';
import { fmtRange, plural } from '../format.js';
import { Lock } from './icons.jsx';

/**
 * Private availability poll. Members tick every date they could make;
 * everyone sees only the count per date. An organizer confirms a date by hand.
 */
export default function DatePoll({ quest, onChanged }) {
  const { groupId, isOrganizer } = useGroup();
  const [run, pending] = useAction();
  const [adding, setAdding] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [err, setErr] = useState({});
  const id = useId();
  const base = `/groups/${groupId}/quests/${quest.id}`;
  const confirmed = !!quest.confirmed;
  const canRemove = isOrganizer; // creators can too; the server enforces precisely

  // Optimistic local picks so the checkbox responds instantly; reverted if the save fails.
  const serverPicks = quest.dateOptions.filter((o) => o.mine).map((o) => o.id).join(',');
  const [picks, setPicks] = useState(() => new Set(serverPicks ? serverPicks.split(',') : []));
  useEffect(() => { setPicks(new Set(serverPicks ? serverPicks.split(',') : [])); }, [serverPicks]);

  const toggle = (optId) => {
    const prev = picks;
    const next = new Set(picks);
    if (next.has(optId)) next.delete(optId); else next.add(optId);
    setPicks(next);
    return run(async () => { await api.put(`${base}/availability`, { optionIds: [...next] }); await onChanged?.(); },
      { success: 'Availability saved privately.', onError: () => setPicks(prev) });
  };

  const confirm = (opt) => run(async () => { await api.put(`${base}/confirm`, { optionId: opt.id }); await onChanged?.(); },
    { success: `Confirmed for ${fmtRange(opt.start, opt.end)}. RSVPs are open.` });

  const addDate = async (e) => {
    e.preventDefault();
    if (!start) { setErr({ start: 'Choose a start date.' }); return; }
    setErr({});
    const ok = await run(() => api.post(`${base}/dates`, { start, end: end || null }), { success: 'Date added to the poll.', onError: (x) => setErr(x.fields || {}) });
    if (ok) { setStart(''); setEnd(''); setAdding(false); await onChanged?.(); }
  };

  const remove = (opt) => run(async () => { await api.del(`${base}/dates/${opt.id}`); await onChanged?.(); }, { success: 'Date removed.' });

  return (
    <div className="date-poll">
      <p className="poll-title">
        <Lock /> Date poll <span className="muted small">Your picks are private. Everyone sees only the count per date.</span>
      </p>
      {quest.dateOptions.length === 0 && <p className="muted small">No candidate dates yet.</p>}
      <ul className="poll-list">
        {quest.dateOptions.map((o) => (
          <li key={o.id} className={quest.confirmed?.optionId === o.id ? 'is-confirmed' : ''}>
            <label className="poll-opt">
              <input type="checkbox" checked={picks.has(o.id)} disabled={pending || confirmed} onChange={() => toggle(o.id)} />
              <span className="poll-text">
                <span className="poll-date">{fmtRange(o.start, o.end)}</span>
                <span className="poll-count">{plural(o.count, 'person', 'people')} can make it</span>
              </span>
            </label>
            {isOrganizer && !confirmed && (
              <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => confirm(o)}>
                Confirm<span className="sr-only"> {fmtRange(o.start, o.end)}</span>
              </button>
            )}
            {canRemove && !confirmed && (
              <button type="button" className="icon-btn poll-remove" disabled={pending} onClick={() => remove(o)} aria-label={`Remove ${fmtRange(o.start, o.end)}`} title="Remove this date">
                <span aria-hidden="true">×</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {!confirmed && quest.dateOptions.length > 0 && (
        <p className="muted small">{isOrganizer ? 'Counts never pick a date. You choose which one to confirm.' : 'An organizer confirms the final date. Counts never pick one.'}</p>
      )}
      {!confirmed && (adding ? (
        <form className="add-date" onSubmit={addDate} noValidate>
          <div className="row">
            <div className="field">
              <label htmlFor={`${id}-s`}>Start date</label>
              <input id={`${id}-s`} type="date" value={start} onChange={(e) => setStart(e.target.value)} aria-invalid={err.start ? true : undefined} />
              {err.start && <p className="field-error">{err.start}</p>}
            </div>
            <div className="field">
              <label htmlFor={`${id}-e`}>End date <span className="muted">(optional)</span></label>
              <input id={`${id}-e`} type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} aria-invalid={err.end ? true : undefined} />
              {err.end && <p className="field-error">{err.end}</p>}
            </div>
          </div>
          <div className="actions">
            <AsyncButton type="submit" pending={pending} className="btn btn-primary btn-sm">Add date</AsyncButton>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAdding(false); setErr({}); }}>Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn-link small" onClick={() => setAdding(true)}>+ Suggest a date</button>
      ))}
    </div>
  );
}
