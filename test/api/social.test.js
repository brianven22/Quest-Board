import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, groupWith } from './helpers.js';

test('reactions toggle, one active per member, likers listed, dislikers never named', async () => {
  const { app } = setup();
  const { org, others: [a, b], g } = await groupWith(app, 2);
  const qid = (await org.post(`${g}/quests`, { kind: 'log', title: 'Idea' })).body.id;
  const react = (who, kind) => who.put(`${g}/reactions`, { targetType: 'quest', targetId: qid, kind });

  let r = await react(a, 'like');
  assert.deepEqual([r.body.reactions.likes, r.body.reactions.mine], [1, 'like']);
  r = await react(a, 'dislike');
  assert.deepEqual([r.body.reactions.likes, r.body.reactions.dislikes, r.body.reactions.mine], [0, 1, 'dislike'], 'switching replaces');
  r = await react(a, 'dislike');
  assert.deepEqual([r.body.reactions.dislikes, r.body.reactions.mine], [0, null], 'same again toggles off');

  await react(a, 'like');
  await react(b, 'dislike');
  r = await react(org, 'like');
  assert.deepEqual(r.body.reactions.likers.map((m) => m.name).sort(), ['Member 1', 'Olive']);
  assert.equal(r.body.reactions.dislikes, 1);
  assert.ok(!JSON.stringify(r.body).includes(b.memberId), 'disliker id not exposed');
  assert.equal((await org.put(`${g}/reactions`, { targetType: 'quest', targetId: 'nope', kind: 'like' })).status, 404);
});

test('comments: thread with author + timestamp; count in summary', async () => {
  const { app } = setup();
  const { org, others: [a], g } = await groupWith(app, 1);
  const qid = (await org.post(`${g}/quests`, { kind: 'side', title: 'Hike' })).body.id;
  assert.equal((await a.post(`${g}/comments`, { targetType: 'quest', targetId: qid, body: '   ' })).status, 400);
  assert.equal((await a.post(`${g}/comments`, { targetType: 'quest', targetId: qid, body: 'I am in!' })).status, 201);
  assert.equal((await org.post(`${g}/comments`, { targetType: 'quest', targetId: qid, body: 'Great' })).status, 201);
  const list = (await org.get(`${g}/comments?targetType=quest&targetId=${qid}`)).body.comments;
  assert.deepEqual(list.map((c) => [c.author.name, c.body]), [['Member 1', 'I am in!'], ['Olive', 'Great']]);
  assert.ok(!Number.isNaN(Date.parse(list[0].at)));
  const q = (await org.get(`${g}/quests/${qid}`)).body.quest;
  assert.equal(q.reactions.comments, 2);
  // Only author or organizer deletes.
  assert.equal((await a.del(`${g}/comments/${list[1].id}`)).status, 403);
  assert.equal((await org.del(`${g}/comments/${list[0].id}`)).status, 200);
});

test('expenses: add, edit, remove, per-currency subtotals, validation', async () => {
  const { app } = setup();
  const { org, others: [a], g } = await groupWith(app, 1);
  const bad = await a.post(`${g}/expenses`, { title: '', amount: '-3', currency: 'dollars', category: 'x', payerId: 'nope', date: '2027-13-01' });
  assert.equal(bad.status, 400);
  for (const f of ['title', 'amount', 'currency', 'category', 'date']) assert.ok(bad.body.fields[f], `field ${f}`);
  assert.equal((await a.post(`${g}/expenses`, { title: 'x', amount: 1, currency: 'USD', category: 'food', payerId: 'nope', date: '2027-01-01' })).body.fields.payerId,
    'Choose who paid from the member list.');

  const e1 = await a.post(`${g}/expenses`, { title: 'Cabin', amount: '300.50', currency: 'usd', category: 'lodging', payerId: a.memberId, date: '2027-01-02', notes: 'Deposit' });
  assert.equal(e1.status, 201);
  await org.post(`${g}/expenses`, { title: 'Snacks', amount: 19.5, currency: 'USD', category: 'food', payerId: a.memberId, date: '2027-01-03' });
  await org.post(`${g}/expenses`, { title: 'Train', amount: 40, currency: 'EUR', category: 'transport', payerId: a.memberId, date: '2027-01-04' });
  let board = (await org.get(g)).body;
  assert.deepEqual(board.expenseSubtotals.map((s) => [s.currency, s.cents]), [['EUR', 4000], ['USD', 32000]]);
  assert.equal(board.expenses.find((e) => e.id === e1.body.id).payer.name, 'Member 1');

  const upd = await org.patch(`${g}/expenses/${e1.body.id}`, { title: 'Cabin (final)', amount: 280, currency: 'USD', category: 'lodging', payerId: a.memberId, date: '2027-01-02' });
  assert.equal(upd.status, 200);
  assert.equal(upd.body.expense.amountCents, 28000);
  assert.equal((await org.del(`${g}/expenses/${e1.body.id}`)).status, 200);
  board = (await org.get(g)).body;
  assert.deepEqual(board.expenseSubtotals.map((s) => [s.currency, s.cents]), [['EUR', 4000], ['USD', 1950]]);
  assert.equal((await org.del(`${g}/expenses/${e1.body.id}`)).status, 404);
});
