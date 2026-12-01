import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAction } from './ui.jsx';
import { useGroup } from './GroupContext.jsx';
import { ThumbUp, ThumbDown, Bubble, People, Chevron } from './icons.jsx';
import CommentThread from './CommentThread.jsx';

/**
 * One compact button with like / dislike / comment counts.
 * Opens on hover, focus, or click/tap; Escape closes and returns focus.
 * Like/Dislike toggle; only one active reaction per member (enforced server-side).
 */
export default function ReactionMenu({ targetType, targetId, summary, label }) {
  const { groupId } = useGroup();
  const [s, setS] = useState(summary);
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [panel, setPanel] = useState(null); // 'comments' | 'likers' | null
  const [run, pending] = useAction();
  const wrapRef = useRef(null);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const hoverTimer = useRef(null);
  const skipFocusOpen = useRef(false);
  /** Return focus to the trigger without the focus handler reopening the menu. */
  const focusButton = () => { skipFocusOpen.current = true; btnRef.current?.focus(); skipFocusOpen.current = false; };
  const menuId = useId();
  const panelId = useId();

  useEffect(() => setS(summary), [summary]);
  useEffect(() => () => clearTimeout(hoverTimer.current), []);

  const close = (refocus = false) => {
    setOpen(false);
    setPinned(false);
    if (refocus) focusButton();
  };

  const react = (kind) => run(async () => {
    const r = await api.put(`/groups/${groupId}/reactions`, { targetType, targetId, kind });
    setS(r.reactions);
  });

  const togglePanel = (name) => {
    setPanel((p) => (p === name ? null : name));
    close(false);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape' && (open || panel)) {
      e.stopPropagation();
      if (open) close(true);
      return;
    }
    if (!open) {
      if (e.key === 'ArrowDown' && e.target === btnRef.current) {
        e.preventDefault();
        setOpen(true);
        setPinned(true);
        requestAnimationFrame(() => menuRef.current?.querySelector('button')?.focus());
      }
      return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      const items = [...(menuRef.current?.querySelectorAll('button') ?? [])];
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement);
      let next = 0;
      if (e.key === 'ArrowDown') next = i < 0 ? 0 : (i + 1) % items.length;
      if (e.key === 'ArrowUp') next = i <= 0 ? items.length - 1 : i - 1;
      if (e.key === 'End') next = items.length - 1;
      items[next].focus();
    }
  };

  const summaryLabel = `${label ? `${label}: ` : ''}${s.likes} ${s.likes === 1 ? 'like' : 'likes'}, ${s.dislikes} ${s.dislikes === 1 ? 'dislike' : 'dislikes'}, ${s.comments} ${s.comments === 1 ? 'comment' : 'comments'}${s.mine ? `. You ${s.mine}d this` : ''}. Open reactions and comments`;

  return (
    <div className="react" onKeyDown={onKeyDown}>
      <div
        className="react-wrap"
        ref={wrapRef}
        onMouseEnter={() => { clearTimeout(hoverTimer.current); setOpen(true); }}
        onMouseLeave={() => { if (!pinned) hoverTimer.current = setTimeout(() => setOpen(false), 180); }}
        onBlur={(e) => { if (!wrapRef.current?.contains(e.relatedTarget)) close(false); }}
      >
        <button
          ref={btnRef}
          type="button"
          className={`react-btn ${s.mine ? `is-${s.mine}` : ''}`}
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={summaryLabel}
          onFocus={() => { if (!skipFocusOpen.current) setOpen(true); }}
          onClick={() => { if (open && pinned) close(false); else { setOpen(true); setPinned(true); } }}
        >
          <span className="rc"><ThumbUp /> {s.likes}</span>
          <span className="rc"><ThumbDown /> {s.dislikes}</span>
          <span className="rc"><Bubble /> {s.comments}</span>
          <Chevron className="rc-chev" />
        </button>
        <div id={menuId} ref={menuRef} className="react-menu" hidden={!open}>
          <button type="button" aria-pressed={s.mine === 'like'} aria-busy={pending || undefined} onClick={() => react('like')}>
            <ThumbUp /> {s.mine === 'like' ? 'Liked' : 'Like'}
          </button>
          <button type="button" aria-pressed={s.mine === 'dislike'} aria-busy={pending || undefined} onClick={() => react('dislike')}>
            <ThumbDown /> {s.mine === 'dislike' ? 'Disliked' : 'Dislike'}
          </button>
          <button type="button" aria-expanded={panel === 'comments'} aria-controls={panelId} onClick={() => togglePanel('comments')}>
            <Bubble /> Comments ({s.comments})
          </button>
          <button type="button" aria-expanded={panel === 'likers'} aria-controls={panelId} onClick={() => togglePanel('likers')}>
            <People /> Who liked ({s.likes})
          </button>
        </div>
      </div>
      <div id={panelId}>
        {panel === 'comments' && (
          <CommentThread
            targetType={targetType}
            targetId={targetId}
            onCount={(n) => setS((x) => ({ ...x, comments: n }))}
            onClose={() => { setPanel(null); focusButton(); }}
          />
        )}
        {panel === 'likers' && (
          <section className="likers" aria-label="Members who liked this">
            <div className="panel-head">
              <h4>Liked by</h4>
              <button type="button" className="btn-link" onClick={() => { setPanel(null); focusButton(); }}>Close</button>
            </div>
            {s.likers.length ? (
              <ul className="name-list">{s.likers.map((m) => <li key={m.id}>{m.name}</li>)}</ul>
            ) : <p className="muted">No likes yet.</p>}
            {s.dislikes > 0 && <p className="muted small">Dislikes are shown as a count only.</p>}
          </section>
        )}
      </div>
    </div>
  );
}
