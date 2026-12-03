/**
 * Works out what needs this member's attention, from the board payload alone.
 * Pure function (no React, no fetch) so it can be unit-tested directly.
 *
 * Privacy: uses only data the server already returns to this member. Date-poll
 * and Council items show totals, never who picked what.
 */

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const ORGANIZER_KINDS = new Set(['lock-in', 'make-quest', 'confirm-date']);

/** Where a quest card lives: Main Quests or Side Quests tab. */
export const questHref = (groupId, q) => `/g/${groupId}/${q.isMain ? 'main' : 'side-quests'}#q-${q.id}`;

/**
 * @param {object} board  GET /api/groups/:id payload
 * @param {string} today  YYYY-MM-DD
 */
export function computeForYou(board, today = todayStr()) {
  const gid = board.group.id;
  const g = `/g/${gid}`;
  const isOrganizer = board.me.role === 'organizer';
  const needs = [];
  const add = (priority, kind, title, detail, href) => needs.push({ priority, kind, title, detail, href });

  for (const r of board.rounds) {
    const open = r.status === 'open';
    const optionCount = r.options?.length ?? r.pitchCount;
    const href = `${g}/side-quests#c-${r.id}`;
    if (open && !r.winner && optionCount > 0 && !r.iVoted) {
      add(1, 'council', `Council: ${r.title}`,
        optionCount === 1 ? 'Tap “I’m in” if you’d go. Only the total is shown.' : `${plural(optionCount, 'option')} to rank. Your ranking is private.`, href);
    }
    if (open && r.myDraftCount > 0) {
      add(3, 'draft', `Finish your draft: ${r.title}`, 'Only you can see it until you publish.', `${g}/rounds/${r.id}`);
    }
    if (isOrganizer && !r.winner && r.ballotCount > 0) {
      add(open ? 5 : 2, 'lock-in', `Lock in: ${r.title}`,
        `${plural(r.ballotCount, 'vote')} so far${open ? ', still open' : ', voting closed'}.`, href);
    }
    if (isOrganizer && r.winner && !r.questId) {
      add(2, 'make-quest', `Make it a Side Quest: ${r.winner.title}`, `Winner of the Council “${r.title}”.`, `${g}/rounds/${r.id}`);
    }
  }

  for (const q of board.quests) {
    if (q.kind !== 'side') continue;
    const href = questHref(gid, q);
    const label = q.isMain ? 'Main Quest' : 'Side Quest';
    if (q.state === 'proposed') {
      if (!q.dateOptions.some((o) => o.mine)) {
        add(1, 'pick-dates', `Pick your dates: ${q.title}`, `${label} · ${plural(q.dateOptions.length, 'date')} suggested. Your picks are private.`, href);
      }
      const picks = q.dateOptions.reduce((n, o) => n + o.count, 0);
      if (isOrganizer && picks > 0) {
        add(4, 'confirm-date', `Confirm a date: ${q.title}`, `${plural(picks, 'date pick')} so far.`, href);
      }
    }
    if (q.state === 'confirmed' && !q.myRsvp && q.confirmed.end >= today) {
      add(1, 'rsvp', `RSVP: ${q.title}`, `${label} · let the group know if you can make it.`, href);
    }
  }

  needs.sort((a, b) => a.priority - b.priority || a.title.localeCompare(b.title));

  const comingUp = board.quests
    .filter((q) => q.kind === 'side' && q.confirmed && q.confirmed.end >= today)
    .sort((a, b) => a.confirmed.start.localeCompare(b.confirmed.start))
    .slice(0, 3);

  const mainQuests = board.quests.filter((q) => q.isMain);

  return { needs, comingUp, mainQuests };
}
