import { Router } from 'express';
import { newId, now } from '../db.js';
import { requireOrganizer } from '../auth.js';
import { parse, schemas, pitchBase, pitchDetails, councilOption, HttpError } from '../validate.js';
import { roundPayload, members, pitchView } from '../views.js';
import { logActivity } from './util.js';

export function roundRoutes(db) {
  const r = Router({ mergeParams: true });

  const loadRound = (req) => {
    const round = db.get('SELECT * FROM rounds WHERE id = ? AND group_id = ?', req.params.roundId, req.group.id);
    if (!round) throw new HttpError(404, 'That Council could not be found.');
    return round;
  };
  const loadPitch = (req, round) => {
    const p = db.get('SELECT * FROM pitches WHERE id = ? AND round_id = ?', req.params.pitchId, round.id);
    // Drafts are invisible to everyone but their author: respond exactly as if missing.
    if (!p || (p.status === 'draft' && p.author_id !== req.me.id)) throw new HttpError(404, 'That pitch could not be found.');
    return p;
  };
  const isAuthorOrOrganizer = (req, authorId) => req.me.role === 'organizer' || req.me.id === authorId;

  const parsePitch = (round, body) => {
    const base = parse(pitchBase, body);
    const details = parse(pitchDetails[round.pitch_type], base.details);
    return { ...base, details };
  };

  /** Remove a pitch from every ballot and clear it as winner (when unpublished or deleted). */
  const withdrawPitch = (round, pitchId) => {
    for (const b of db.all('SELECT member_id, rankings_json FROM ballots WHERE round_id = ?', round.id)) {
      const next = JSON.parse(b.rankings_json).filter((id) => id !== pitchId);
      if (next.length) db.run('UPDATE ballots SET rankings_json = ? WHERE round_id = ? AND member_id = ?', JSON.stringify(next), round.id, b.member_id);
      else db.run('DELETE FROM ballots WHERE round_id = ? AND member_id = ?', round.id, b.member_id);
    }
    if (round.winner_pitch_id === pitchId) db.run('UPDATE rounds SET winner_pitch_id = NULL WHERE id = ?', round.id);
  };

  const deleteTargetSocial = (type, id) => {
    db.run('DELETE FROM reactions WHERE target_type = ? AND target_id = ?', type, id);
    db.run('DELETE FROM comments WHERE target_type = ? AND target_id = ?', type, id);
  };

  // ---- Councils: a question with short options, voted on, locked in by an organizer ----
  /** Converts a short Council option into the outing details format pitches already use. */
  const optionToPitch = (o) => ({
    title: o.title,
    body: o.notes || o.title,
    details: {
      place: o.where, address: '', date: o.date, time: o.time, duration: '', priceLevel: null, booking: '', bringOrOrder: '',
      costs: o.cost != null ? [{ label: 'Per person', amount: o.cost, currency: o.currency, basis: 'per_person' }] : [],
      links: o.link ? [{ label: '', url: o.link }] : [],
      notes: o.notes,
    },
  });
  const parseOptions = (list) => list.map((o, i) => {
    try { return optionToPitch(parse(councilOption, o)); } catch (e) {
      const fields = Object.fromEntries(Object.entries(e.extra?.fields ?? {}).map(([k, v]) => [`options.${i}.${k}`, v]));
      throw new HttpError(400, 'Some fields need attention.', { fields });
    }
  });
  const insertOption = (roundId, p, t) => {
    const id = newId();
    db.run(`INSERT INTO pitches (id, round_id, author_id, status, title, body, details_json, created_at, updated_at)
      VALUES (?,?,?, 'published', ?,?,?,?,?)`, id, roundId, p.authorId, p.title, p.body, JSON.stringify(p.details), t, t);
    return id;
  };

  r.post('/councils', (req, res) => {
    const body = parse(schemas.council, req.body);
    const options = parseOptions(body.options);
    const id = newId();
    const t = now();
    db.tx(() => {
      db.run(`INSERT INTO rounds (id, group_id, title, description, pitch_type, limit_mode, status, author_id, created_at, updated_at)
        VALUES (?,?,?,?, 'outing', 'unlimited', 'open', ?,?,?)`, id, req.group.id, body.question, body.details, req.me.id, t, t);
      for (const o of options) insertOption(id, { ...o, authorId: req.me.id }, t);
      logActivity(db, req.group.id, req.me.id, `${req.me.display_name} called a Council: "${body.question}".`);
    });
    res.status(201).json({ id });
  });

  /** Any member can add an alternative while the Council is open. */
  r.post('/councils/:roundId/options', (req, res) => {
    const round = loadRound(req);
    if (round.status !== 'open') throw new HttpError(409, 'This Council is closed to new options.');
    const [o] = parseOptions([req.body ?? {}]);
    const count = db.get("SELECT COUNT(*) AS n FROM pitches WHERE round_id = ? AND status = 'published'", round.id).n;
    if (count >= 12) throw new HttpError(409, 'This Council already has 12 options.');
    let id;
    db.tx(() => {
      id = insertOption(round.id, { ...o, authorId: req.me.id }, now());
      logActivity(db, req.group.id, req.me.id, `${req.me.display_name} added "${o.title}" to the Council "${round.title}".`);
    });
    res.status(201).json({ id });
  });

  // ---- Rounds ----
  r.post('/rounds', (req, res) => {
    const body = parse(schemas.round, req.body);
    const id = newId();
    const t = now();
    db.tx(() => {
      db.run(`INSERT INTO rounds (id, group_id, title, description, pitch_type, limit_mode, status, deadline, author_id, created_at, updated_at)
        VALUES (?,?,?,?,?,?, 'open', ?,?,?,?)`, id, req.group.id, body.title, body.description, body.pitchType, body.limitMode, body.deadline, req.me.id, t, t);
      logActivity(db, req.group.id, req.me.id, `${req.me.display_name} called a Council: "${body.title}".`);
    });
    res.status(201).json({ id });
  });

  r.get('/rounds/:roundId', (req, res) => {
    res.json(roundPayload(db, req.group, req.me, loadRound(req)));
  });

  r.patch('/rounds/:roundId', (req, res) => {
    const round = loadRound(req);
    if (!isAuthorOrOrganizer(req, round.author_id)) throw new HttpError(403, 'Only the Council’s creator or an organizer can edit it.');
    const body = parse(schemas.roundEdit, req.body);
    db.run('UPDATE rounds SET title = ?, description = ?, deadline = ?, updated_at = ? WHERE id = ?', body.title, body.description, body.deadline, now(), round.id);
    res.json({ ok: true });
  });

  r.delete('/rounds/:roundId', (req, res) => {
    const round = loadRound(req);
    if (!isAuthorOrOrganizer(req, round.author_id)) throw new HttpError(403, 'Only the Council’s creator or an organizer can delete it.');
    db.tx(() => {
      for (const p of db.all('SELECT id FROM pitches WHERE round_id = ?', round.id)) deleteTargetSocial('pitch', p.id);
      deleteTargetSocial('round', round.id);
      db.run('DELETE FROM rounds WHERE id = ?', round.id);
      logActivity(db, req.group.id, req.me.id, `${req.me.display_name} deleted the Council "${round.title}".`);
    });
    res.json({ ok: true });
  });

  /** Manual open/close. The informational deadline never triggers this. */
  r.put('/rounds/:roundId/status', (req, res) => {
    requireOrganizer(req, 'open or close voting');
    const round = loadRound(req);
    const { status } = parse(schemas.roundStatus, req.body);
    db.run('UPDATE rounds SET status = ?, updated_at = ? WHERE id = ?', status, now(), round.id);
    logActivity(db, req.group.id, req.me.id, `${req.me.display_name} ${status === 'closed' ? 'closed' : 'reopened'} voting on "${round.title}".`);
    res.json({ ok: true });
  });

  /** Manual winner selection. Tallies are advisory only. */
  r.put('/rounds/:roundId/winner', (req, res) => {
    requireOrganizer(req, 'choose the winning pitch');
    const round = loadRound(req);
    const { pitchId } = parse(schemas.winner, req.body);
    if (round.quest_id && pitchId !== round.winner_pitch_id) throw new HttpError(409, 'The winner already became a Side Quest, so it cannot be changed.');
    if (pitchId) {
      const p = db.get("SELECT * FROM pitches WHERE id = ? AND round_id = ? AND status = 'published'", pitchId, round.id);
      if (!p) throw new HttpError(404, 'Only an option in this Council can be chosen.');
      logActivity(db, req.group.id, req.me.id, `${req.me.display_name} chose "${p.title}" as the winner of "${round.title}".`);
    }
    db.run('UPDATE rounds SET winner_pitch_id = ?, updated_at = ? WHERE id = ?', pitchId, now(), round.id);
    res.json({ ok: true });
  });

  /** Manual conversion of the chosen winner into a Side Quest. Dates stay Proposed. */
  r.post('/rounds/:roundId/make-quest', (req, res) => {
    requireOrganizer(req, 'lock in the winner');
    const round = loadRound(req);
    if (!round.winner_pitch_id) throw new HttpError(409, 'Choose a winning pitch first.');
    if (round.quest_id) throw new HttpError(409, 'This Council’s winner is already a Side Quest.');
    const p = db.get('SELECT * FROM pitches WHERE id = ?', round.winner_pitch_id);
    const d = JSON.parse(p.details_json);
    const location = d.destination || d.place || '';
    const qid = newId();
    const t = now();
    db.tx(() => {
      db.run(`INSERT INTO quests (id, group_id, kind, title, location, details, details_json, source_pitch_id, source_round_id, author_id, created_at, updated_at)
        VALUES (?,?, 'side', ?,?,?,?,?,?,?,?,?)`, qid, req.group.id, p.title, location, p.body,
      JSON.stringify({ pitchType: round.pitch_type, ...d }), p.id, round.id, req.me.id, t, t);
      const start = d.startDate || d.date || null;
      if (start) {
        const end = d.endDate && d.endDate >= start ? d.endDate : start;
        db.run('INSERT INTO date_options (id, quest_id, start_date, end_date) VALUES (?,?,?,?)', newId(), qid, start, end);
      }
      db.run('UPDATE rounds SET quest_id = ?, updated_at = ? WHERE id = ?', qid, t, round.id);
      logActivity(db, req.group.id, req.me.id, `${req.me.display_name} turned "${p.title}" into a Side Quest.`);
    });
    res.status(201).json({ questId: qid });
  });

  // ---- Pitches ----
  r.post('/rounds/:roundId/pitches', (req, res) => {
    const round = loadRound(req);
    if (round.status !== 'open') throw new HttpError(409, 'This Council is closed to new options.');
    const body = parsePitch(round, req.body);
    const id = newId();
    db.tx(() => {
      if (round.limit_mode === 'one_each') {
        const existing = db.get('SELECT id FROM pitches WHERE round_id = ? AND author_id = ?', round.id, req.me.id);
        if (existing) throw new HttpError(409, 'This Council allows one option each, and you already have one (it may be a draft). Edit that pitch instead.', { existingPitchId: existing.id });
      }
      const t = now();
      db.run('INSERT INTO pitches (id, round_id, author_id, status, title, body, details_json, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
        id, round.id, req.me.id, body.status, body.title, body.body, JSON.stringify(body.details), t, t);
      if (body.status === 'published') logActivity(db, req.group.id, req.me.id, `${req.me.display_name} pitched "${body.title}" in "${round.title}".`);
    });
    res.status(201).json({ id, status: body.status });
  });

  r.get('/rounds/:roundId/pitches/:pitchId', (req, res) => {
    const round = loadRound(req);
    const p = loadPitch(req, round);
    res.json({ pitch: pitchView(db, p, req.me.id, members(db, req.group.id)), round: { id: round.id, title: round.title, pitchType: round.pitch_type, status: round.status } });
  });

  r.patch('/rounds/:roundId/pitches/:pitchId', (req, res) => {
    const round = loadRound(req);
    const p = loadPitch(req, round);
    if (p.author_id !== req.me.id) throw new HttpError(403, 'Only the person who wrote this pitch can edit it.');
    if (round.status !== 'open') throw new HttpError(409, 'This Council is closed, so options can no longer be edited.');
    const body = parsePitch(round, req.body);
    db.tx(() => {
      db.run('UPDATE pitches SET title = ?, body = ?, details_json = ?, status = ?, updated_at = ? WHERE id = ?',
        body.title, body.body, JSON.stringify(body.details), body.status, now(), p.id);
      if (p.status === 'published' && body.status === 'draft') withdrawPitch(round, p.id);
      if (p.status === 'draft' && body.status === 'published') logActivity(db, req.group.id, req.me.id, `${req.me.display_name} pitched "${body.title}" in "${round.title}".`);
    });
    res.json({ ok: true, status: body.status });
  });

  r.delete('/rounds/:roundId/pitches/:pitchId', (req, res) => {
    const round = loadRound(req);
    const p = loadPitch(req, round);
    if (!isAuthorOrOrganizer(req, p.author_id)) throw new HttpError(403, 'Only the author or an organizer can delete this pitch.');
    if (round.quest_id && round.winner_pitch_id === p.id) throw new HttpError(409, 'This option became a Side Quest and cannot be deleted.');
    db.tx(() => {
      withdrawPitch(round, p.id);
      deleteTargetSocial('pitch', p.id);
      db.run('DELETE FROM pitches WHERE id = ?', p.id);
      if (p.status === 'published') logActivity(db, req.group.id, req.me.id, `${req.me.display_name} removed the pitch "${p.title}".`);
    });
    res.json({ ok: true });
  });

  // ---- Ballots (private) ----
  r.get('/rounds/:roundId/ballot/me', (req, res) => {
    const round = loadRound(req);
    const b = db.get('SELECT rankings_json FROM ballots WHERE round_id = ? AND member_id = ?', round.id, req.me.id);
    res.json({ rankings: b ? JSON.parse(b.rankings_json) : null });
  });

  r.put('/rounds/:roundId/ballot', (req, res) => {
    const round = loadRound(req);
    if (round.status !== 'open') throw new HttpError(409, 'Voting is closed. An organizer can reopen it.');
    const { rankings } = parse(schemas.ballot, req.body);
    if (new Set(rankings).size !== rankings.length) throw new HttpError(400, 'Each pitch can only appear once in your ranking.');
    const published = new Set(db.all("SELECT id FROM pitches WHERE round_id = ? AND status = 'published'", round.id).map((p) => p.id));
    if (rankings.some((id) => !published.has(id))) throw new HttpError(400, 'Your ranking includes a pitch that is no longer available. Reload and try again.');
    if (rankings.length === 0) {
      db.run('DELETE FROM ballots WHERE round_id = ? AND member_id = ?', round.id, req.me.id);
    } else {
      db.run(`INSERT INTO ballots (round_id, member_id, rankings_json, updated_at) VALUES (?,?,?,?)
        ON CONFLICT (round_id, member_id) DO UPDATE SET rankings_json = excluded.rankings_json, updated_at = excluded.updated_at`,
      round.id, req.me.id, JSON.stringify(rankings), now());
    }
    // Deliberately not logged to the activity feed.
    res.json({ ok: true });
  });

  return r;
}
