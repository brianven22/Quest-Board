/**
 * Read models returned to the client.
 *
 * PRIVACY RULES (enforced here, not in the UI):
 *  - Ballot rankings of other members are never included. Only aggregate IRV rounds.
 *  - Date-poll selections are returned as counts plus `mine` for the requester only.
 *  - Draft pitches are only included for their author.
 *  - Member token hashes are never included.
 */
import { tallyIrv } from './irv.js';

export function members(db, groupId) {
  const rows = db.all('SELECT id, display_name, role, joined_at FROM members WHERE group_id = ? ORDER BY joined_at, id', groupId);
  const map = new Map(rows.map((m) => [m.id, { id: m.id, name: m.display_name, role: m.role, joinedAt: m.joined_at }]));
  return map;
}

const who = (mm, id) => {
  const m = mm.get(id);
  return m ? { id: m.id, name: m.name } : { id, name: 'Former member' };
};

export function reactionSummary(db, targetType, targetId, meId, mm) {
  const rows = db.all('SELECT member_id, kind FROM reactions WHERE target_type = ? AND target_id = ? ORDER BY created_at', targetType, targetId);
  const comments = db.get('SELECT COUNT(*) AS n FROM comments WHERE target_type = ? AND target_id = ?', targetType, targetId).n;
  const likers = rows.filter((r) => r.kind === 'like').map((r) => who(mm, r.member_id));
  return {
    likes: likers.length,
    dislikes: rows.filter((r) => r.kind === 'dislike').length, // count only — dislikers are never named
    comments,
    mine: rows.find((r) => r.member_id === meId)?.kind ?? null,
    likers,
  };
}

const RSVP_KEYS = { side: ['going', 'maybe', 'cant'], log: ['interested', 'not_for_me'] };

export function questView(db, q, meId, mm) {
  const keys = RSVP_KEYS[q.kind];
  const rsvpRows = db.all('SELECT member_id, status FROM rsvps WHERE quest_id = ? ORDER BY updated_at', q.id);
  const rsvp = Object.fromEntries(keys.map((k) => [k, rsvpRows.filter((r) => r.status === k).map((r) => who(mm, r.member_id))]));
  let dateOptions = [];
  let confirmed = null;
  let state = null;
  if (q.kind === 'side') {
    const opts = db.all('SELECT * FROM date_options WHERE quest_id = ? ORDER BY start_date, end_date', q.id);
    dateOptions = opts.map((o) => ({
      id: o.id,
      start: o.start_date,
      end: o.end_date,
      count: db.get('SELECT COUNT(*) AS n FROM date_votes WHERE option_id = ?', o.id).n,
      mine: !!db.get('SELECT 1 AS x FROM date_votes WHERE option_id = ? AND member_id = ?', o.id, meId),
    }));
    const c = opts.find((o) => o.id === q.confirmed_option_id);
    if (c) confirmed = { optionId: c.id, start: c.start_date, end: c.end_date };
    state = confirmed ? 'confirmed' : dateOptions.length ? 'proposed' : 'unscheduled';
  }
  return {
    id: q.id,
    kind: q.kind,
    title: q.title,
    location: q.location,
    details: q.details,
    pitchDetails: q.details_json ? JSON.parse(q.details_json) : null,
    sourceRoundId: q.source_round_id,
    sourcePitchId: q.source_pitch_id,
    author: who(mm, q.author_id),
    state,
    dateOptions,
    confirmed,
    rsvp,
    myRsvp: rsvpRows.find((r) => r.member_id === meId)?.status ?? null,
    isMain: !!q.is_main,
    reactions: reactionSummary(db, 'quest', q.id, meId, mm),
    createdAt: q.created_at,
    updatedAt: q.updated_at,
  };
}

