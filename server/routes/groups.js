import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { newId, now } from '../db.js';
import { hashToken, readToken, requireOrganizer } from '../auth.js';
import { parse, schemas, HttpError } from '../validate.js';
import { boardPayload, groupView, meView } from '../views.js';
import { logActivity } from './util.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function inviteCode() {
  const bytes = randomBytes(8);
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
}

/** Routes that do not need an existing membership. */
export function publicGroupRoutes(db) {
  const r = Router();

  r.post('/groups', (req, res) => {
    const token = readToken(req);
    const body = parse(schemas.createGroup, req.body);
    const out = db.tx(() => {
      const g = { id: newId(), code: inviteCode() };
      db.run('INSERT INTO groups (id, name, trip_year, invite_code, is_sample, created_at) VALUES (?,?,?,?,0,?)',
        g.id, body.name, body.tripYear, g.code, now());
      const mId = newId();
      db.run('INSERT INTO members (id, group_id, display_name, token_hash, role, joined_at) VALUES (?,?,?,?,?,?)',
        mId, g.id, body.displayName, hashToken(token), 'organizer', now());
      logActivity(db, g.id, mId, `${body.displayName} started the group.`);
      return { groupId: g.id, inviteCode: g.code };
    });
    res.status(201).json(out);
  });

  r.get('/groups/mine', (req, res) => {
    const token = readToken(req, { required: false });
    if (!token) return res.json({ groups: [] });
    const rows = db.all(`SELECT g.*, m.display_name, m.role,
        (SELECT COUNT(*) FROM members x WHERE x.group_id = g.id) AS member_count
      FROM members m JOIN groups g ON g.id = m.group_id
      WHERE m.token_hash = ? ORDER BY m.joined_at DESC`, hashToken(token));
    res.json({ groups: rows.map((g) => ({ ...groupView(g), myName: g.display_name, myRole: g.role, memberCount: g.member_count })) });
  });

  r.get('/sample', (req, res) => {
    const g = db.get('SELECT * FROM groups WHERE is_sample = 1 ORDER BY created_at LIMIT 1');
    if (!g) throw new HttpError(404, 'The sample group is not available.');
    res.json({ group: groupView(g) });
  });

  /** Public preview of an invite: name and size only. */
  r.get('/invites/:code', (req, res) => {
    const g = db.get('SELECT * FROM groups WHERE invite_code = ?', String(req.params.code).trim().toUpperCase());
    if (!g) throw new HttpError(404, 'That invite code does not match any group. Check the code and try again.');
    const token = readToken(req, { required: false });
    const existing = token ? db.get('SELECT * FROM members WHERE group_id = ? AND token_hash = ?', g.id, hashToken(token)) : null;
    const memberCount = db.get('SELECT COUNT(*) AS n FROM members WHERE group_id = ?', g.id).n;
    res.json({
      group: { id: g.id, name: g.name, tripYear: g.trip_year, isSample: !!g.is_sample, memberCount },
      me: existing ? meView(existing) : null,
    });
  });

  r.post('/invites/:code/join', (req, res) => {
    const token = readToken(req);
    const { displayName } = parse(schemas.join, req.body);
    const g = db.get('SELECT * FROM groups WHERE invite_code = ?', String(req.params.code).trim().toUpperCase());
    if (!g) throw new HttpError(404, 'That invite code does not match any group. Check the code and try again.');
    const out = db.tx(() => {
      const existing = db.get('SELECT * FROM members WHERE group_id = ? AND token_hash = ?', g.id, hashToken(token));
      if (existing) {
        db.run('UPDATE members SET display_name = ? WHERE id = ?', displayName, existing.id);
        return { groupId: g.id, memberId: existing.id, alreadyMember: true };
      }
      const id = newId();
      // Sample-group visitors are organizers so they can try every flow.
      const role = g.is_sample ? 'organizer' : 'member';
      db.run('INSERT INTO members (id, group_id, display_name, token_hash, role, joined_at) VALUES (?,?,?,?,?,?)',
        id, g.id, displayName, hashToken(token), role, now());
      logActivity(db, g.id, id, `${displayName} joined the group.`);
      return { groupId: g.id, memberId: id, alreadyMember: false };
    });
    res.status(out.alreadyMember ? 200 : 201).json(out);
  });

  return r;
}

/** Routes mounted under /groups/:groupId with membership already verified. */
export function memberGroupRoutes(db) {
  const r = Router({ mergeParams: true });

  r.get('/', (req, res) => res.json(boardPayload(db, req.group, req.me)));

  r.patch('/me', (req, res) => {
    const { displayName } = parse(schemas.rename, req.body);
    db.run('UPDATE members SET display_name = ? WHERE id = ?', displayName, req.me.id);
    res.json({ ok: true });
  });

  r.post('/members/:memberId/promote', (req, res) => {
    requireOrganizer(req, 'promote members');
    const m = db.get('SELECT * FROM members WHERE id = ? AND group_id = ?', req.params.memberId, req.group.id);
    if (!m) throw new HttpError(404, 'That member is not in this group.');
    db.run("UPDATE members SET role = 'organizer' WHERE id = ?", m.id);
    logActivity(db, req.group.id, req.me.id, `${req.me.display_name} made ${m.display_name} an organizer.`);
    res.json({ ok: true });
  });

  r.put('/main-quest', (req, res) => {
    requireOrganizer(req, 'pin the Main Quest');
    const { questId } = parse(schemas.mainQuest, req.body);
    if (questId) {
      const q = db.get("SELECT * FROM quests WHERE id = ? AND group_id = ? AND kind = 'side'", questId, req.group.id);
      if (!q) throw new HttpError(404, 'Only a Side Quest in this group can be pinned as the Main Quest.');
      logActivity(db, req.group.id, req.me.id, `${req.me.display_name} pinned "${q.title}" as the Main Quest.`);
    } else {
      logActivity(db, req.group.id, req.me.id, `${req.me.display_name} unpinned the Main Quest.`);
    }
    db.run('UPDATE groups SET main_quest_id = ? WHERE id = ?', questId, req.group.id);
    res.json({ ok: true });
  });

  return r;
}
