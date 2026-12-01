import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, newKey } from '../api.js';
import { Field, AsyncButton, useAction, useResource, LoadingBlock, ErrorBlock, Ornament } from '../components/ui.jsx';

export default function JoinPage() {
  const { code } = useParams();
  const nav = useNavigate();
  const { data, error, loading, reload } = useResource(`/invites/${encodeURIComponent(code)}`);
  const [name, setName] = useState(''); // always starts blank; never defaults to "Guest"
  const [err, setErr] = useState('');
  const [run, pending] = useAction();
  const key = useRef(newKey());

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setErr('Enter your name so the group knows who you are.'); return; }
    setErr('');
    const out = await run(() => api.post(`/invites/${encodeURIComponent(code)}/join`, { displayName: name }, { key: key.current }), {
      success: `Welcome, ${name.trim()}!`,
      onError: (x) => setErr(x.fields?.displayName || ''),
    });
    if (out) nav(`/g/${out.groupId}`);
  };

  return (
    <main id="main" tabIndex={-1} className="page narrow">
      <p><Link to="/">← The Quest Board</Link></p>
      {loading && !data && <LoadingBlock label="Looking up the invite…" />}
      {error && <ErrorBlock error={error} onRetry={error.status === 404 ? undefined : reload} />}
      {error?.status === 404 && <p><Link to="/">Back to the start</Link> to try another code.</p>}
      {data && (
        <section className="card panel">
          <p className="eyebrow">{data.group.isSample ? 'Sample group' : 'You’re invited'}</p>
          <h1>{data.group.name}</h1>
          <p className="muted">Trip year {data.group.tripYear} · {data.group.memberCount} {data.group.memberCount === 1 ? 'member' : 'members'}</p>
          <Ornament />
          {data.group.isSample && (
            <p className="notice">This is a shared demo with fictional content. Other visitors can see what you add. In the sample, everyone who joins is an organizer, so you can try every feature.</p>
          )}
          {data.me ? (
            <>
              <p>You’re already in this group as <strong>{data.me.name}</strong>.</p>
              <Link className="btn btn-primary" to={`/g/${data.group.id}`}>Open the board</Link>
            </>
          ) : (
            <form onSubmit={submit} noValidate>
              <Field
                label="Your name"
                hint="Shown to everyone in the group. You can change it later."
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                error={err}
                maxLength={40}
                autoComplete="nickname"
              />
              <AsyncButton type="submit" pending={pending} pendingText="Joining…">Join group</AsyncButton>
            </form>
          )}
        </section>
      )}
    </main>
  );
}
