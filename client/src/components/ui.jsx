import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { api } from '../api.js';

// ---------- Toasts ----------
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, type = 'success') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-3), { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 8000 : 4000);
  }, []);
  const dismiss = (id) => setToasts((t) => t.filter((x) => x.id !== id));
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`} role={t.type === 'error' ? 'alert' : 'status'}>
            <span>{t.message}</span>
            <button type="button" className="toast-x" onClick={() => dismiss(t.id)} aria-label="Dismiss message">×</button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- Data loading ----------
/** Loads `path` and exposes {data, error, loading, reload}. Keeps stale data while reloading. */
export function useResource(path) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await api.get(path);
      if (n === seq.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (n === seq.current) setState((s) => ({ data: s.data, error, loading: false }));
    }
  }, [path]);
  useEffect(() => { setState({ data: null, error: null, loading: true }); load(); }, [load]);
  return { ...state, reload: load };
}

/** Wraps an async action: tracks pending, prevents re-entry, toasts errors. */
export function useAction() {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const run = useCallback(async (fn, { success, onError } = {}) => {
    if (busy.current) return undefined;
    busy.current = true;
    setPending(true);
    try {
      const out = await fn();
      if (success) toast(success, 'success');
      return out;
    } catch (e) {
      if (onError) onError(e);
      toast(e.message || 'That did not save. Please try again.', 'error');
      return undefined;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, [toast]);
  return [run, pending];
}

// ---------- Small UI pieces ----------
export function Spinner({ label = 'Loading' }) {
  return <span className="spinner" role="status"><span className="sr-only">{label}</span></span>;
}

export function LoadingBlock({ label = 'Loading…' }) {
  return <div className="loading-block"><Spinner label={label} /><span aria-hidden="true">{label}</span></div>;
}

export function ErrorBlock({ error, onRetry }) {
  return (
    <div className="error-block" role="alert">
      <p><strong>That did not load.</strong> {error?.message}</p>
      {onRetry && <button type="button" className="btn btn-secondary" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children && <div className="empty-body">{children}</div>}
    </div>
  );
}

export function AsyncButton({ pending, children, pendingText, className = 'btn btn-primary', ...rest }) {
  return (
    <button {...rest} className={className} disabled={pending || rest.disabled} aria-busy={pending || undefined}>
      {pending ? <><Spinner label="" /> {pendingText || 'Saving…'}</> : children}
    </button>
  );
}

/** Labeled input with error + hint wiring. Pass `as="textarea"|"select"`. */
export function Field({ label, error, hint, as = 'input', required, children, className = '', ...rest }) {
  const id = useId();
  const Tag = as;
  const describedBy = [hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`field ${error ? 'has-error' : ''} ${className}`}>
      <label htmlFor={id}>{label}{required && <span className="req" aria-hidden="true"> *</span>}</label>
      {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
      <Tag id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy} aria-required={required || undefined} {...rest}>
        {children}
      </Tag>
      {error && <p className="field-error" id={`${id}-err`}>{error}</p>}
    </div>
  );
}

/** Summary of errors for a form, focused on failed submit. */
export function ErrorSummary({ message, fields, labels }) {
  const ref = useRef(null);
  useEffect(() => { if (message) ref.current?.focus(); }, [message, fields]);
  if (!message) return null;
  const entries = Object.entries(fields || {});
  return (
    <div className="error-summary" role="alert" tabIndex={-1} ref={ref}>
      <p><strong>{message}</strong></p>
      {entries.length > 0 && (
        <ul>{entries.map(([k, v]) => <li key={k}>{labels?.[k] ? `${labels[k]}: ` : ''}{v}</li>)}</ul>
      )}
    </div>
  );
}

export function Badge({ tone = 'neutral', children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Ornament() {
  return (
    <svg className="ornament" viewBox="0 0 120 12" aria-hidden="true" focusable="false">
      <path d="M2 6h46M72 6h46" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" fill="none" />
      <path d="M60 1l5 5-5 5-5-5z" fill="currentColor" />
    </svg>
  );
}
