import { now } from '../db.js';

/** Activity feed entry. Never call this for ballots, date-poll picks, or drafts. */
export function logActivity(db, groupId, memberId, summary) {
  db.run('INSERT INTO activity (group_id, member_id, summary, created_at) VALUES (?,?,?,?)', groupId, memberId, summary.slice(0, 300), now());
}
