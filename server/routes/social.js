import { Router } from 'express';
import { newId, now } from '../db.js';
import { parse, schemas, HttpError } from '../validate.js';
import { members, reactionSummary, expenseView } from '../views.js';
import { logActivity } from './util.js';

const fmtMoney = (cents, cur) => `${cur} ${(cents / 100).toFixed(2)}`;

export function socialRoutes(db) {
  const r = Router({ mergeParams: true });

  /** Confirms a reaction/comment target exists in this group and is visible to the requester. */
  const checkTarget = (req, type, id) => {
    let ok;
    if (type === 'round') ok = db.get('SELECT 1 AS x FROM rounds WHERE id = ? AND group_id = ?', id, req.group.id);
    if (type === 'quest') ok = db.get('SELECT 1 AS x FROM quests WHERE id = ? AND group_id = ?', id, req.group.id);
    if (type === 'pitch') ok = db.get(`SELECT 1 AS x FROM pitches p JOIN rounds r ON r.id = p.round_id
      WHERE p.id = ? AND r.group_id = ? AND p.status = 'published'`, id, req.group.id);
    if (!ok) throw new HttpError(404, 'That item could not be found.');
  };

  /** Toggle: same kind again removes it; other kind replaces it (one active reaction per member). */
  r.put('/reactions', (req, res) => {
    const { targetType, targetId, kind } = parse(schemas.reaction, req.body);
    checkTarget(req, targetType, targetId);
    db.tx(() => {
      const cur = db.get('SELECT kind FROM reactions WHERE target_type = ? AND target_id = ? AND member_id = ?', targetType, targetId, req.me.id);
      if (cur?.kind === kind) {
        db.run('DELETE FROM reactions WHERE target_type = ? AND target_id = ? AND member_id = ?', targetType, targetId, req.me.id);
      } else {
        db.run(`INSERT INTO reactions (group_id, target_type, target_id, member_id, kind, created_at) VALUES (?,?,?,?,?,?)
          ON CONFLICT (target_type, target_id, member_id) DO UPDATE SET kind = excluded.kind, created_at = excluded.created_at`,
        req.group.id, targetType, targetId, req.me.id, kind, now());
      }
    });
    res.json({ reactions: reactionSummary(db, targetType, targetId, req.me.id, members(db, req.group.id)) });
  });

  r.get('/comments', (req, res) => {
    const { targetType, targetId } = parse(schemas.commentTarget, req.query);
    checkTarget(req, targetType, targetId);
    const mm = members(db, req.group.id);
    const rows = db.all('SELECT * FROM comments WHERE target_type = ? AND target_id = ? ORDER BY created_at, id', targetType, targetId);
    res.json({
      comments: rows.map((c) => ({
        id: c.id,
        author: mm.get(c.member_id) ? { id: c.member_id, name: mm.get(c.member_id).name } : { id: c.member_id, name: 'Former member' },
        body: c.body,
        at: c.created_at,
        isMine: c.member_id === req.me.id,
      })),
    });
  });

  r.post('/comments', (req, res) => {
    const { targetType, targetId, body } = parse(schemas.comment, req.body);
    checkTarget(req, targetType, targetId);
    const id = newId();
    db.run('INSERT INTO comments (id, group_id, target_type, target_id, member_id, body, created_at) VALUES (?,?,?,?,?,?,?)',
      id, req.group.id, targetType, targetId, req.me.id, body, now());
    res.status(201).json({ id });
  });

  r.delete('/comments/:commentId', (req, res) => {
    const c = db.get('SELECT * FROM comments WHERE id = ? AND group_id = ?', req.params.commentId, req.group.id);
    if (!c) throw new HttpError(404, 'That comment could not be found.');
    if (c.member_id !== req.me.id && req.me.role !== 'organizer') throw new HttpError(403, 'Only the author or an organizer can delete this comment.');
    db.run('DELETE FROM comments WHERE id = ?', c.id);
    res.json({ ok: true });
  });

  // ---- Expenses: manual records only. No payments, no splitting, no settlement. ----
  const parseExpense = (req) => {
    const e = parse(schemas.expense, req.body);
    const payer = db.get('SELECT id FROM members WHERE id = ? AND group_id = ?', e.payerId, req.group.id);
    if (!payer) throw new HttpError(400, 'Some fields need attention.', { fields: { payerId: 'Choose who paid from the member list.' } });
    return { ...e, cents: Math.round(e.amount * 100) };
  };

  r.post('/expenses', (req, res) => {
    const e = parseExpense(req);
    const id = newId();
    const t = now();
    db.tx(() => {
      db.run(`INSERT INTO expenses (id, group_id, title, amount_cents, currency, category, payer_member_id, date, notes, created_by, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, id, req.group.id, e.title, e.cents, e.currency, e.category, e.payerId, e.date, e.notes, req.me.id, t, t);
      logActivity(db, req.group.id, req.me.id, `${req.me.display_name} logged an expense: ${e.title} (${fmtMoney(e.cents, e.currency)}).`);
    });
    res.status(201).json({ id });
  });

  r.patch('/expenses/:expenseId', (req, res) => {
    const cur = db.get('SELECT * FROM expenses WHERE id = ? AND group_id = ?', req.params.expenseId, req.group.id);
    if (!cur) throw new HttpError(404, 'That expense could not be found.');
    const e = parseExpense(req);
    db.run(`UPDATE expenses SET title = ?, amount_cents = ?, currency = ?, category = ?, payer_member_id = ?, date = ?, notes = ?, updated_at = ?
      WHERE id = ?`, e.title, e.cents, e.currency, e.category, e.payerId, e.date, e.notes, now(), cur.id);
    const updated = db.get('SELECT * FROM expenses WHERE id = ?', cur.id);
    res.json({ expense: expenseView(updated, members(db, req.group.id)) });
  });

  r.delete('/expenses/:expenseId', (req, res) => {
    const cur = db.get('SELECT * FROM expenses WHERE id = ? AND group_id = ?', req.params.expenseId, req.group.id);
    if (!cur) throw new HttpError(404, 'That expense could not be found.');
    db.tx(() => {
      db.run('DELETE FROM expenses WHERE id = ?', cur.id);
      logActivity(db, req.group.id, req.me.id, `${req.me.display_name} removed the expense "${cur.title}".`);
    });
    res.json({ ok: true });
  });

  return r;
}
