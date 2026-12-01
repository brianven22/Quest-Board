import { Link, useOutletContext } from 'react-router-dom';
import { useGroup } from '../components/GroupContext.jsx';
import { Empty, Ornament } from '../components/ui.jsx';
import QuestCard from '../components/QuestCard.jsx';
import ExpensePanel from '../components/ExpensePanel.jsx';
import { RoundCard, MainQuestBanner, MemberList, ActivityFeed } from '../components/BoardBits.jsx';

export default function Board() {
  const { board, reload } = useOutletContext();
  const { groupId } = useGroup();
  const side = board.quests.filter((q) => q.kind === 'side');
  const log = board.quests.filter((q) => q.kind === 'log');
  const main = board.quests.find((q) => q.isMainQuest);
  const openRounds = board.rounds.filter((r) => r.status === 'open');
  const closedRounds = board.rounds.filter((r) => r.status === 'closed');
  const stateOrder = { confirmed: 0, proposed: 1, unscheduled: 2 };
  side.sort((a, b) => stateOrder[a.state] - stateOrder[b.state]);

  return (
    <main id="main" tabIndex={-1} className="page board">
      <h1 className="sr-only">{board.group.name} board</h1>
      <div className="board-grid">
        <div className="board-main">
          <MainQuestBanner quest={main} />

          <section aria-labelledby="rounds-h" className="board-section">
            <div className="section-head">
              <div>
                <h2 id="rounds-h">Pitch Rounds</h2>
                <p className="section-sub">Everyone pitches a fully planned idea, ranks the pitches privately, and an organizer picks the winner.</p>
              </div>
              <Link className="btn btn-primary" to={`/g/${groupId}/rounds/new`}>Open a round</Link>
            </div>
            {board.rounds.length === 0 && (
              <Empty title="No pitch rounds yet">Open one for a big trip, a weekend plan, or Friday dinner.</Empty>
            )}
            <div className="cards">{openRounds.map((r) => <RoundCard key={r.id} round={r} />)}</div>
            {closedRounds.length > 0 && (
              <details className="closed-rounds">
                <summary>Closed rounds ({closedRounds.length})</summary>
                <div className="cards">{closedRounds.map((r) => <RoundCard key={r.id} round={r} />)}</div>
              </details>
            )}
          </section>

          <Ornament />

          <section aria-labelledby="side-h" className="board-section">
            <div className="section-head">
              <div>
                <h2 id="side-h">Side Quests</h2>
                <p className="section-sub">Dated outings and gatherings. Pick your possible dates privately; an organizer confirms; then RSVP.</p>
              </div>
              <Link className="btn btn-primary" to={`/g/${groupId}/quests/new?kind=side`}>Add a Side Quest</Link>
            </div>
            {side.length ? (
              <div className="cards">{side.map((q) => <QuestCard key={q.id} quest={q} onChanged={reload} />)}</div>
            ) : <Empty title="No Side Quests yet">Add one, or turn a winning pitch into a quest.</Empty>}
          </section>

          <Ornament />

          <section aria-labelledby="log-h" className="board-section">
            <div className="section-head">
              <div>
                <h2 id="log-h">Quest Log</h2>
                <p className="section-sub">Someday ideas. No dates needed.</p>
              </div>
              <Link className="btn btn-secondary" to={`/g/${groupId}/quests/new?kind=log`}>Add to the Quest Log</Link>
            </div>
            {log.length ? (
              <div className="cards">{log.map((q) => <QuestCard key={q.id} quest={q} onChanged={reload} />)}</div>
            ) : <Empty title="The Quest Log is empty">Jot down ideas you hope to do someday.</Empty>}
          </section>
        </div>

        <aside className="board-side" aria-label="Group details">
          <MemberList members={board.members} onChanged={reload} />
          <ExpensePanel expenses={board.expenses} subtotals={board.expenseSubtotals} onChanged={reload} />
          <ActivityFeed items={board.activity} />
        </aside>
      </div>
    </main>
  );
}
