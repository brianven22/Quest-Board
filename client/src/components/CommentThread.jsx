import { useEffect, useId, useRef, useState } from 'react';
import { api, newKey } from '../api.js';
import { useAction, useResource, LoadingBlock, ErrorBlock, AsyncButton } from './ui.jsx';
import { useGroup } from './GroupContext.jsx';
import { fmtWhen } from '../format.js';

export default function CommentThread({ targetType, targetId, onCount, onClose }) {
  const { groupId, isOrganizer } = useGroup();
  const path = `/groups/${groupId}/comments?targetType=${targetType}&targetId=${encodeURIComponent(targetId)}`;
  const { data, error, loading, reload } = useResource(path);
  const [body, setBody] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [run, pending] = useAction();
  const key = useRef(newKey());
  const headingRef = useRef(null);
  const inputId = useId();

  useEffect(() => { headingRef.current?.focus(); }, []);
  useEffect(() => { if (data) onCount?.(data.comments.length); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e) => {
    e.preventDefault();
    if (!body.trim()) { setFieldError('Write a comment before posting.'); return; }
    setFieldError('');
    const ok = await run(() => api.post(`/groups/${groupId}/comments`, { targetType, targetId, body }, { key: key.current }), {
      success: 'Comment posted.',
      onError: (err) => setFieldError(err.fields?.body || ''),
    });
    if (ok) { setBody(''); key.current = newKey(); reload(); }
  };

  const remove = (id) => run(async () => { await api.del(`/groups/${groupId}/comments/${id}`); await reload(); }, { success: 'Comment deleted.' });

  return (
    <section className="comments" aria-label="Comments">
      <div className="panel-head">
        <h4 tabIndex={-1} ref={headingRef}>Comments</h4>
        <button type="button" className="btn-link" onClick={onClose}>Close</button>
      </div>
      {loading && !data && <LoadingBlock label="Loading comments…" />}
      {error && <ErrorBlock error={error} onRetry={reload} />}
      {data && (data.comments.length ? (
        <ol className="comment-list">
          {data.comments.map((c) => (
            <li key={c.id} className="comment">
              <p className="comment-meta"><strong>{c.author.name}</strong> <time dateTime={c.at}>{fmtWhen(c.at)}</time></p>
              <p className="comment-body">{c.body}</p>
              {(c.isMine || isOrganizer) && (
                <button type="button" className="btn-link small" onClick={() => remove(c.id)} disabled={pending}>Delete<span className="sr-only"> comment by {c.author.name}</span></button>
              )}
            </li>
          ))}
        </ol>
      ) : <p className="muted">No comments yet. Start the conversation.</p>)}
      <form className="comment-form" onSubmit={submit} noValidate>
        <label htmlFor={inputId} className="sr-only">Add a comment</label>
        <textarea
          id={inputId}
          rows={2}
          value={body}
          maxLength={2000}
          placeholder="Add a comment…"
          onChange={(e) => setBody(e.target.value)}
          aria-invalid={fieldError ? true : undefined}
          aria-describedby={fieldError ? `${inputId}-err` : undefined}
        />
        {fieldError && <p className="field-error" id={`${inputId}-err`}>{fieldError}</p>}
        <AsyncButton type="submit" pending={pending} pendingText="Posting…" className="btn btn-primary btn-sm">Post comment</AsyncButton>
      </form>
    </section>
  );
}
