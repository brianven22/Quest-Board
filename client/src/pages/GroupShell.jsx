import { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useResource, LoadingBlock, ErrorBlock, useAction, Badge, AsyncButton } from '../components/ui.jsx';
import { GroupContext, useGroup } from '../components/GroupContext.jsx';
import { Flag, Home, Pin, MapPin, Book, Calendar, Coins } from '../components/icons.jsx';

export default function GroupShell() {
  const { groupId } = useParams();
  const board = useResource(`/groups/${groupId}`);
  const ctx = useMemo(() => board.data && ({
    groupId,
    me: board.data.me,
    isOrganizer: board.data.me.role === 'organizer',
    members: board.data.members,
    group: board.data.group,
    reload: board.reload,
  }), [board.data, board.reload, groupId]);

  if (board.error && !board.data) {
    const e = board.error;
    return (
      <main id="main" tabIndex={-1} className="page narrow">
        <p><Link to="/">← The Quest Board</Link></p>
        {e.body?.code === 'not_member' ? (
          <section className="card panel">
            <h1>Join to see this board</h1>
            <p>This browser is not a member of this group yet.</p>
            {e.body.isSample
              ? <Link className="btn btn-primary" to={`/join/${e.body.inviteCode}`}>Join the sample group</Link>
              : <p>Ask someone in the group for the invite link or code.</p>}
          </section>
        ) : <ErrorBlock error={e} onRetry={board.reload} />}
      </main>
    );
  }
  if (!ctx) return <main id="main" tabIndex={-1} className="page"><LoadingBlock label="Opening your group…" /></main>;

  return (
    <GroupContext.Provider value={ctx}>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand"><Flag /> <span>The Quest Board</span></Link>
          <Link to={`/g/${groupId}/members`} className="group-title" aria-label={`${ctx.group.name}: members and invite`}>
            <span className="gname">{ctx.group.name}</span>
            <span className="small gyear">{ctx.group.tripYear}</span>
            {ctx.group.isSample && <Badge tone="rust">Sample</Badge>}
          </Link>
          <MeMenu />
        </div>
      </header>
      <div className="tabstrip">
        <div className="tabstrip-inner">
          <TabNav groupId={groupId} className="tabs-top" />
        </div>
      </div>
      <Outlet context={{ board: board.data, reload: board.reload, loading: board.loading }} />
      <TabNav groupId={groupId} className="tabs-bottom" />
    </GroupContext.Provider>
  );
}

const TABS = [
  ['', 'For you', Home, true],
  ['/main', 'Main Quests', Pin],
  ['/side-quests', 'Side Quests', MapPin],
  ['/quest-log', 'Quest Log', Book],
  ['/calendar', 'Calendar', Calendar],
  ['/money', 'Money', Coins],
];

/** Same five tabs: in the top bar on wide screens, fixed at the bottom on phones. */
function TabNav({ groupId, className }) {
  return (
    <nav aria-label="Group sections" className={`tabnav ${className}`}>
      {TABS.map(([path, label, Icon, end]) => (
        <NavLink key={label} end={!!end} to={`/g/${groupId}${path}`} className="tab">
          <Icon className="tab-icon" />
          <span className="tab-label">{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function MeMenu() {
  const { groupId, me, reload } = useGroup();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(me.name);
  const [err, setErr] = useState('');
  const [run, pending] = useAction();
  const save = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setErr('Your name cannot be blank.'); return; }
    const ok = await run(() => api.patch(`/groups/${groupId}/me`, { displayName: name }), { success: 'Name updated.', onError: (x) => setErr(x.fields?.displayName || '') });
    if (ok) { setErr(''); setEditing(false); reload(); }
  };

  return (
    <div className="me-menu">
      <Link to={`/g/${groupId}/members`} className="btn btn-ghost btn-sm invite-btn">Invite</Link>
      {editing ? (
        <form className="rename" onSubmit={save} noValidate>
          <label htmlFor="rename-input" className="sr-only">Your display name</label>
          <input id="rename-input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} aria-invalid={err ? true : undefined} aria-describedby={err ? 'rename-err' : undefined} />
          <AsyncButton type="submit" pending={pending} className="btn btn-primary btn-sm">Save</AsyncButton>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setEditing(false); setName(me.name); setErr(''); }}>Cancel</button>
          {err && <p id="rename-err" className="field-error">{err}</p>}
        </form>
      ) : (
        <button type="button" className="me-btn" onClick={() => setEditing(true)} aria-label={`You are ${me.name}${me.role === 'organizer' ? ', organizer' : ''}. Change your name`}>
          <span className="avatar" aria-hidden="true">{me.name.slice(0, 1).toUpperCase()}</span>
          <span className="me-name">{me.name}</span>
        </button>
      )}
    </div>
  );
}

