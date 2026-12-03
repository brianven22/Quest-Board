import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, groupWith } from './helpers.js';

async function sideQuest(who, g, dates) {
  const r = await who.post(`${g}/quests`, { kind: 'side', title: 'Hike', location: 'Falls', details: 'Bring water', dates });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id;
}

test('quest validation and states', async () => {
  const { app } = setup();
  const { org, g } = await groupWith(app, 0);
  const bad = await org.post(`${g}/quests`, { kind: 'side', title: ' ', dates: [{ start: '2027-02-30' }] });
  assert.equal(bad.status, 400);
  const badDate = await org.post(`${g}/quests`, { kind: 'side', title: 'x', dates: [{ start: '2027-02-30' }] });
  assert.equal(badDate.status, 400);
  assert.ok(badDate.body.fields['dates.0.start']);
  assert.equal((await org.post(`${g}/quests`, { kind: 'log', title: 'x', dates: [{ start: '2027-01-01' }] })).status, 400, 'log has no dates');

  const unscheduled = await sideQuest(org, g, []);
  const proposed = await sideQuest(org, g, [{ start: '2027-03-01' }, { start: '2027-03-07', end: '2027-03-08' }]);
  const board = (await org.get(g)).body;
  const byId = Object.fromEntries(board.quests.map((q) => [q.id, q]));
  assert.equal(byId[unscheduled].state, 'unscheduled');
  assert.equal(byId[proposed].state, 'proposed');
  assert.equal(byId[proposed].dateOptions[1].end, '2027-03-08');
});

test('date poll is private: counts + own selection only, never who', async () => {
  const { app } = setup();
  const { org, others: [a, b], g } = await groupWith(app, 2);
  const qid = await sideQuest(org, g, [{ start: '2027-03-01' }, { start: '2027-03-02' }]);
  const q0 = (await org.get(`${g}/quests/${qid}`)).body.quest;
  const [d1, d2] = q0.dateOptions.map((o) => o.id);

  assert.equal((await a.put(`${g}/quests/${qid}/availability`, { optionIds: [d1, d2] })).status, 200);
  assert.equal((await b.put(`${g}/quests/${qid}/availability`, { optionIds: [d1] })).status, 200);
  assert.equal((await b.put(`${g}/quests/${qid}/availability`, { optionIds: ['nope'] })).status, 400);

  const asOrg = (await org.get(`${g}/quests/${qid}`)).body.quest;
  assert.deepEqual(asOrg.dateOptions.map((o) => ({ count: o.count, mine: o.mine })), [{ count: 2, mine: false }, { count: 1, mine: false }]);
  for (const o of asOrg.dateOptions) assert.deepEqual(Object.keys(o).sort(), ['count', 'end', 'id', 'mine', 'start']);
  const boardJson = JSON.stringify((await org.get(g)).body);
  assert.ok(!boardJson.includes('date_votes'));
  const asB = (await b.get(`${g}/quests/${qid}`)).body.quest;
  assert.deepEqual(asB.dateOptions.map((o) => o.mine), [true, false]);

  // Majority never confirms automatically.
  assert.equal(asOrg.state, 'proposed');
  assert.equal(asOrg.confirmed, null);
  // Activity feed does not mention availability.
  const acts = (await org.get(g)).body.activity.map((x) => x.summary).join(' ');
  assert.ok(!/availab/i.test(acts));
});

test('confirm is organizer-only; RSVP only after confirmation; name lists per status', async () => {
  const { app } = setup();
  const { org, others: [a, b], g } = await groupWith(app, 2);
  const qid = await sideQuest(a, g, [{ start: '2027-03-01' }, { start: '2027-03-02' }]);
  const [d1, d2] = (await org.get(`${g}/quests/${qid}`)).body.quest.dateOptions.map((o) => o.id);

  assert.equal((await a.put(`${g}/quests/${qid}/rsvp`, { status: 'going' })).status, 409, 'no RSVP before confirmation');
  assert.equal((await a.put(`${g}/quests/${qid}/confirm`, { optionId: d1 })).status, 403);
  assert.equal((await org.put(`${g}/quests/${qid}/confirm`, { optionId: d2 })).status, 200, 'organizer may confirm any date');
  assert.equal((await a.put(`${g}/quests/${qid}/availability`, { optionIds: [d1] })).status, 409, 'poll closed after confirm');

  assert.equal((await a.put(`${g}/quests/${qid}/rsvp`, { status: 'going' })).status, 200);
  assert.equal((await b.put(`${g}/quests/${qid}/rsvp`, { status: 'maybe' })).status, 200);
  assert.equal((await org.put(`${g}/quests/${qid}/rsvp`, { status: 'cant' })).status, 200);
  assert.equal((await org.put(`${g}/quests/${qid}/rsvp`, { status: 'interested' })).status, 400);

  const q = (await b.get(`${g}/quests/${qid}`)).body.quest;
  assert.equal(q.state, 'confirmed');
  assert.equal(q.confirmed.start, '2027-03-02');
  assert.deepEqual(q.rsvp.going.map((m) => m.name), ['Member 1']);
  assert.deepEqual(q.rsvp.maybe.map((m) => m.name), ['Member 2']);
  assert.deepEqual(q.rsvp.cant.map((m) => m.name), ['Olive']);
  assert.equal(q.myRsvp, 'maybe');

  // Clearing RSVP
  await b.put(`${g}/quests/${qid}/rsvp`, { status: null });
  assert.equal((await b.get(`${g}/quests/${qid}`)).body.quest.rsvp.maybe.length, 0);
});

