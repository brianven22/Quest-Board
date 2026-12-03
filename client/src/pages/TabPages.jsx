import { useEffect, useState } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import { useGroup } from '../components/GroupContext.jsx';
import { Empty, useToast } from '../components/ui.jsx';
import QuestCard from '../components/QuestCard.jsx';
import ExpensePanel from '../components/ExpensePanel.jsx';
import { MemberList, ActivityFeed } from '../components/BoardBits.jsx';
import CouncilCard from '../components/CouncilCard.jsx';

function TabHead({ title, sub, children }) {
  return (
    <header className="tab-head section-head">
      <div>
        <h1>{title}</h1>
        {sub && <p className="section-sub">{sub}</p>}
      </div>
      {children}
    </header>
  );
}

/** Scrolls to #q-<id> after the cards render (links from For you and the calendar). */
function useScrollToHash(ready) {
  const { hash } = useLocation();
  useEffect(() => {
    if (!ready || !hash) return;
    const el = document.getElementById(hash.slice(1));
    if (el) {
      el.scrollIntoView({ block: 'center' });
      el.closest('article')?.classList.add('flash');
      setTimeout(() => el.closest('article')?.classList.remove('flash'), 1600);
    }
  }, [hash, ready]);
}

export function MainQuestsPage() {
  const { board, reload } = useOutletContext();
  const { groupId } = useGroup();
  useScrollToHash(true);
  const mains = board.quests.filter((q) => q.isMain);
  return (
    <main id="main" tabIndex={-1} className="page tab-page">
      <TabHead title="Main Quests" sub="The big, all-out trips. Plan them in full: where, when, housing, travel, itinerary and costs.">
        <Link className="btn btn-primary" to={`/g/${groupId}/main/new`}>+ Main Quest</Link>
      </TabHead>
      {mains.length
        ? <div className="main-list">{mains.map((q) => <QuestCard key={q.id} quest={q} onChanged={reload} expanded />)}</div>
        : <Empty title="No Main Quests yet">Plan the group’s big trip with <Link to={`/g/${groupId}/main/new`}>+ Main Quest</Link>.</Empty>}
    </main>
  );
}

const FILTERS = [
  ['all', 'All'],
  ['confirmed', 'Confirmed'],
  ['proposed', 'Picking dates'],
  ['unscheduled', 'No date yet'],
];

const STAGES = [
  ['confirmed', 'Confirmed', 'Date set. RSVP so everyone knows who’s coming.'],
  ['proposed', 'Picking dates', 'Tick every date you could make. Only totals are shown.'],
  ['unscheduled', 'No date yet', 'Suggest a date to get these moving.'],
];

export function SideQuestsPage() {
  const { board, reload } = useOutletContext();
  const { groupId } = useGroup();
  const { hash } = useLocation();
  const [filter, setFilter] = useState('all');
  useEffect(() => { if (hash) setFilter('all'); }, [hash]);
  useScrollToHash(true);

  const councils = board.rounds.filter((r) => r.status === 'open' && !r.winner);
  const pastCouncils = board.rounds.filter((r) => !(r.status === 'open' && !r.winner));
  const quests = board.quests.filter((q) => q.kind === 'side' && !q.isMain);
  const countOf = (k) => (k === 'all' ? quests.length : quests.filter((q) => q.state === k).length);
  const g = `/g/${groupId}`;

  return (
    <main id="main" tabIndex={-1} className="page tab-page">
      <TabHead title="Side Quests" sub="Outings and gatherings. Add one directly, or call a Council to let the group vote.">
        <div className="actions">
          <Link className="btn btn-primary" to={`${g}/quests/new?kind=side`}>+ Side Quest</Link>
          <Link className="btn btn-secondary" to={`${g}/councils/new`}>+ Call a Council</Link>
        </div>
      </TabHead>

      <section aria-labelledby="councils-h" className="board-section councils">
        <div className="stage-head">
          <h2 id="councils-h">Councils in session <span className="muted">({councils.length})</span></h2>
          <p className="section-sub">The group is deciding. Vote, or add an alternative. An organizer locks in the winner.</p>
        </div>
        {councils.length
          ? <div className="cards council-cards">{councils.map((r) => <CouncilCard key={r.id} round={r} onChanged={reload} />)}</div>
          : <p className="stage-empty muted small">No Councils right now. <Link to={`${g}/councils/new`}>Call one</Link> when the group needs to decide.</p>}
      </section>

      <div className="filters" role="group" aria-label="Filter Side Quests">
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {label} <span className="chip-count">{countOf(k)}</span>
          </button>
        ))}
      </div>

      {quests.length === 0 && <Empty title="No Side Quests yet">Add one directly, or call a Council and lock in the winner.</Empty>}
      {filter === 'all' && quests.length > 0 && (
        <div className="stage-board">
          {STAGES.map(([state, title, sub]) => {
            const list = quests.filter((q) => q.state === state);
            return (
              <section key={state} aria-labelledby={`stage-${state}`} className={`board-section stage stage-${state} ${list.length ? '' : 'is-empty'}`}>
                <div className="stage-head">
                  <h2 id={`stage-${state}`}>{title} <span className="muted">({list.length})</span></h2>
                  <p className="section-sub">{sub}</p>
                </div>
                {list.length
                  ? <div className="cards stage-cards">{list.map((q) => <QuestCard key={q.id} quest={q} onChanged={reload} />)}</div>
                  : <p className="stage-empty muted small">Nothing here right now.</p>}
              </section>
            );
          })}
        </div>
      )}
      {filter !== 'all' && (() => {
        const list = quests.filter((q) => q.state === filter);
        return list.length
          ? <div className="cards">{list.map((q) => <QuestCard key={q.id} quest={q} onChanged={reload} />)}</div>
          : <Empty title="Nothing here">Try another filter.</Empty>;
      })()}

      {pastCouncils.length > 0 && (
        <details className="closed-rounds">
          <summary>Past Councils ({pastCouncils.length})</summary>
          <div className="cards council-cards">{pastCouncils.map((r) => <CouncilCard key={r.id} round={r} onChanged={reload} />)}</div>
        </details>
      )}
    </main>
  );
}

