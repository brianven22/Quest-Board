import { useId, useState } from 'react';
import { api } from '../api.js';
import { useAction } from './ui.jsx';
import { useGroup } from './GroupContext.jsx';

export const RSVP_LABELS = {
  going: 'Going', maybe: 'Maybe', cant: 'Can’t go', interested: 'Interested', not_for_me: 'Not for me',
};
const ORDER = { side: ['going', 'maybe', 'cant'], log: ['interested', 'not_for_me'] };

/** Compact counts; each status reveals its member names on demand. Never shows date-poll picks. */
export function RsvpLists({ quest }) {
  const [openKey, setOpenKey] = useState(null);
  const baseId = useId();
  const keys = ORDER[quest.kind];
  return (
    <div className="rsvp-lists">
      <div className="rsvp-chips" role="group" aria-label={quest.kind === 'side' ? 'RSVP lists' : 'Interest lists'}>
        {keys.map((k) => (
          <button
            key={k}
            type="button"
            className={`chip chip-${k}`}
            aria-expanded={openKey === k}
            aria-controls={`${baseId}-${k}`}
            onClick={() => setOpenKey((o) => (o === k ? null : k))}
          >
            <span className="chip-count">{quest.rsvp[k].length}</span> {RSVP_LABELS[k]}
          </button>
        ))}
      </div>
      {keys.map((k) => (
        <div key={k} id={`${baseId}-${k}`} hidden={openKey !== k} className="rsvp-names">
          <p className="rsvp-names-title">{RSVP_LABELS[k]}</p>
          {quest.rsvp[k].length
            ? <ul className="name-list">{quest.rsvp[k].map((m) => <li key={m.id}>{m.name}</li>)}</ul>
            : <p className="muted small">Nobody yet.</p>}
        </div>
      ))}
    </div>
  );
}

/** The current member's own response. Clicking the active choice clears it. */
export function RsvpControl({ quest, onChanged }) {
  const { groupId } = useGroup();
  const [run, pending] = useAction();
  const keys = ORDER[quest.kind];
  const set = (status) => run(async () => {
    await api.put(`/groups/${groupId}/quests/${quest.id}/rsvp`, { status: quest.myRsvp === status ? null : status });
    await onChanged?.();
  }, { success: quest.myRsvp === status ? 'Response cleared.' : `Marked as ${RSVP_LABELS[status]}.` });
  return (
    <div className="seg" role="group" aria-label={`Your response to ${quest.title}`}>
      {keys.map((k) => (
        <button key={k} type="button" className={`seg-btn seg-${k}`} aria-pressed={quest.myRsvp === k} disabled={pending} onClick={() => set(k)}>
          {RSVP_LABELS[k]}
        </button>
      ))}
    </div>
  );
}
