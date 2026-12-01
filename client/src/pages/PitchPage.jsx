import { Link, useNavigate, useParams, useOutletContext } from 'react-router-dom';
import { api } from '../api.js';
import { useResource, useAction, LoadingBlock, ErrorBlock, Badge } from '../components/ui.jsx';
import { useGroup } from '../components/GroupContext.jsx';
import { PITCH_TYPES, fmtWhen } from '../format.js';
import ReactionMenu from '../components/ReactionMenu.jsx';
import { PitchDetails, MissingHint } from '../components/PitchBits.jsx';
import { Lock } from '../components/icons.jsx';

export default function PitchPage() {
  const { roundId, pitchId } = useParams();
  const { groupId, isOrganizer } = useGroup();
  const { reload: reloadBoard } = useOutletContext();
  const nav = useNavigate();
  const { data, error, reload } = useResource(`/groups/${groupId}/rounds/${roundId}/pitches/${pitchId}`);
  const [run, pending] = useAction();

  if (error && !data) return <main id="main" tabIndex={-1} className="page narrow"><p><Link to={`/g/${groupId}/rounds/${roundId}`}>← Back to the round</Link></p><ErrorBlock error={error} onRetry={reload} /></main>;
  if (!data) return <main id="main" tabIndex={-1} className="page"><LoadingBlock label="Loading the pitch…" /></main>;
  const { pitch, round } = data;

  const del = () => {
    if (!window.confirm(`Delete the pitch "${pitch.title}"? It will be removed from everyone’s ranking.`)) return;
    run(async () => { await api.del(`/groups/${groupId}/rounds/${roundId}/pitches/${pitchId}`); reloadBoard(); nav(`/g/${groupId}/rounds/${roundId}`); }, { success: 'Pitch deleted.' });
  };

  return (
    <main id="main" tabIndex={-1} className="page narrow pitch-page">
      <p><Link to={`/g/${groupId}/rounds/${roundId}`}>← {round.title}</Link></p>
      <article className="card panel">
        <p className="eyebrow">{PITCH_TYPES[round.pitchType].label} pitch by {pitch.author.name}</p>
        <h1>{pitch.title}</h1>
        {pitch.status === 'draft' && <p><Badge tone="dark"><Lock /> Draft · only you can see this</Badge></p>}
        <p className="lede pre">{pitch.body}</p>
        <PitchDetails type={round.pitchType} d={pitch.details} />
        <MissingHint type={round.pitchType} details={pitch.details} />
        <p className="muted small">Last updated {fmtWhen(pitch.updatedAt)}</p>
        <footer className="card-foot">
          {pitch.reactions && <ReactionMenu targetType="pitch" targetId={pitch.id} summary={pitch.reactions} label={pitch.title} />}
          <div className="card-actions">
            {pitch.isMine && round.status === 'open' && <Link className="btn btn-secondary btn-sm" to={`/g/${groupId}/rounds/${roundId}/pitches/${pitchId}/edit`}>Edit pitch</Link>}
            {(pitch.isMine || isOrganizer) && <button type="button" className="btn-link small danger" disabled={pending} onClick={del}>Delete pitch</button>}
          </div>
        </footer>
      </article>
    </main>
  );
}
