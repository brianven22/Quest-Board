/**
 * Works out what needs this member's attention, from the board payload alone.
 * Pure function (no React, no fetch) so it can be unit-tested directly.
 *
 * Privacy: uses only data the server already returns to this member. Date-poll
 * items show total pick counts, never who picked.
 */

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * @param {object} board  GET /api/groups/:id payload
 * @param {string} today  YYYY-MM-DD
 * @returns {{needs: Array<{kind:string,title:string,detail:string,href:string,priority:number}>, comingUp: object[], bigTrip: object|null}}
 */
export function computeForYou(board, today = todayStr()) {
  const g = `/g/${board.group.id}`;
  const isOrganizer = board.me.role === 'organizer';
  const needs = [];
  const add = (priority, kind, title, detail, href) => needs.push({ priority, kind, title, detail, href });

  for (const r of board.rounds) {
    const open = r.status === 'open';
    if (open && r.pitchCount > 0 && !r.iVoted) {
      add(1, 'rank', `Rank the pitches: ${r.title}`, `${plural(r.pitchCount, 'pitch', 'pitches')} to rank. Your ranking is private.`, `${g}/rounds/${r.id}`);
    }
    if (open && r.myDraftCount > 0) {
      add(3, 'draft', `Finish your draft: ${r.title}`, 'Only you can see it until you publish.', `${g}/rounds/${r.id}`);
    }
    if (isOrganizer && !r.winner && r.ballotCount > 0) {
      add(open ? 5 : 2, 'choose-winner', `Choose a winner: ${r.title}`,
        `${plural(r.ballotCount, 'ballot')} in${open ? ', voting still open' : ', voting closed'}.`, `${g}/rounds/${r.id}`);
    }
    if (isOrganizer && r.winner && !r.questId) {
      add(2, 'make-plan', `Turn the winner into a plan: ${r.winner.title}`, `Winner of "${r.title}".`, `${g}/rounds/${r.id}`);
    }
  }

  for (const q of board.quests) {
    if (q.kind !== 'side') continue;
    if (q.state === 'proposed') {
      if (!q.dateOptions.some((o) => o.mine)) {
        add(1, 'pick-dates', `Pick your dates: ${q.title}`, `${plural(q.dateOptions.length, 'date')} suggested. Your picks are private.`, `${g}/plans#q-${q.id}`);
      }
      const picks = q.dateOptions.reduce((n, o) => n + o.count, 0);
      if (isOrganizer && picks > 0) {
        add(4, 'confirm-date', `Confirm a date: ${q.title}`, `${plural(picks, 'date pick')} so far.`, `${g}/plans#q-${q.id}`);
      }
    }
    if (q.state === 'confirmed' && !q.myRsvp && q.confirmed.end >= today) {
      add(1, 'rsvp', `RSVP: ${q.title}`, 'Let the group know if you can make it.', `${g}/plans#q-${q.id}`);
    }
  }

  needs.sort((a, b) => a.priority - b.priority || a.title.localeCompare(b.title));

  const comingUp = board.quests
    .filter((q) => q.kind === 'side' && q.confirmed && q.confirmed.end >= today)
    .sort((a, b) => a.confirmed.start.localeCompare(b.confirmed.start))
    .slice(0, 3);

  const bigTrip = board.quests.find((q) => q.isMainQuest) ?? null;

  return { needs, comingUp, bigTrip };
}
