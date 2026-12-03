import { useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useResource, useAction, LoadingBlock, ErrorBlock, Badge, Empty, AsyncButton } from '../components/ui.jsx';
import { useGroup } from '../components/GroupContext.jsx';
import { PITCH_TYPES, fmtDate, plural } from '../format.js';
import ReactionMenu from '../components/ReactionMenu.jsx';
import RankBallot from '../components/RankBallot.jsx';
import { MissingHint, CostSummary, keyFacts } from '../components/PitchBits.jsx';
import { Lock } from '../components/icons.jsx';
import { AddOptionForm } from '../components/CouncilCard.jsx';

function PitchCard({ pitch, round, onPickWinner, picking }) {
  const { groupId, isOrganizer } = useGroup();
  const facts = keyFacts(round.pitchType, pitch.details);
  const isWinner = round.winner?.id === pitch.id;
  return (
    <article className={`card pitch-card ${pitch.status === 'draft' ? 'is-draft' : ''} ${isWinner ? 'is-winner' : ''}`} aria-labelledby={`p-${pitch.id}`}>
      <header className="card-head">
        <h3 id={`p-${pitch.id}`} className="card-title">
          <Link to={`/g/${groupId}/rounds/${round.id}/pitches/${pitch.id}`}>{pitch.title}</Link>
        </h3>
        <div className="badges">
          {pitch.status === 'draft' && <Badge tone="dark"><Lock /> Draft · only you</Badge>}
          {isWinner && <Badge tone="gold">Winner</Badge>}
        </div>
      </header>
      <p className="muted small">Pitched by {pitch.author.name}{pitch.isMine ? ' (you)' : ''}</p>
      {facts.length > 0 && <p className="facts">{facts.join(' · ')}</p>}
      <p className="card-body clamp">{pitch.body}</p>
      <CostSummary costs={pitch.details.costs} />
      <MissingHint type={round.pitchType} details={pitch.details} />
      <footer className="card-foot">
        {pitch.reactions && <ReactionMenu targetType="pitch" targetId={pitch.id} summary={pitch.reactions} label={pitch.title} />}
        <div className="card-actions">
          <Link className="btn-link small" to={`/g/${groupId}/rounds/${round.id}/pitches/${pitch.id}`}>Read full pitch<span className="sr-only">: {pitch.title}</span></Link>
          {pitch.isMine && round.status === 'open' && (
            <Link className="btn-link small" to={`/g/${groupId}/rounds/${round.id}/pitches/${pitch.id}/edit`}>Edit<span className="sr-only"> {pitch.title}</span></Link>
          )}
          {isOrganizer && pitch.status === 'published' && !isWinner && !round.questId && (
            <button type="button" className="btn btn-secondary btn-sm" disabled={picking} onClick={() => onPickWinner(pitch)}>Choose as winner<span className="sr-only">: {pitch.title}</span></button>
          )}
        </div>
      </footer>
    </article>
  );
}

