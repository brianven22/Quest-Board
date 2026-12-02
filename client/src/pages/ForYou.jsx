import { Link, useOutletContext } from 'react-router-dom';
import { useGroup } from '../components/GroupContext.jsx';
import { Empty } from '../components/ui.jsx';
import { MainQuestBanner } from '../components/BoardBits.jsx';
import { computeForYou } from '../forYou.js';
import { fmtRange, relTime } from '../format.js';
import { Calendar, MapPin } from '../components/icons.jsx';

const KIND_LABEL = {
  rank: 'Vote', draft: 'Draft', 'pick-dates': 'Dates', rsvp: 'RSVP',
  'choose-winner': 'Organizer', 'make-plan': 'Organizer', 'confirm-date': 'Organizer',
};

export default function ForYou() {
  const { board } = useOutletContext();
  const { groupId, me } = useGroup();
  const { needs, comingUp, bigTrip } = computeForYou(board);
  const g = `/g/${groupId}`;

  return (
    <main id="main" tabIndex={-1} className="page tab-page">
      <header className="tab-head">
        <h1>Hi, {me.name}</h1>
        <p className="section-sub">What needs you, and what’s coming up.</p>
      </header>

      <MainQuestBanner quest={bigTrip} />

      <section aria-labelledby="needs-h" className="board-section">
        <h2 id="needs-h">Needs you {needs.length > 0 && <span className="count-pill">{needs.length}</span>}</h2>
        {needs.length ? (
          <ul className="needs">
            {needs.map((n) => (
              <li key={`${n.kind}-${n.href}`}>
                <Link to={n.href} className={`need need-${n.kind}`}>
                  <span className="need-kind">{KIND_LABEL[n.kind]}</span>
                  <span className="need-main">
                    <span className="need-title">{n.title}</span>
                    <span className="need-detail">{n.detail}</span>
                  </span>
                  <span className="need-go" aria-hidden="true">›</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="You’re all caught up">
            <div className="quick-actions">
              <Link className="btn btn-primary btn-sm" to={`${g}/rounds/new`}>Start a vote</Link>
              <Link className="btn btn-secondary btn-sm" to={`${g}/quests/new?kind=side`}>Add a plan</Link>
              <Link className="btn btn-ghost btn-sm" to={`${g}/members`}>Invite friends</Link>
            </div>
          </Empty>
        )}
      </section>

      <section aria-labelledby="up-h" className="board-section">
        <div className="section-head">
          <h2 id="up-h">Coming up</h2>
          <Link className="btn-link small" to={`${g}/calendar`}>Calendar</Link>
        </div>
        {comingUp.length ? (
          <ul className="coming-up">
            {comingUp.map((q) => (
              <li key={q.id}>
                <Link to={`${g}/plans#q-${q.id}`} className="card upcoming">
                  <span className="upcoming-title">{q.title}</span>
                  <span className="meta">
                    <span><Calendar /> {fmtRange(q.confirmed.start, q.confirmed.end)}</span>
                    {q.location && <span><MapPin /> {q.location}</span>}
                    <span>{q.rsvp.going.length} going</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <Empty title="Nothing confirmed yet">Plans show up here once an organizer confirms a date.</Empty>}
      </section>

      <section aria-labelledby="recent-h" className="board-section">
        <div className="section-head">
          <h2 id="recent-h">Recent activity</h2>
          <Link className="btn-link small" to={`${g}/members`}>See all</Link>
        </div>
        {board.activity.length ? (
          <ol className="activity">
            {board.activity.slice(0, 5).map((a) => (
              <li key={a.id}><span>{a.summary}</span> <time className="muted small" dateTime={a.at}>{relTime(a.at)}</time></li>
            ))}
          </ol>
        ) : <p className="muted">Nothing yet.</p>}
      </section>
    </main>
  );
}