test('quest log uses Interested / Not for me', async () => {
  const { app } = setup();
  const { org, others: [a], g } = await groupWith(app, 1);
  const r = await org.post(`${g}/quests`, { kind: 'log', title: 'Balloon ride' });
  const qid = r.body.id;
  assert.equal((await a.put(`${g}/quests/${qid}/rsvp`, { status: 'going' })).status, 400);
  assert.equal((await a.put(`${g}/quests/${qid}/rsvp`, { status: 'interested' })).status, 200);
  assert.equal((await org.put(`${g}/quests/${qid}/rsvp`, { status: 'not_for_me' })).status, 200);
  const q = (await a.get(`${g}/quests/${qid}`)).body.quest;
  assert.deepEqual(Object.keys(q.rsvp).sort(), ['interested', 'not_for_me']);
  assert.equal(q.rsvp.interested[0].name, 'Member 1');
  assert.equal(q.state, null);
});

test('move a quest between Main and Side: organizer only, never a Quest Log entry', async () => {
  const { app } = setup();
  const { org, others: [a], g } = await groupWith(app, 1);
  const side = await sideQuest(org, g, []);
  const log = (await org.post(`${g}/quests`, { kind: 'log', title: 'Idea' })).body.id;
  assert.equal((await a.put(`${g}/quests/${side}/main`, { isMain: true })).status, 403);
  assert.equal((await org.put(`${g}/quests/${log}/main`, { isMain: true })).status, 400);
  assert.equal((await org.put(`${g}/quests/${side}/main`, { isMain: true })).status, 200);
  assert.equal((await a.get(`${g}/quests/${side}`)).body.quest.isMain, true);
  assert.equal((await org.put(`${g}/quests/${side}/main`, { isMain: false })).status, 200);
  assert.equal((await a.get(`${g}/quests/${side}`)).body.quest.isMain, false);
});

test('Main Quest: full trip form, validated; its dates become a candidate an organizer confirms', async () => {
  const { app } = setup();
  const { org, others: [a], g } = await groupWith(app, 1);
  const bad = await a.post(`${g}/quests`, { kind: 'main', title: 'Big trip', trip: {} });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.fields['trip.destination']);
  const badDates = await a.post(`${g}/quests`, { kind: 'main', title: 'Big trip', trip: { destination: 'X', startDate: '2027-07-10', endDate: '2027-07-01' } });
  assert.ok(badDates.body.fields['trip.endDate']);

  const r = await a.post(`${g}/quests`, {
    kind: 'main', title: 'Ski week', details: 'Powder and a cabin', trip: {
      destination: 'Frost Ridge', startDate: '2027-02-14', endDate: '2027-02-20', nights: 6,
      activities: ['Ski'], housing: 'Cabin', itinerary: [{ label: 'Day 1', plan: 'Arrive' }],
      costs: [{ label: 'Cabin', amount: 450, currency: 'usd', basis: 'per_person' }],
    },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const q = (await org.get(`${g}/quests/${r.body.id}`)).body.quest;
  assert.equal(q.isMain, true);
  assert.equal(q.kind, 'side');
  assert.equal(q.location, 'Frost Ridge');
  assert.equal(q.state, 'proposed', 'dates are only a candidate');
  assert.deepEqual(q.dateOptions.map((o) => [o.start, o.end]), [['2027-02-14', '2027-02-20']]);
  assert.equal(q.pitchDetails.costs[0].currency, 'USD');
  assert.deepEqual(q.pitchDetails.activities, ['Ski']);

  // Edit the trip details.
  const upd = await a.patch(`${g}/quests/${r.body.id}`, { title: 'Ski week!', details: 'x', trip: { destination: 'Frost Ridge North' } });
  assert.equal(upd.status, 200);
  assert.equal((await org.get(`${g}/quests/${r.body.id}`)).body.quest.location, 'Frost Ridge North');
  // Several Main Quests are allowed.
  assert.equal((await org.post(`${g}/quests`, { kind: 'main', title: 'Beach', trip: { destination: 'Gull Bay' } })).status, 201);
  assert.equal((await org.get(g)).body.quests.filter((x) => x.isMain).length, 2);
});
