import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, groupWith } from './helpers.js';
import { tallyIrv } from '../../server/irv.js';

async function tripRound(org, g, extra = {}) {
  const r = await org.post(`${g}/rounds`, { title: 'Summer', pitchType: 'trip', limitMode: 'one_each', ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return `${g}/rounds/${r.body.id}`;
}
const pitch = (who, rp, title, status = 'published', details = { destination: title }) =>
  who.post(`${rp}/pitches`, { title, body: `Pitch for ${title}`, status, details });

test('IRV tally: majority, eliminations, ties, exhausted ballots', () => {
  assert.equal(tallyIrv(['a', 'b'], [['a'], ['a'], ['b']]).leader, 'a');
  const r = tallyIrv(['a', 'b', 'c'], [['a', 'c'], ['b', 'c'], ['c', 'b'], ['c', 'a'], ['b']]);
  assert.deepEqual(r.rounds[0].counts, { a: 1, b: 2, c: 2 });
  assert.deepEqual(r.rounds[0].eliminated, ['a']);
  assert.equal(r.leader, 'c');
  const tie = tallyIrv(['a', 'b'], [['a'], ['b']]);
  assert.equal(tie.leader, null);
  assert.deepEqual(tie.tied.sort(), ['a', 'b']);
  assert.equal(tallyIrv(['a'], []).ballotCount, 0);
  const ex = tallyIrv(['a', 'b', 'c'], [['a'], ['b'], ['c', 'b'], ['b']]);
  assert.equal(ex.leader, 'b');
});

test('pitch details are validated per round type', async () => {
  const { app } = setup();
  const { org, g } = await groupWith(app, 0);
  const rp = await tripRound(org, g, { limitMode: 'unlimited' });

  const missing = await org.post(`${rp}/pitches`, { title: 'x', body: 'y', details: {} });
  assert.equal(missing.status, 400);
  assert.ok(missing.body.fields.destination);

  const wrongType = await org.post(`${rp}/pitches`, { title: 'x', body: 'y', details: { destination: 'A', place: 'Pub' } });
  assert.equal(wrongType.status, 400, 'outing field rejected on trip pitch');

  const badDates = await org.post(`${rp}/pitches`, { title: 'x', body: 'y', details: { destination: 'A', startDate: '2027-02-10', endDate: '2027-02-01' } });
  assert.equal(badDates.status, 400);
  assert.ok(badDates.body.fields.endDate);

  const badCost = await org.post(`${rp}/pitches`, { title: 'x', body: 'y', details: { destination: 'A', costs: [{ label: 'Cabin', amount: -5, currency: 'usd' }] } });
  assert.equal(badCost.status, 400);

  const full = await org.post(`${rp}/pitches`, {
    title: 'Ski', body: 'Snow', status: 'published', details: {
      destination: 'Ridge', startDate: '2027-02-14', endDate: '2027-02-20', nights: 6, activities: ['Ski'],
      housing: 'Cabin', housingUrl: 'https://example.com/cabin', itinerary: [{ label: 'Day 1', plan: 'Arrive' }],
      costs: [{ label: 'Cabin', amount: 450.5, currency: 'usd', basis: 'per_person' }], links: [{ label: 'Resort', url: 'https://example.com' }],
    },
  });
  assert.equal(full.status, 201, JSON.stringify(full.body));
  const got = await org.get(`${rp}/pitches/${full.body.id}`);
  assert.equal(got.body.pitch.details.costs[0].currency, 'USD');

  const out = await org.post(`${g}/rounds`, { title: 'Friday', pitchType: 'outing', limitMode: 'unlimited' });
  const op = `${g}/rounds/${out.body.id}`;
  assert.equal((await org.post(`${op}/pitches`, { title: 'Thai', body: 'Yum', details: {} })).status, 201, 'place is optional for outings');
  assert.equal((await org.post(`${op}/pitches`, { title: 'Thai', body: 'Yum', details: { place: 'Sukho', priceLevel: 2, date: '2027-01-08', time: '19:30' } })).status, 201);
});

test('drafts are invisible to others; one-each counts drafts', async () => {
  const { app } = setup();
  const { org, others: [m1], g } = await groupWith(app, 1);
  const rp = await tripRound(org, g);
  const d = await pitch(m1, rp, 'Secret plan', 'draft');
  assert.equal(d.status, 201);

  const asOrg = await org.get(rp);
  assert.equal(asOrg.body.pitches.length, 0);
  assert.ok(!JSON.stringify(asOrg.body).includes('Secret plan'));
  assert.equal((await org.get(`${rp}/pitches/${d.body.id}`)).status, 404);
  assert.equal((await org.put('/reactions'.replace('/', `${g}/`), { targetType: 'pitch', targetId: d.body.id, kind: 'like' })).status, 404);

  const asAuthor = await m1.get(rp);
  assert.equal(asAuthor.body.pitches[0].status, 'draft');
  assert.equal(asAuthor.body.round.pitchCount, 0);

  const second = await pitch(m1, rp, 'Another');
  assert.equal(second.status, 409);
  assert.equal(second.body.existingPitchId, d.body.id);

  // Drafts can't be ranked.
  assert.equal((await org.put(`${rp}/ballot`, { rankings: [d.body.id] })).status, 400);

  // Publish, now visible.
  const pub = await m1.patch(`${rp}/pitches/${d.body.id}`, { title: 'Secret plan', body: 'Now public', status: 'published', details: { destination: 'X' } });
  assert.equal(pub.status, 200);
  assert.equal((await org.get(rp)).body.pitches.length, 1);
  // Only the author edits.
  assert.equal((await org.patch(`${rp}/pitches/${d.body.id}`, { title: 'Hijack', body: 'x', status: 'published', details: { destination: 'X' } })).status, 403);
});

test('ballots are private: results are aggregate only, own ballot only via /me', async () => {
  const { app } = setup();
  const { org, others: [a, b], g } = await groupWith(app, 2);
  const rp = await tripRound(org, g);
  const p1 = (await pitch(org, rp, 'Ski')).body.id;
  const p2 = (await pitch(a, rp, 'Beach')).body.id;
  const p3 = (await pitch(b, rp, 'City')).body.id;

  assert.equal((await a.put(`${rp}/ballot`, { rankings: [p2, p1] })).status, 200);
  assert.equal((await b.put(`${rp}/ballot`, { rankings: [p3, p2] })).status, 200);
  assert.equal((await org.put(`${rp}/ballot`, { rankings: [p1, p1] })).status, 400, 'duplicates rejected');
  assert.equal((await org.put(`${rp}/ballot`, { rankings: [p1, p2, p3] })).status, 200);

  const asOrg = (await org.get(rp)).body;
  assert.deepEqual(asOrg.myBallot, [p1, p2, p3]);
  assert.equal(asOrg.results.ballotCount, 3);
  assert.ok(asOrg.results.rounds.length >= 1);
  // No member IDs anywhere in the results; no other ballots in payload.
  const resultsJson = JSON.stringify(asOrg.results);
  for (const m of [a.memberId, b.memberId]) assert.ok(!resultsJson.includes(m));
  assert.ok(!('ballots' in asOrg));
  assert.deepEqual((await a.get(`${rp}/ballot/me`)).body.rankings, [p2, p1]);
  assert.deepEqual((await b.get(`${rp}/ballot/me`)).body.rankings, [p3, p2]);

  // Tally never sets a winner.
  assert.equal(asOrg.round.winner, null);
});

test('winner is manual and organizer-only; deadline is informational; closing is manual', async () => {
  const { app } = setup();
  const { org, others: [a], g } = await groupWith(app, 1);
  const rp = await tripRound(org, g, { deadline: '2000-01-01' });
  const p1 = (await pitch(org, rp, 'Ski')).body.id;
  const p2 = (await pitch(a, rp, 'Beach')).body.id;

  // Past deadline: still open and accepting ballots.
  assert.equal((await a.put(`${rp}/ballot`, { rankings: [p1] })).status, 200);
  assert.equal((await org.put(`${rp}/ballot`, { rankings: [p1] })).status, 200);
  let view = (await org.get(rp)).body;
  assert.equal(view.round.status, 'open');
  assert.equal(view.results.leader, p1);
  assert.equal(view.round.winner, null, 'unanimous leader still not auto-selected');

  assert.equal((await a.put(`${rp}/winner`, { pitchId: p1 })).status, 403);
  assert.equal((await a.put(`${rp}/status`, { status: 'closed' })).status, 403);

  assert.equal((await org.put(`${rp}/status`, { status: 'closed' })).status, 200);
  assert.equal((await a.put(`${rp}/ballot`, { rankings: [p2] })).status, 409);
  assert.equal((await a.post(`${rp}/pitches`, { title: 'Late', body: 'x', details: { destination: 'y' } })).status, 409);

  // Organizer may pick a non-leader.
  assert.equal((await org.put(`${rp}/winner`, { pitchId: p2 })).status, 200);
  view = (await org.get(rp)).body;
  assert.equal(view.round.winner.id, p2);
  assert.equal((await org.put(`${rp}/status`, { status: 'open' })).status, 200);
});

test('make-quest: needs organizer + winner, runs once, dates stay Proposed', async () => {
  const { app } = setup();
  const { org, others: [a], g } = await groupWith(app, 1);
  const rp = await tripRound(org, g);
  const p1 = (await pitch(org, rp, 'Ski', 'published', { destination: 'Ridge', startDate: '2027-02-14', endDate: '2027-02-20', activities: ['Ski'] })).body.id;

  assert.equal((await org.post(`${rp}/make-quest`)).status, 409, 'no winner yet');
  await org.put(`${rp}/winner`, { pitchId: p1 });
  assert.equal((await a.post(`${rp}/make-quest`)).status, 403);
  const made = await org.post(`${rp}/make-quest`);
  assert.equal(made.status, 201);
  assert.equal((await org.post(`${rp}/make-quest`)).status, 409, 'only once');

  const q = (await org.get(`${g}/quests/${made.body.questId}`)).body.quest;
  assert.equal(q.kind, 'side');
  assert.equal(q.title, 'Ski');
  assert.equal(q.location, 'Ridge');
  assert.equal(q.state, 'proposed');
  assert.deepEqual(q.dateOptions.map((o) => [o.start, o.end]), [['2027-02-14', '2027-02-20']]);
  assert.equal(q.confirmed, null);
  assert.deepEqual(q.pitchDetails.activities, ['Ski']);
  assert.equal((await org.put(`${rp}/winner`, { pitchId: null })).status, 409, 'winner locked after conversion');
});

test('unpublishing a pitch removes it from ballots and clears winner', async () => {
  const { app } = setup();
  const { org, others: [a], g } = await groupWith(app, 1);
  const rp = await tripRound(org, g, { limitMode: 'unlimited' });
  const p1 = (await pitch(a, rp, 'Ski')).body.id;
  const p2 = (await pitch(a, rp, 'Beach')).body.id;
  await org.put(`${rp}/ballot`, { rankings: [p1, p2] });
  await org.put(`${rp}/winner`, { pitchId: p1 });
  await a.patch(`${rp}/pitches/${p1}`, { title: 'Ski', body: 'x', status: 'draft', details: { destination: 'Ski' } });
  const v = (await org.get(rp)).body;
  assert.deepEqual(v.myBallot, [p2]);
  assert.equal(v.round.winner, null);
});
