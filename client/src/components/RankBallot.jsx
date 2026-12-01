import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAction, AsyncButton } from './ui.jsx';
import { useGroup } from './GroupContext.jsx';
import { ArrowUp, ArrowDown, Lock } from './icons.jsx';

/**
 * Private ranked-choice ballot. Keyboard-friendly: every reorder is a button,
 * and each move is announced through a polite live region.
 */
export default function RankBallot({ roundId, pitches, myBallot, open, onSaved }) {
  const { groupId } = useGroup();
  const byId = Object.fromEntries(pitches.map((p) => [p.id, p]));
  const [ranking, setRanking] = useState(() => (myBallot || []).filter((id) => byId[id]));
  const [announce, setAnnounce] = useState('');
  const [run, pending] = useAction();

  useEffect(() => { setRanking((myBallot || []).filter((id) => byId[id])); }, [myBallot, pitches.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const saved = JSON.stringify((myBallot || []).filter((id) => byId[id]));
  const dirty = JSON.stringify(ranking) !== saved;
  const unranked = pitches.filter((p) => !ranking.includes(p.id));

  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= ranking.length) return;
    const next = [...ranking];
    [next[i], next[j]] = [next[j], next[i]];
    setRanking(next);
    setAnnounce(`${byId[next[j]].title} moved to position ${j + 1} of ${next.length}.`);
    requestAnimationFrame(() => document.getElementById(`rank-${next[j]}-${dir < 0 ? 'up' : 'down'}`)?.focus());
  };
  const add = (id) => { setRanking((r) => [...r, id]); setAnnounce(`${byId[id].title} added at position ${ranking.length + 1}.`); };
  const remove = (id) => { setRanking((r) => r.filter((x) => x !== id)); setAnnounce(`${byId[id].title} removed from your ranking.`); };

  const save = () => run(async () => {
    await api.put(`/groups/${groupId}/rounds/${roundId}/ballot`, { rankings: ranking });
    await onSaved();
  }, { success: ranking.length ? 'Your ranking is saved. Only you can see it.' : 'Your ballot was cleared.' });

  if (!pitches.length) return <p className="muted">No published pitches to rank yet.</p>;

  return (
    <div className="ballot">
      <p className="muted small"><Lock /> Your ballot is private. The group sees totals only, never how you ranked.</p>
      <div className="sr-only" aria-live="polite">{announce}</div>
      <h3 className="h-sm">Your ranking</h3>
      {ranking.length === 0 && <p className="muted small">Add pitches below in your order of preference. You can leave pitches unranked.</p>}
      <ol className="rank-list">
        {ranking.map((id, i) => (
          <li key={id} className="rank-item">
            <span className="rank-pos" aria-hidden="true">{i + 1}</span>
            <span className="rank-title">{byId[id].title}</span>
            {open && (
              <span className="rank-btns">
                <button id={`rank-${id}-up`} type="button" className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${byId[id].title} up`}><ArrowUp /></button>
                <button id={`rank-${id}-down`} type="button" className="icon-btn" disabled={i === ranking.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${byId[id].title} down`}><ArrowDown /></button>
                <button type="button" className="btn-link small" onClick={() => remove(id)}>Remove<span className="sr-only"> {byId[id].title}</span></button>
              </span>
            )}
          </li>
        ))}
      </ol>
      {open && unranked.length > 0 && (
        <>
          <h3 className="h-sm">Not ranked</h3>
          <ul className="unranked">
            {unranked.map((p) => (
              <li key={p.id}>
                <span>{p.title}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => add(p.id)}>Add to ranking<span className="sr-only">: {p.title}</span></button>
              </li>
            ))}
          </ul>
        </>
      )}
      {open ? (
        <div className="actions">
          <AsyncButton type="button" pending={pending} disabled={!dirty} onClick={save}>{myBallot ? 'Update my ranking' : 'Submit my ranking'}</AsyncButton>
          {dirty && <span className="muted small" role="status">Unsaved changes</span>}
        </div>
      ) : <p className="notice">Voting is closed. An organizer can reopen it.</p>}
    </div>
  );
}
