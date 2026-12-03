import { Router } from 'express';
import { newId, now } from '../db.js';
import { requireOrganizer } from '../auth.js';
import { parse, schemas, pitchDetails, HttpError } from '../validate.js';
import { members, questView } from '../views.js';
import { logActivity } from './util.js';

const RSVP_FOR = { side: ['going', 'maybe', 'cant'], log: ['interested', 'not_for_me'] };

export function questRoutes(db) {
  const r = Router({ mergeParams: true });

  const loadQuest = (req) => {
    const q = db.get('SELECT * FROM quests WHERE id = ? AND group_id = ?', req.params.questId, req.group.id);
    if (!q) throw new HttpError(404, 'That plan could not be found.');
    return q;
  };
  const requireSide = (q) => {
    if (q.kind !== 'side') throw new HttpError(400, 'Quest Log entries do not have dates.');
  };
  const parseDates = (list) => list.map((d, i) => {
    try { return parse(schemas.dateRange, d); } catch (e) {
      const fields = Object.fromEntries(Object.entries(e.extra?.fields ?? {}).map(([k, v]) => [`dates.${i}.${k}`, v]));
      throw new HttpError(400, 'Some fields need attention.', { fields });
    }
  });

  /** Validates a Main Quest's trip details; field errors come back as trip.<field>. */
  const parseTrip = (trip) => {
    try { return parse(pitchDetails.trip, trip ?? {}); } catch (e) {
      const fields = Object.fromEntries(Object.entries(e.extra?.fields ?? {}).map(([k, v]) => [`trip.${k}`, v]));
      throw new HttpError(400, 'Some fields need attention.', { fields });
    }
  };

  r.get('/quests/:questId', (req, res) => {
    const q = loadQuest(req);
    res.json({ quest: questView(db, q, req.me.id, members(db, req.group.id)) });
  });

  r.post('/quests', (req, res) => {
    const body = parse(schemas.quest, req.body);
    if (body.kind === 'log' && body.dates.length) throw new HttpError(400, 'Quest Log entries are date-free. Add a Side Quest to use dates.');
    const isMain = body.kind === 'main';
    const trip = isMain ? parseTrip(body.trip) : null;
    const dates = parseDates(body.dates);
    // A Main Quest's trip dates become one candidate date. An organizer still confirms it.
    if (trip?.startDate && !dates.some((d) => d.start === trip.startDate)) {
      dates.push({ start: trip.startDate, end: trip.endDate && trip.endDate >= trip.startDate ? trip.endDate : trip.startDate });
    }
    const id = newId();
    const t = now();
    db.tx(() => {
      db.run(`INSERT INTO quests (id, group_id, kind, is_main, title, location, details, details_json, author_id, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`, id, req.group.id, isMain ? 'side' : body.kind, isMain ? 1 : 0, body.title,
      trip ? trip.destination : body.location, body.details, trip ? JSON.stringify({ pitchType: 'trip', ...trip }) : null, req.me.id, t, t);
      for (const d of dates) db.run('INSERT INTO date_options (id, quest_id, start_date, end_date) VALUES (?,?,?,?)', newId(), id, d.start, d.end);
      logActivity(db, req.group.id, req.me.id, isMain
        ? `${req.me.display_name} added a Main Quest: "${body.title}".`
        : body.kind === 'side'
          ? `${req.me.display_name} added a Side Quest: "${body.title}".`
          : `${req.me.display_name} added "${body.title}" to the Quest Log.`);
    });
    res.status(201).json({ id });
  });

  r.patch('/quests/:questId', (req, res) => {
    const q = loadQuest(req);
    const body = parse(schemas.questEdit, req.body);
    if (q.is_main && body.trip) {
      const trip = parseTrip(body.trip);
      db.run('UPDATE quests SET title = ?, location = ?, details = ?, details_json = ?, updated_at = ? WHERE id = ?',
        body.title, trip.destination, body.details, JSON.stringify({ pitchType: 'trip', ...trip }), now(), q.id);
    } else {
      db.run('UPDATE quests SET title = ?, location = ?, details = ?, updated_at = ? WHERE id = ?', body.title, body.location, body.details, now(), q.id);
    }
    res.json({ ok: true });
  });

  /** Organizer moves a quest between Main Quests and Side Quests. */
  r.put('/quests/:questId/main', (req, res) => {
    requireOrganizer(req, 'move quests between Main and Side Quests');
    const q = loadQuest(req);
    requireSide(q);
    const { isMain } = parse(schemas.setMain, req.body);
    db.tx(() => {
      db.run('UPDATE quests SET is_main = ?, updated_at = ? WHERE id = ?', isMain ? 1 : 0, now(), q.id);
      logActivity(db, req.group.id, req.me.id, `${req.me.display_name} moved "${q.title}" to ${isMain ? 'Main Quests' : 'Side Quests'}.`);
    });
    res.json({ ok: true });
  });

  r.delete('/quests/:questId', (req, res) => {
    const q = loadQuest(req);
    if (req.me.role !== 'organizer' && req.me.id !== q.author_id) throw new HttpError(403, 'Only the creator or an organizer can delete this.');
    db.tx(() => {
      db.run('DELETE FROM reactions WHERE target_type = ? AND target_id = ?', 'quest', q.id);
      db.run('DELETE FROM comments WHERE target_type = ? AND target_id = ?', 'quest', q.id);
      db.run('UPDATE rounds SET quest_id = NULL WHERE quest_id = ?', q.id);
      db.run('DELETE FROM quests WHERE id = ?', q.id);
      logActivity(db, req.group.id, req.me.id, `${req.me.display_name} removed "${q.title}".`);
    });
    res.json({ ok: true });
  });

  // ---- Date poll (private selections, aggregate counts only) ----
  r.post('/quests/:questId/dates', (req, res) => {
    const q = loadQuest(req);
    requireSide(q);
    const d = parse(schemas.dateRange, req.body);
    const dup = db.get('SELECT id FROM date_options WHERE quest_id = ? AND start_date = ? AND end_date = ?', q.id, d.start, d.end);
    if (dup) throw new HttpError(409, 'That date is already in the poll.');
    const id = newId();
    db.run('INSERT INTO date_options (id, quest_id, start_date, end_date) VALUES (?,?,?,?)', id, q.id, d.start, d.end);
    res.status(201).json({ id });
  });

  r.delete('/quests/:questId/dates/:optionId', (req, res) => {
    const q = loadQuest(req);
    if (req.me.role !== 'organizer' && req.me.id !== q.author_id) throw new HttpError(403, 'Only the quest’s creator or an organizer can remove a date.');
    if (q.confirmed_option_id === req.params.optionId) throw new HttpError(409, 'Unconfirm this date before removing it.');
    const r2 = db.run('DELETE FROM date_options WHERE id = ? AND quest_id = ?', req.params.optionId, q.id);
    if (!r2.changes) throw new HttpError(404, 'That date is not in this poll.');
    res.json({ ok: true });
  });

  r.put('/quests/:questId/availability', (req, res) => {
    const q = loadQuest(req);
    requireSide(q);
    if (q.confirmed_option_id) throw new HttpError(409, 'A date has already been confirmed, so the poll is closed. RSVP instead.');
    const { optionIds } = parse(schemas.availability, req.body);
    const valid = new Set(db.all('SELECT id FROM date_options WHERE quest_id = ?', q.id).map((o) => o.id));
    if (optionIds.some((id) => !valid.has(id))) throw new HttpError(400, 'One of those dates is no longer in the poll. Reload and try again.');
    db.tx(() => {
      db.run('DELETE FROM date_votes WHERE member_id = ? AND option_id IN (SELECT id FROM date_options WHERE quest_id = ?)', req.me.id, q.id);
      for (const id of new Set(optionIds)) db.run('INSERT INTO date_votes (option_id, member_id) VALUES (?,?)', id, req.me.id);
    });
    // Deliberately not logged to the activity feed.
    res.json({ ok: true });
  });

  /** Manual confirmation by an organizer. Counts never confirm a date. */
  r.put('/quests/:questId/confirm', (req, res) => {
    requireOrganizer(req, 'confirm a date');
    const q = loadQuest(req);
    requireSide(q);
    const { optionId } = parse(schemas.confirm, req.body);
    let label = null;
    if (optionId) {
      const o = db.get('SELECT * FROM date_options WHERE id = ? AND quest_id = ?', optionId, q.id);
      if (!o) throw new HttpError(404, 'That date is not in this poll.');
      label = o.start_date === o.end_date ? o.start_date : `${o.start_date} – ${o.end_date}`;
    }
    db.tx(() => {
      db.run('UPDATE quests SET confirmed_option_id = ?, updated_at = ? WHERE id = ?', optionId, now(), q.id);
      if (!optionId) db.run("DELETE FROM rsvps WHERE quest_id = ? AND status IN ('going','maybe','cant')", q.id);
      logActivity(db, req.group.id, req.me.id, optionId
        ? `${req.me.display_name} confirmed "${q.title}" for ${label}.`
        : `${req.me.display_name} unconfirmed the date for "${q.title}".`);
    });
    res.json({ ok: true });
  });

  r.put('/quests/:questId/rsvp', (req, res) => {
    const q = loadQuest(req);
    const { status } = parse(schemas.rsvp, req.body);
    if (status && !RSVP_FOR[q.kind].includes(status)) throw new HttpError(400, 'That response does not apply here.');
    if (q.kind === 'side' && status && !q.confirmed_option_id) throw new HttpError(409, 'RSVPs open once an organizer confirms a date. Mark your availability in the date poll for now.');
    if (status) {
      db.run(`INSERT INTO rsvps (quest_id, member_id, status, updated_at) VALUES (?,?,?,?)
        ON CONFLICT (quest_id, member_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`, q.id, req.me.id, status, now());
    } else {
      db.run('DELETE FROM rsvps WHERE quest_id = ? AND member_id = ?', q.id, req.me.id);
    }
    res.json({ ok: true });
  });

  return r;
}
