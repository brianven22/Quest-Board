import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, newKey, isStoragePersistent } from '../api.js';
import { Field, AsyncButton, ErrorSummary, useAction, useResource, LoadingBlock, ErrorBlock, Empty, Ornament, Badge } from '../components/ui.jsx';
import { Flag } from '../components/icons.jsx';
import InstallHint from '../components/InstallHint.jsx';

/** Accepts a bare code or a full invite link and returns the code. */
export function extractCode(input) {
  const s = input.trim();
  const m = s.match(/\/join\/([A-Za-z0-9]+)/);
  return (m ? m[1] : s).toUpperCase();
}

export default function Home() {
  const nav = useNavigate();
  const mine = useResource('/groups/mine');
  const sample = useResource('/sample');
  const [run, pending] = useAction();
  const [form, setForm] = useState({ name: '', tripYear: String(new Date().getFullYear() + 1), displayName: '' });
  const [errors, setErrors] = useState({});
  const [errMsg, setErrMsg] = useState('');
  const key = useRef(newKey());
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState('');

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const create = async (e) => {
    e.preventDefault();
    const local = {};
    if (!form.name.trim()) local.name = 'Group name is required.';
    if (!/^\d{4}$/.test(form.tripYear.trim())) local.tripYear = 'Enter a 4-digit year.';
    if (!form.displayName.trim()) local.displayName = 'Your name is required.';
    if (Object.keys(local).length) { setErrors(local); setErrMsg('Some fields need attention.'); return; }
    setErrors({}); setErrMsg('');
    const out = await run(() => api.post('/groups', { ...form, tripYear: Number(form.tripYear) }, { key: key.current }), {
      success: 'Group created. Share the invite link with your friends.',
      onError: (err) => { setErrors(err.fields); setErrMsg(err.message); },
    });
    if (out) nav(`/g/${out.groupId}`);
  };

  const join = (e) => {
    e.preventDefault();
    const c = extractCode(code);
    if (!c) { setCodeErr('Enter an invite code or paste an invite link.'); return; }
    if (!/^[A-Z0-9]{4,16}$/.test(c)) { setCodeErr('That does not look like an invite code. Codes are letters and numbers, like K7MPQ2XA.'); return; }
    setCodeErr('');
    nav(`/join/${c}`);
  };

  return (
    <main id="main" tabIndex={-1} className="page home">
      <header className="hero">
        <p className="eyebrow"><Flag /> Plan together, decide together</p>
        <h1>The Quest Board</h1>
        <p className="lede">A shared planning board for friends. Pitch trips and outings, rank them privately, and keep dates, RSVPs and shared costs in one place.</p>
        <Ornament />
      </header>
      <InstallHint />
      {!isStoragePersistent() && (
        <p className="notice" role="note">This browser is blocking storage, so your membership will be forgotten when you close this tab.</p>
      )}

      <div className="home-grid">
        <section className="card panel" aria-labelledby="create-h">
          <h2 id="create-h">Start a group</h2>
          <form onSubmit={create} noValidate>
            <ErrorSummary message={errMsg} fields={errors} labels={{ name: 'Group name', tripYear: 'Trip year', displayName: 'Your name' }} />
            <Field label="Group name" required value={form.name} onChange={set('name')} error={errors.name} maxLength={80} autoComplete="off" />
            <Field label="Trip year" required value={form.tripYear} onChange={set('tripYear')} error={errors.tripYear} inputMode="numeric" maxLength={4} />
            <Field label="Your name" hint="How the group will see you." required value={form.displayName} onChange={set('displayName')} error={errors.displayName} maxLength={40} autoComplete="nickname" />
            <AsyncButton type="submit" pending={pending} pendingText="Creating…">Create group</AsyncButton>
          </form>
        </section>

        <div className="stack">
          <section className="card panel" aria-labelledby="join-h">
            <h2 id="join-h">Join with an invite</h2>
            <form onSubmit={join} noValidate>
              <Field label="Invite code or link" hint="For example K7MPQ2XA or a full invite link." value={code} onChange={(e) => setCode(e.target.value)} error={codeErr} autoComplete="off" />
              <button type="submit" className="btn btn-primary">Continue</button>
            </form>
          </section>

          <section className="card panel sample-panel" aria-labelledby="sample-h">
            <h2 id="sample-h">Explore the sample group</h2>
            <p>A shared demo with fictional people and plans. Anything you add there is visible to other visitors.</p>
            {sample.data
              ? <Link className="btn btn-secondary" to={`/join/${sample.data.group.inviteCode}`}>Explore the sample</Link>
              : sample.error ? <p className="muted">The sample group is unavailable right now.</p> : <LoadingBlock />}
          </section>
        </div>
      </div>

      <section className="your-groups" aria-labelledby="mine-h">
        <h2 id="mine-h">Your groups on this browser</h2>
        {mine.loading && !mine.data && <LoadingBlock label="Loading your groups…" />}
        {mine.error && <ErrorBlock error={mine.error} onRetry={mine.reload} />}
        {mine.data && (mine.data.groups.length ? (
          <ul className="group-list">
            {mine.data.groups.map((g) => (
              <li key={g.id}>
                <Link to={`/g/${g.id}`} className="card group-link">
                  <span className="group-name">{g.name}</span>
                  <span className="muted small">{g.tripYear} · {g.memberCount} {g.memberCount === 1 ? 'member' : 'members'} · you are {g.myName}</span>
                  {g.isSample && <Badge tone="rust">Sample</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        ) : <Empty title="No groups yet">Start one above, or join with an invite from a friend.</Empty>)}
      </section>
    </main>
  );
}