function Results({ results, pitches }) {
  const title = Object.fromEntries(pitches.map((p) => [p.id, p.title]));
  if (!results.ballotCount) return <p className="muted">No ballots yet.</p>;
  return (
    <div className="results">
      <p>{plural(results.ballotCount, 'ballot')} counted with instant runoff. These totals are advisory: an organizer chooses the winner.</p>
      {results.rounds.map((r, i) => (
        <div key={i} className="result-round">
          <h4>Count {i + 1}{r.exhausted ? <span className="muted small"> · {r.exhausted} ballot{r.exhausted === 1 ? '' : 's'} with no remaining choices</span> : null}</h4>
          <ul className="bars">
            {Object.entries(r.counts).sort((a, b) => b[1] - a[1]).map(([id, n]) => {
              const pct = results.ballotCount ? Math.round((n / results.ballotCount) * 100) : 0;
              return (
                <li key={id}>
                  <span className="bar-label">{title[id] ?? 'Removed pitch'}{r.eliminated.includes(id) && <span className="muted small"> (eliminated)</span>}</span>
                  <span className="bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
                  <span className="bar-n">{n}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {results.leader && <p><strong>Currently leading:</strong> {title[results.leader]}</p>}
      {results.tied.length > 0 && <p><strong>Tied:</strong> {results.tied.map((id) => title[id]).join(', ')}</p>}
    </div>
  );
}

export default function RoundPage() {
  const { roundId } = useParams();
  const { groupId, isOrganizer, me } = useGroup();
  const { reload: reloadBoard } = useOutletContext();
  const nav = useNavigate();
  const { data, error, loading, reload } = useResource(`/groups/${groupId}/rounds/${roundId}`);
  const [run, pending] = useAction();
  const [adding, setAdding] = useState(false);

  if (error && !data) return <main id="main" tabIndex={-1} className="page"><ErrorBlock error={error} onRetry={reload} /></main>;
  if (!data) return <main id="main" tabIndex={-1} className="page"><LoadingBlock label="Loading the Council…" /></main>;

  const { round, pitches, myBallot, results } = data;
  const published = pitches.filter((p) => p.status === 'published');
  const drafts = pitches.filter((p) => p.status === 'draft');
  const mineCount = pitches.filter((p) => p.isMine).length;
  const canPitch = round.status === 'open' && (round.limitMode === 'unlimited' || mineCount === 0);
  const isQuick = round.pitchType !== 'trip';
  const base = `/groups/${groupId}/rounds/${roundId}`;
  const refresh = async () => { await reload(); reloadBoard(); };

  const setStatus = (status) => run(async () => { await api.put(`${base}/status`, { status }); await refresh(); },
    { success: status === 'closed' ? 'Voting closed.' : 'Voting reopened.' });
  const pickWinner = (p) => run(async () => { await api.put(`${base}/winner`, { pitchId: p.id }); await refresh(); },
    { success: `"${p.title}" is the winner. You can now make it a Side Quest.` });
  const clearWinner = () => run(async () => { await api.put(`${base}/winner`, { pitchId: null }); await refresh(); }, { success: 'Winner cleared.' });
  const makeQuest = () => run(async () => { const r = await api.post(`${base}/make-quest`); await refresh(); return r; },
    { success: 'Side Quest created. Next: pick dates on its card.' });
  const del = () => {
    if (!window.confirm(`Delete the Council "${round.title}" and all its options and votes?`)) return;
    run(async () => { await api.del(base); reloadBoard(); nav(`/g/${groupId}/side-quests`); }, { success: 'Council deleted.' });
  };

  return (
    <main id="main" tabIndex={-1} className="page round-page">
      <p><Link to={`/g/${groupId}/side-quests`}>← Side Quests</Link></p>
      <header className="page-head">
        <div>
          <p className="eyebrow">Council{isQuick ? '' : ` · ${PITCH_TYPES[round.pitchType].label} pitches`}</p>
          <h1>{round.title}</h1>
          {round.description && <p className="lede">{round.description}</p>}
          <ul className="meta">
            <li><Badge tone={round.status === 'open' ? 'green' : 'dark'}>{round.status === 'open' ? 'Voting open' : 'Voting closed'}</Badge></li>
            <li>{plural(published.length, 'option')}</li>
            <li>{plural(round.ballotCount, 'vote')} cast</li>
            {round.deadline && <li>Suggested deadline: {fmtDate(round.deadline, { year: 'numeric' })} <span className="muted">(informational; voting stays open until an organizer closes it)</span></li>}
          </ul>
        </div>
        <ReactionMenu targetType="round" targetId={round.id} summary={round.reactions} label={round.title} />
      </header>

      {(round.winner || isOrganizer) && (
        <section className="card panel organizer-panel" aria-labelledby="decide-h">
          <h2 id="decide-h" className="h-sm">Decision</h2>
          {round.winner ? (
            <p>Locked in: <strong>{round.winner.title}</strong>{round.questId && <> · <Link to={`/g/${groupId}/side-quests#q-${round.questId}`}>now a Side Quest</Link></>}</p>
          ) : <p className="muted">No winner chosen yet. {isOrganizer ? 'Review the results, then choose the winner on an option.' : 'An organizer will choose after reviewing the results.'}</p>}
          {isOrganizer && (
            <div className="actions wrap">
              {round.status === 'open'
                ? <AsyncButton className="btn btn-secondary" pending={pending} onClick={() => setStatus('closed')}>Close voting</AsyncButton>
                : <AsyncButton className="btn btn-secondary" pending={pending} onClick={() => setStatus('open')}>Reopen voting</AsyncButton>}
              {round.winner && !round.questId && <>
                <AsyncButton pending={pending} onClick={makeQuest} pendingText="Creating…">Make it a Side Quest</AsyncButton>
                <button type="button" className="btn btn-ghost" disabled={pending} onClick={clearWinner}>Clear winner</button>
              </>}
            </div>
          )}
        </section>
      )}

      <div className="round-grid">
        <section aria-labelledby="pitches-h" className="board-section">
          <div className="section-head">
            <h2 id="pitches-h">Options</h2>
            {canPitch && !isQuick && <Link className="btn btn-primary" to={`/g/${groupId}/rounds/${round.id}/pitches/new`}>Write a pitch</Link>}
          </div>
          {round.status === 'open' && !canPitch && <p className="muted small">This Council allows one pitch each, and you have yours.</p>}
          {isQuick && round.status === 'open' && !round.winner && (adding
            ? <AddOptionForm roundId={round.id} onAdded={async () => { setAdding(false); await refresh(); }} onCancel={() => setAdding(false)} />
            : <p><button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding(true)}>+ Add an alternative</button></p>)}
          {drafts.length > 0 && (
            <div className="drafts" aria-label="Your drafts">
              <p className="small"><Lock /> <strong>Your drafts</strong> are visible only to you until you publish them.</p>
              <div className="cards">{drafts.map((p) => <PitchCard key={p.id} pitch={p} round={round} onPickWinner={pickWinner} picking={pending} />)}</div>
            </div>
          )}
          {published.length ? (
            <div className="cards">{published.map((p) => <PitchCard key={p.id} pitch={p} round={round} onPickWinner={pickWinner} picking={pending} />)}</div>
          ) : <Empty title="No options yet">{round.status === 'open' ? 'Add the first option.' : 'This Council closed without options.'}</Empty>}
        </section>

        <div className="stack">
          <section className="card panel" aria-labelledby="ballot-h">
            <h2 id="ballot-h" className="h-sm">Your vote</h2>
            <RankBallot roundId={round.id} pitches={published} myBallot={myBallot} open={round.status === 'open'} onSaved={refresh} />
          </section>
          <section className="card panel" aria-labelledby="results-h" aria-busy={loading || undefined}>
            <h2 id="results-h" className="h-sm">Group results</h2>
            <Results results={results} pitches={published} />
          </section>
          {(isOrganizer || round.author.id === me.id) && (
            <p className="small">
              <Link to={`/g/${groupId}/rounds/${round.id}/edit`}>Edit Council details</Link>{' · '}
              <button type="button" className="btn-link small danger" onClick={del} disabled={pending}>Delete Council</button>
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