export function pitchView(db, p, meId, mm) {
  return {
    id: p.id,
    roundId: p.round_id,
    status: p.status,
    title: p.title,
    body: p.body,
    details: JSON.parse(p.details_json),
    author: who(mm, p.author_id),
    isMine: p.author_id === meId,
    reactions: p.status === 'published' ? reactionSummary(db, 'pitch', p.id, meId, mm) : null,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}

export function roundSummary(db, r, meId, mm) {
  const published = db.all("SELECT id, title, details_json, author_id FROM pitches WHERE round_id = ? AND status = 'published' ORDER BY created_at, id", r.id);
  const tally = roundResults(db, r.id);
  const firstChoice = tally.rounds[0]?.counts ?? {};
  const winner = published.find((p) => p.id === r.winner_pitch_id) ?? null;
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    pitchType: r.pitch_type,
    limitMode: r.limit_mode,
    status: r.status,
    deadline: r.deadline,
    author: who(mm, r.author_id),
    pitchCount: published.length,
    myDraftCount: db.get("SELECT COUNT(*) AS n FROM pitches WHERE round_id = ? AND status = 'draft' AND author_id = ?", r.id, meId).n,
    ballotCount: db.get('SELECT COUNT(*) AS n FROM ballots WHERE round_id = ?', r.id).n,
    iVoted: !!db.get('SELECT 1 AS x FROM ballots WHERE round_id = ? AND member_id = ?', r.id, meId),
    winner: winner ? { id: winner.id, title: winner.title } : null,
    // Council options with aggregate first-choice counts only. Never who voted.
    options: published.map((p) => ({
      id: p.id,
      title: p.title,
      details: JSON.parse(p.details_json),
      author: who(mm, p.author_id),
      firstChoice: firstChoice[p.id] ?? 0,
    })),
    questId: r.quest_id,
    reactions: reactionSummary(db, 'round', r.id, meId, mm),
    createdAt: r.created_at,
  };
}

/** Aggregate-only results. Individual ballots never leave the server. */
export function roundResults(db, roundId) {
  const candidates = db.all("SELECT id FROM pitches WHERE round_id = ? AND status = 'published' ORDER BY created_at", roundId).map((p) => p.id);
  const ballots = db.all('SELECT rankings_json FROM ballots WHERE round_id = ?', roundId).map((b) => JSON.parse(b.rankings_json));
  return tallyIrv(candidates, ballots);
}

export function groupView(g) {
  return { id: g.id, name: g.name, tripYear: g.trip_year, inviteCode: g.invite_code, isSample: !!g.is_sample };
}

export function meView(me) {
  return { id: me.id, name: me.display_name, role: me.role };
}

export function boardPayload(db, group, me) {
  const mm = members(db, group.id);
  const rounds = db.all('SELECT * FROM rounds WHERE group_id = ? ORDER BY status = \'closed\', created_at DESC', group.id)
    .map((r) => roundSummary(db, r, me.id, mm));
  const quests = db.all('SELECT * FROM quests WHERE group_id = ? ORDER BY created_at DESC', group.id)
    .map((q) => questView(db, q, me.id, mm));
  const expenses = db.all('SELECT * FROM expenses WHERE group_id = ? ORDER BY date DESC, created_at DESC', group.id)
    .map((e) => expenseView(e, mm));
  const subtotals = db.all('SELECT currency, SUM(amount_cents) AS cents, COUNT(*) AS n FROM expenses WHERE group_id = ? GROUP BY currency ORDER BY currency', group.id)
    .map((s) => ({ currency: s.currency, cents: s.cents, count: s.n }));
  const activity = db.all('SELECT id, member_id, summary, created_at FROM activity WHERE group_id = ? ORDER BY id DESC LIMIT 25', group.id)
    .map((a) => ({ id: a.id, member: a.member_id ? who(mm, a.member_id) : null, summary: a.summary, at: a.created_at }));
  return {
    group: groupView(group),
    me: meView(me),
    members: [...mm.values()].map((m) => ({ ...m, isMe: m.id === me.id })),
    rounds,
    quests,
    expenses,
    expenseSubtotals: subtotals,
    activity,
  };
}

export function expenseView(e, mm) {
  return {
    id: e.id,
    title: e.title,
    amountCents: e.amount_cents,
    currency: e.currency,
    category: e.category,
    payer: who(mm, e.payer_member_id),
    date: e.date,
    notes: e.notes,
    createdBy: who(mm, e.created_by),
    updatedAt: e.updated_at,
  };
}

export function roundPayload(db, group, me, round) {
  const mm = members(db, group.id);
  const pitches = db.all(
    "SELECT * FROM pitches WHERE round_id = ? AND (status = 'published' OR author_id = ?) ORDER BY created_at",
    round.id, me.id,
  ).map((p) => pitchView(db, p, me.id, mm));
  const mine = db.get('SELECT rankings_json FROM ballots WHERE round_id = ? AND member_id = ?', round.id, me.id);
  return {
    group: groupView(group),
    me: meView(me),
    round: roundSummary(db, round, me.id, mm),
    pitches,
    myBallot: mine ? JSON.parse(mine.rankings_json) : null,
    results: roundResults(db, round.id),
  };
}
