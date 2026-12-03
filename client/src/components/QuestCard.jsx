import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAction, Badge } from './ui.jsx';
import { useGroup } from './GroupContext.jsx';
import { fmtRange } from '../format.js';
import ReactionMenu from './ReactionMenu.jsx';
import DatePoll from './DatePoll.jsx';
import { RsvpLists, RsvpControl } from './Rsvp.jsx';
import { MapPin, Calendar, Pin } from './icons.jsx';
import { CostSummary, PitchDetails } from './PitchBits.jsx';

export const STATE_LABEL = { confirmed: 'Confirmed', proposed: 'Proposed', unscheduled: 'Unscheduled' };
const STATE_TONE = { confirmed: 'green', proposed: 'rust', unscheduled: 'neutral' };

/** The one card used on the Main Quests, Side Quests and Quest Log tabs AND in the calendar, so RSVP/poll behavior is identical. */
export default function QuestCard({ quest, onChanged, headingLevel = 3, expanded = false }) {
  const { groupId, isOrganizer, me } = useGroup();
  const [run, pending] = useAction();
  const H = `h${headingLevel}`;
  const base = `/groups/${groupId}/quests/${quest.id}`;

  const move = () => run(async () => {
    await api.put(`${base}/main`, { isMain: !quest.isMain });
    await onChanged?.();
  }, { success: quest.isMain ? `"${quest.title}" moved to Side Quests.` : `"${quest.title}" is now a Main Quest.` });

  const unconfirm = () => run(async () => {
    await api.put(`${base}/confirm`, { optionId: null });
    await onChanged?.();
  }, { success: 'Date unconfirmed. The date poll is open again and RSVPs were cleared.' });

  const remove = () => {
    if (!window.confirm(`Delete "${quest.title}"? This removes its RSVPs and comments.`)) return;
    run(async () => { await api.del(base); await onChanged?.(); }, { success: 'Deleted.' });
  };

  const canDelete = isOrganizer || quest.author.id === me.id;
  const pd = quest.pitchDetails;

  return (
    <article className={`card quest-card kind-${quest.kind} ${quest.isMain ? 'is-main' : ''}`} aria-labelledby={`q-${quest.id}`}>
      <header className="card-head">
        <H id={`q-${quest.id}`} className="card-title">{quest.title}</H>
        <div className="badges">
          {quest.isMain && <Badge tone="gold"><Pin /> Main Quest</Badge>}
          {quest.kind === 'side' ? <Badge tone={STATE_TONE[quest.state]}>{STATE_LABEL[quest.state]}</Badge> : <Badge tone="neutral">Quest Log</Badge>}
        </div>
      </header>

      <ul className="meta">
        {quest.confirmed && <li><Calendar /> {fmtRange(quest.confirmed.start, quest.confirmed.end)}</li>}
        {quest.state === 'proposed' && <li><Calendar /> {quest.dateOptions.length} candidate {quest.dateOptions.length === 1 ? 'date' : 'dates'}</li>}
        {quest.location && <li><MapPin /> {quest.location}</li>}
      </ul>

      {quest.details && <p className="card-body clamp">{quest.details}</p>}
      {quest.isMain && pd && (
        <details className="from-pitch trip-plan" open={expanded}>
          <summary>The trip plan</summary>
          <PitchDetails type="trip" d={pd} />
        </details>
      )}
      {!quest.isMain && pd && (pd.activities?.length > 0 || pd.costs?.length > 0) && (
        <details className="from-pitch">
          <summary>More details</summary>
          {pd.activities?.length > 0 && <p><strong>Activities:</strong> {pd.activities.join(' · ')}</p>}
          {pd.housing && <p><strong>Housing:</strong> {pd.housing}</p>}
          {pd.gettingThere && <p><strong>Getting there:</strong> {pd.gettingThere}</p>}
          {pd.booking && <p><strong>Booking:</strong> {pd.booking}</p>}
          <CostSummary costs={pd.costs} />
        </details>
      )}
      {quest.sourceRoundId && (
        <p className="small"><Link to={`/g/${groupId}/rounds/${quest.sourceRoundId}`}>Locked in at a Council · see the options</Link></p>
      )}

      {quest.kind === 'side' && !quest.confirmed && <DatePoll quest={quest} onChanged={onChanged} />}

      {quest.kind === 'side' && quest.confirmed && (
        <div className="rsvp-block">
          <RsvpLists quest={quest} />
          <RsvpControl quest={quest} onChanged={onChanged} />
        </div>
      )}
      {quest.kind === 'side' && !quest.confirmed && (
        <p className="muted small">RSVPs open once an organizer confirms a date.</p>
      )}
      {quest.kind === 'log' && (
        <div className="rsvp-block">
          <RsvpLists quest={quest} />
          <RsvpControl quest={quest} onChanged={onChanged} />
        </div>
      )}

      <footer className="card-foot">
        <ReactionMenu targetType="quest" targetId={quest.id} summary={quest.reactions} label={quest.title} />
        <div className="card-actions">
          <Link className="btn-link small" to={quest.isMain ? `/g/${groupId}/main/${quest.id}/edit` : `/g/${groupId}/quests/${quest.id}/edit`}>Edit<span className="sr-only"> {quest.title}</span></Link>
          {isOrganizer && quest.kind === 'side' && (
            <button type="button" className="btn-link small" disabled={pending} onClick={move}>
              {quest.isMain ? 'Move to Side Quests' : 'Make it a Main Quest'}<span className="sr-only">: {quest.title}</span>
            </button>
          )}
          {isOrganizer && quest.confirmed && (
            <button type="button" className="btn-link small" disabled={pending} onClick={unconfirm}>Unconfirm date</button>
          )}
          {canDelete && (
            <button type="button" className="btn-link small danger" disabled={pending} onClick={remove}>Delete<span className="sr-only"> {quest.title}</span></button>
          )}
        </div>
      </footer>
    </article>
  );
}
