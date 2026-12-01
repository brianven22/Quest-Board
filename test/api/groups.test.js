import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, browser, groupWith } from './helpers.js';
import { ensureSampleGroup } from '../../server/seed.js';

test('create a group: creator becomes organizer; name required', async () => {
  const { app } = setup();
  const b = browser(app);
  const bad = await b.post('/groups', { name: '', tripYear: 2027, displayName: '   ' });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.fields.name);
  assert.ok(bad.body.fields.displayName);

  const ok = await b.post('/groups', { name: 'Crew', tripYear: 2027, displayName: 'Olive' });
  assert.equal(ok.status, 201);
  const board = await b.get(`/groups/${ok.body.groupId}`);
  assert.equal(board.status, 200);
  assert.equal(board.body.me.role, 'organizer');
  assert.equal(board.body.me.name, 'Olive');
  assert.equal(board.body.group.inviteCode.length, 8);
});

test('join by invite code; non-members are refused; members list shows names', async () => {
  const { app } = setup();
  const { g, inviteCode } = await groupWith(app, 0);
  const stranger = browser(app);
  assert.equal((await stranger.get(g)).status, 403);

  const preview = await stranger.get(`/invites/${inviteCode.toLowerCase()}`);
  assert.equal(preview.status, 200);
  assert.equal(preview.body.group.name, 'Test Crew');
  assert.equal(preview.body.me, null);

  const j = await stranger.post(`/invites/${inviteCode}/join`, { displayName: 'Pip' });
  assert.equal(j.status, 201);
  const board = await stranger.get(g);
  assert.equal(board.status, 200);
  assert.equal(board.body.me.role, 'member');
  assert.deepEqual(board.body.members.map((m) => m.name).sort(), ['Olive', 'Pip']);
  assert.ok(!JSON.stringify(board.body).includes('token'), 'no token data in payload');

  // Joining again keeps one membership.
  const again = await stranger.post(`/invites/${inviteCode}/join`, { displayName: 'Pip Two' });
  assert.equal(again.status, 200);
  assert.equal((await stranger.get(g)).body.members.length, 2);

  const mine = await stranger.get('/groups/mine');
  assert.equal(mine.body.groups.length, 1);
  assert.equal(mine.body.groups[0].myName, 'Pip Two');
});

test('missing token is rejected with an actionable message', async () => {
  const { app } = setup();
  const { default: request } = await import('supertest');
  const r = await request(app).post('/api/groups').send({ name: 'x', tripYear: 2027, displayName: 'y' });
  assert.equal(r.status, 401);
  assert.match(r.body.error, /Reload/);
});

test('sample group: requires a non-blank name, never "Guest", joiner is organizer', async () => {
  const { app } = setup({ seed: true });
  const b = browser(app);
  const s = await b.get('/sample');
  const code = s.body.group.inviteCode;
  for (const displayName of [undefined, '', '    ']) {
    const r = await b.post(`/invites/${code}/join`, { displayName });
    assert.equal(r.status, 400, `rejects ${JSON.stringify(displayName)}`);
    assert.ok(r.body.fields.displayName);
  }
  const ok = await b.post(`/invites/${code}/join`, { displayName: '  Juniper  ' });
  assert.equal(ok.status, 201);
  const board = await b.get(`/groups/${ok.body.groupId}`);
  assert.equal(board.body.me.name, 'Juniper');
  assert.equal(board.body.me.role, 'organizer');
  assert.ok(!board.body.members.some((m) => /guest/i.test(m.name)));
});

test('seeding is idempotent and never overwrites visitor content', async () => {
  const { app, db } = setup({ seed: true });
  const b = browser(app);
  const code = (await b.get('/sample')).body.group.inviteCode;
  const { groupId } = (await b.post(`/invites/${code}/join`, { displayName: 'Visitor' })).body;
  await b.post(`/groups/${groupId}/quests`, { kind: 'log', title: 'Visitor idea' });
  const before = (await b.get(`/groups/${groupId}`)).body;

  assert.equal(ensureSampleGroup(db), false);
  assert.equal(ensureSampleGroup(db), false);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM groups WHERE is_sample = 1').n, 1);
  const after = (await b.get(`/groups/${groupId}`)).body;
  assert.deepEqual(after.quests.map((q) => q.title), before.quests.map((q) => q.title));
  assert.ok(after.quests.some((q) => q.title === 'Visitor idea'));
});

test('idempotency key prevents duplicate creates', async () => {
  const { app } = setup();
  const { org, g } = await groupWith(app, 0);
  const send = () => org.post(`${g}/quests`, { kind: 'log', title: 'Once' }).set('Idempotency-Key', 'abc-123');
  const [a, b] = [await send(), await send()];
  assert.equal(a.status, 201);
  assert.equal(b.body.id, a.body.id);
  assert.equal((await org.get(g)).body.quests.length, 1);
});

test('organizers can promote; members cannot', async () => {
  const { app } = setup();
  const { org, others: [m1, m2], g } = await groupWith(app, 2);
  assert.equal((await m1.post(`${g}/members/${m2.memberId}/promote`)).status, 403);
  assert.equal((await org.post(`${g}/members/${m1.memberId}/promote`)).status, 200);
  assert.equal((await m1.get(g)).body.me.role, 'organizer');
});
