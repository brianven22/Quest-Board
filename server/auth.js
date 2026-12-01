import { createHash } from 'node:crypto';
import { HttpError } from './validate.js';
import { now } from './db.js';

export const hashToken = (t) => createHash('sha256').update(t).digest('hex');

/** The browser's secret token. Never stored or returned in plain form. */
export function readToken(req, { required = true } = {}) {
  const t = req.get('x-member-token');
  if (!t || !/^[A-Za-z0-9_-]{32,128}$/.test(t)) {
    if (!required) return null;
    throw new HttpError(401, 'This browser has no member key yet. Reload the page and try again.');
  }
  return t;
}

/**
 * Express middleware for /api/groups/:groupId/... routes.
 * Attaches req.group and req.me (the member row for this browser's token).
 */
export const groupContext = (db) => (req, res, next) => {
  try {
    const group = db.get('SELECT * FROM groups WHERE id = ?', req.params.groupId);
    if (!group) throw new HttpError(404, 'That group could not be found.');
    const token = readToken(req);
    const me = db.get('SELECT * FROM members WHERE group_id = ? AND token_hash = ?', group.id, hashToken(token));
    if (!me) {
      throw new HttpError(403, 'You are not a member of this group yet.', {
        code: 'not_member',
        isSample: !!group.is_sample,
        inviteCode: group.is_sample ? group.invite_code : undefined,
      });
    }
    req.group = group;
    req.me = me;
    next();
  } catch (e) { next(e); }
};

export function requireOrganizer(req, action = 'do that') {
  if (req.me.role !== 'organizer') throw new HttpError(403, `Only an organizer can ${action}.`);
}

/**
 * Replays the stored response when a POST is retried with the same Idempotency-Key,
 * so double-clicks and network retries never create duplicates.
 */
export const idempotency = (db) => (req, res, next) => {
  const key = req.get('idempotency-key');
  const token = req.get('x-member-token');
  if (req.method !== 'POST' || !key || !token || key.length > 100) return next();
  const scope = `${hashToken(token)}:${req.originalUrl}`;
  const hit = db.get('SELECT status, response_json FROM idempotency WHERE key = ? AND scope = ?', key, scope);
  if (hit) return res.status(hit.status).json(JSON.parse(hit.response_json));
  const json = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode < 400) {
      try {
        db.run('INSERT OR IGNORE INTO idempotency (key, scope, status, response_json, created_at) VALUES (?,?,?,?,?)',
          key, scope, res.statusCode, JSON.stringify(body), now());
      } catch { /* best effort */ }
    }
    return json(body);
  };
  next();
};