export function QuestLogPage() {
  const { board, reload } = useOutletContext();
  const { groupId } = useGroup();
  useScrollToHash(true);
  const log = board.quests.filter((q) => q.kind === 'log');
  const g = `/g/${groupId}`;
  return (
    <main id="main" tabIndex={-1} className="page tab-page">
      <TabHead title="Quest Log" sub="Someday ideas. No dates needed. When one is ready, make it a Side Quest or call a Council.">
        <Link className="btn btn-primary" to={`${g}/quests/new?kind=log`}>+ Add an idea</Link>
      </TabHead>
      {log.length ? (
        <div className="cards">
          {log.map((q) => (
            <div key={q.id} className="log-item">
              <QuestCard quest={q} onChanged={reload} />
              <div className="log-actions">
                <Link className="btn btn-secondary btn-sm" to={`${g}/quests/new?kind=side&title=${encodeURIComponent(q.title)}&location=${encodeURIComponent(q.location)}&details=${encodeURIComponent(q.details)}`}>
                  Make it a Side Quest<span className="sr-only">: {q.title}</span>
                </Link>
                <Link className="btn btn-ghost btn-sm" to={`${g}/councils/new?option=${encodeURIComponent(q.title)}&notes=${encodeURIComponent(q.details)}`}>
                  Call a Council<span className="sr-only"> about {q.title}</span>
                </Link>
              </div>
            </div>
          ))}
        </div>
      ) : <Empty title="The Quest Log is empty">Jot down things you’d love to do one day.</Empty>}
    </main>
  );
}

export function MoneyPage() {
  const { board, reload } = useOutletContext();
  return (
    <main id="main" tabIndex={-1} className="page tab-page money-page">
      <TabHead title="Money" sub="Shared costs, recorded by hand. Nothing is charged, split or settled automatically." />
      <ExpensePanel expenses={board.expenses} subtotals={board.expenseSubtotals} onChanged={reload} />
    </main>
  );
}

export function MembersPage() {
  const { board, reload } = useOutletContext();
  const { group } = useGroup();
  const toast = useToast();
  const link = `${window.location.origin}/join/${group.inviteCode}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast('Invite link copied.'); } catch { toast(`Copy failed. The invite link is ${link}`, 'error'); }
  };
  return (
    <main id="main" tabIndex={-1} className="page tab-page narrow-tab">
      <TabHead title={group.name} sub={`Trip year ${group.tripYear} · ${board.members.length} ${board.members.length === 1 ? 'member' : 'members'}`} />
      <section className="card panel invite-panel" aria-labelledby="invite-h">
        <h2 id="invite-h" className="h-sm">Invite friends</h2>
        <p className="small">Share this link, or have them enter the code on the home page.</p>
        <p className="code-line"><code>{group.inviteCode}</code></p>
        <div className="row">
          <input className="link-input" readOnly value={link} aria-label="Invite link" onFocus={(e) => e.target.select()} />
          <button type="button" className="btn btn-secondary" onClick={copy}>Copy link</button>
        </div>
      </section>
      <MemberList members={board.members} onChanged={reload} />
      <ActivityFeed items={board.activity} />
    </main>
  );
}
