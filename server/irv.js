/**
 * Instant-runoff tally. Pure function; returns only aggregate counts.
 * The result is informational: it never selects a winner on its own.
 *
 * @param {string[]} candidates  ids eligible this round (published pitches)
 * @param {string[][]} ballots   each ballot is an ordered list of candidate ids
 * @returns {{ballotCount:number, rounds:Array<{counts:Record<string,number>, exhausted:number, eliminated:string[]}>, leader:string|null, tied:string[]}}
 */
export function tallyIrv(candidates, ballots) {
  const valid = new Set(candidates);
  const clean = ballots
    .map((b) => [...new Set(b)].filter((id) => valid.has(id)))
    .filter((b) => b.length > 0);
  const result = { ballotCount: clean.length, rounds: [], leader: null, tied: [] };
  if (candidates.length === 0 || clean.length === 0) return result;

  const remaining = new Set(candidates);
  for (let guard = 0; guard < candidates.length + 1; guard++) {
    const counts = Object.fromEntries([...remaining].map((id) => [id, 0]));
    let exhausted = 0;
    for (const b of clean) {
      const top = b.find((id) => remaining.has(id));
      if (top) counts[top]++; else exhausted++;
    }
    const active = clean.length - exhausted;
    const round = { counts, exhausted, eliminated: [] };
    result.rounds.push(round);

    const entries = Object.entries(counts);
    const max = Math.max(...entries.map(([, n]) => n));
    const leaders = entries.filter(([, n]) => n === max).map(([id]) => id);
    if (active > 0 && max * 2 > active) { result.leader = leaders[0]; return result; }
    if (remaining.size === 1) { result.leader = [...remaining][0]; return result; }

    const min = Math.min(...entries.map(([, n]) => n));
    const lowest = entries.filter(([, n]) => n === min).map(([id]) => id);
    if (lowest.length === remaining.size) { result.tied = lowest; return result; }
    round.eliminated = lowest;
    for (const id of lowest) remaining.delete(id);
  }
  return result;
}
