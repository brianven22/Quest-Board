import { useEffect, useState } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import { useGroup } from '../components/GroupContext.jsx';
import { Empty, useToast } from '../components/ui.jsx';
import QuestCard from '../components/QuestCard.jsx';
import ExpensePanel from '../components/ExpensePanel.jsx';
import { RoundCard, MemberList, ActivityFeed } from '../components/BoardBits.jsx';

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

export function VotesPage() {
  const { board } = useOutletContext();
  const { groupId } = useGroup();
  const open = board.rounds.filter((r) => r.status === 'open');
  const closed = board.rounds.filter((r) => r.status === 'closed');
  return (
    <main id="main" tabIndex={-1} className="page tab-page">
      <TabHead title="Votes" sub="Everyone pitches a fully planned idea, ranks the pitches privately, then an organizer picks the winner.">
        <Link className="btn btn-primary" to={`/g/${groupId}/rounds/new`}>Start a vote</Link>
      </TabHead>
      {board.rounds.length === 0 && <Empty title="No votes yet">Start one for a big trip, a weekend plan, or Friday dinner.</Empty>}
      {open.length > 0 && <div className="vote-rows">{open.map((r) => <RoundCard key={r.id} round={r} />)}</div>}
      {closed.length > 0 && (
        <details className="closed-rounds" open={open.length === 0}>
          <summary>Closed votes ({closed.length})</summary>
          <div className="vote-rows">{closed.map((r) => <RoundCard key={r.id} round={r} />)}</div>
        </details>
      )}
    </main>
  );
}

const FILTERS = [
  ['all', 'All'],
  ['confirmed', 'Confirmed'],
  ['proposed', 'Picking dates'],
  ['unscheduled', 'No date yet'],
  ['someday', 'Someday'],
];

const STAGES = [
  ['confirmed', 'Confirmed', 'Date set. RSVP so everyone knows who’s coming.'],
  ['proposed', 'Picking dates', 'Tick every date you could make. Only totals are shown.'],
  ['unscheduled', 'No date yet', 'Suggest a date to get these moving.'],
];

export function PlansPage() {
  const { board, reload } = useOutletContext();
  const { groupId } = useGroup();
  const { hash } = useLocation();
  const [filter, setFilter] = useState('all');
  useEffect(() => { if (hash) setFilter('all'); }, [hash]);
  useScrollToHash(true);

  const order = { confirmed: 0, proposed: 1, unscheduled: 2 };
  const plans = board.quests.filter((q) => q.kind === 'side').sort((a, b) => order[a.state] - order[b.state]);
  const someday = board.quests.filter((q) => q.kind === 'log');
  const countOf = (k) => (k === 'all' ? plans.length + someday.length : k === 'someday' ? someday.length : plans.filter((q) => q.state === k).length);
  const shownPlans = filter === 'all' ? plans : filter === 'someday' ? [] : plans.filter((q) => q.state === filter);
  const showSomeday = filter === 'all' || filter === 'someday';

  return (
    <main id="main" tabIndex={-1} className="page tab-page">
      <TabHead title="Plans" sub="Dated plans: pick the dates you can make, an organizer confirms one, then RSVP.">
        <div className="actions">
          <Link className="btn btn-primary" to={`/g/${groupId}/quests/new?kind=side`}>Add a plan</Link>
          <Link className="btn btn-secondary" to={`/g/${groupId}/quests/new?kind=log`}>Add a someday idea</Link>
        </div>
      </TabHead>

      <div className="filters" role="group" aria-label="Filter plans">
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {label} <span className="chip-count">{countOf(k)}</span>
          </button>
        ))}
      </div>

      {filter === 'all' && plans.length === 0 && (
        <Empty title="No plans yet">Add one, or turn a winning pitch into a plan.</Empty>
      )}
      {filter === 'all' && plans.length > 0 && (
        <div className="stage-board">
          {STAGES.map(([state, title, sub]) => {
            const list = plans.filter((q) => q.state === state);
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
      {filter !== 'all' && filter !== 'someday' && (
        shownPlans.length
          ? <div className="cards">{shownPlans.map((q) => <QuestCard key={q.id} quest={q} onChanged={reload} />)}</div>
          : <Empty title="Nothing here">Try another filter.</Empty>
      )}

      {showSomeday && (
        <section aria-labelledby="someday-h" className="board-section someday">
          <div className="stage-head">
            <h2 id="someday-h">Someday <span className="muted">({someday.length})</span></h2>
            <p className="section-sub">Ideas you’d like to do eventually. No dates needed.</p>
          </div>
          {someday.length
            ? <div className="cards">{someday.map((q) => <QuestCard key={q.id} quest={q} onChanged={reload} />)}</div>
            : <Empty title="No someday ideas yet">Jot down things you’d love to do one day.</Empty>}
        </section>
      )}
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
