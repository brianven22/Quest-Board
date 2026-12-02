import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAction, Badge, Empty } from './ui.jsx';
import { useGroup } from './GroupContext.jsx';
import { PITCH_TYPES, fmtDate, relTime, plural, fmtRange } from '../format.js';
import ReactionMenu from './ReactionMenu.jsx';
import { Pin, Calendar, MapPin } from './icons.jsx';

export function RoundCard({ round }) {
  const { groupId } = useGroup();
  const needsRank = round.status === 'open' && round.pitchCount > 0 && !round.iVoted;
  return (
    <article className="card round-card" aria-labelledby={`r-${round.id}`}>
      <header className="card-head">
        <h3 id={`r-${round.id}`} className="card-title"><Link to={`/g/${groupId}/rounds/${round.id}`}>{round.title}</Link></h3>
        <div className="badges">
          <Badge tone="neutral">{PITCH_TYPES[round.pitchType].label}</Badge>
          <Badge tone={round.status === 'open' ? 'green' : 'dark'}>{round.status === 'open' ? 'Voting open' : 'Voting closed'}</Badge>
        </div>
      </header>
      <ul className="meta">
        <li>{plural(round.pitchCount, 'pitch', 'pitches')}</li>
        <li>{plural(round.ballotCount, 'ballot')} cast</li>
        <li>{round.limitMode === 'one_each' ? 'One pitch each' : 'Unlimited pitches'}</li>
        {round.deadline && <li>Suggested deadline {fmtDate(round.deadline)}</li>}
      </ul>
      {round.winner && (
        <p className="winner-line"><strong>Winner:</strong> {round.winner.title}{round.questId ? ' · now a Side Quest' : ''}</p>
      )}
      <footer className="card-foot">
        <ReactionMenu targetType="round" targetId={round.id} summary={round.reactions} label={round.title} />
        <div className="card-actions">
          {round.myDraftCount > 0 && <span className="muted small">{plural(round.myDraftCount, 'draft')} (only you)</span>}
          {round.iVoted && <span className="small ranked">✓ You ranked</span>}
          <Link
            className={`btn btn-sm ${needsRank ? 'btn-primary' : 'btn-secondary'}`}
            to={`/g/${groupId}/rounds/${round.id}`}
          >
            {needsRank ? 'Rank now' : round.status === 'open' ? (round.pitchCount ? 'Open' : 'Pitch an idea') : 'View results'}
            <span className="sr-only">: {round.title}</span>
          </Link>
        </div>
      </footer>
    </article>
  );
}

export function MainQuestBanner({ quest }) {
  const { groupId } = useGroup();
  if (!quest) return null;
  const going = quest.rsvp.going?.length ?? 0;
  return (
    <section className="main-quest" aria-labelledby="mq-h">
      <p className="eyebrow"><Pin /> The Big Trip</p>
      <h2 id="mq-h">{quest.title}</h2>
      <ul className="meta">
        {quest.confirmed ? <li><Calendar /> {fmtRange(quest.confirmed.start, quest.confirmed.end)}</li> : <li><Calendar /> Date not confirmed yet</li>}
        {quest.location && <li><MapPin /> {quest.location}</li>}
        {quest.confirmed && <li>{going} going</li>}
      </ul>
      <Link className="btn-link" to={`/g/${groupId}/plans#q-${quest.id}`}>See the plan</Link>
    </section>
  );
}

export function MemberList({ members, onChanged }) {
  const { groupId, isOrganizer } = useGroup();
  const [run, pending] = useAction();
  const promote = (m) => run(async () => { await api.post(`/groups/${groupId}/members/${m.id}/promote`); await onChanged(); }, { success: `${m.name} is now an organizer.` });
  return (
    <section className="card panel" aria-labelledby="members-h">
      <h2 id="members-h" className="h-sm">Members <span className="muted">({members.length})</span></h2>
      <ul className="members">
        {members.map((m) => (
          <li key={m.id}>
            <span className="avatar" aria-hidden="true">{m.name.slice(0, 1).toUpperCase()}</span>
            <span className="member-name">{m.name}{m.isMe && <span className="muted"> (you)</span>}</span>
            {m.role === 'organizer' && <Badge tone="green">Organizer</Badge>}
            {isOrganizer && m.role !== 'organizer' && (
              <button type="button" className="btn-link small" disabled={pending} onClick={() => promote(m)}>Make organizer<span className="sr-only">: {m.name}</span></button>
            )}
          </li>
        ))}
      </ul>
      <p className="muted small">Organizers choose winners, close voting, and confirm dates.</p>
    </section>
  );
}

export function ActivityFeed({ items }) {
  return (
    <section className="card panel" aria-labelledby="act-h">
      <h2 id="act-h" className="h-sm">Recent activity</h2>
      {items.length ? (
        <ol className="activity">
          {items.map((a) => (
            <li key={a.id}><span>{a.summary}</span> <time className="muted small" dateTime={a.at}>{relTime(a.at)}</time></li>
          ))}
        </ol>
      ) : <Empty title="Nothing yet">Activity shows up here as the group plans.</Empty>}
      <p className="muted small">Ballots and date-poll picks are never shown here.</p>
    </section>
  );
}
