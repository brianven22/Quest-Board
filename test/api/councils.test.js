import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, groupWith } from './helpers.js';
import { openDb } from '../../server/db.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const council = (who, g, over = {}) => who.post(`${g}/councils`, {
  question: 'Friday night?', options: [{ title: 'Thai at Sukho', where: 'Mission St', date: '2027-01-08', time: '19:00', cost: 30 }], ...over,
});

test('call a Council: question + short options, created atomically, with per-option errors', async () => {
  const { app } = setup();
  const { org, g } = await groupWith(app, 1);
  const bad = await council(org, g, { question: ' ', options: [{ title: 'ok' }, { title: '', cost: -1 }] });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.fields.question);
  assert.equal((await council(org, g, { options: [{ title: 'ok' }, { title: '' }] })).body.fields['options.1.title'], 'Option is required.');
  assert.ok((await council(org, g, { options: [{ title: 'x', link: 'nope' }] })).body.fields['options.0.link']);
  assert.equal((await council(org, g, { options: [] })).status, 400);
  assert.equal((await org.get(g)).body.rounds.length, 0, 'nothing half-created');

  const ok = await council(org, g);
  assert.equal(ok.status, 201);
  const round = (await org.get(g)).body.rounds[0];
  assert.equal(round.title, 'Friday night?');
  assert.equal(round.options.length, 1);
  assert.equal(round.options[0].details.place, 'Mission St');
  assert.deepEqual(round.options[0].details.costs, [{ label: 'Per person', amount: 30, currency: 'USD', basis: 'per_person' }]);
});

test("one option means 'I'm in'; counts are aggregate only; anyone adds an alternative", async () => {
  const { app } = setup();
  const { org, others: [a, b], g } = await groupWith(app, 2);
  const id = (await council(org, g)).body.id;
  const rp = `${g}/rounds/${id}`;
  const [opt] = (await a.get(g)).body.rounds[0].options;

  assert.equal((await a.put(`${rp}/ballot`, { rankings: [opt.id] })).status, 200);
  assert.equal((await b.put(`${rp}/ballot`, { rankings: [opt.id] })).status, 200);
  const view = (await org.get(g)).body.rounds[0];
  assert.equal(view.ballotCount, 2);
  assert.equal(view.options[0].firstChoice, 2);
  const json = JSON.stringify(view);
  for (const m of [a.memberId, b.memberId]) assert.ok(!json.includes(m), 'no voter ids');

  const alt = await b.post(`${g}/councils/${id}/options`, { title: 'Trivia night', where: 'Owl & Anchor' });
  assert.equal(alt.status, 201);
  assert.equal((await org.get(g)).body.rounds[0].options.length, 2);
  assert.equal((await b.post(`${g}/councils/${id}/options`, { title: '' })).body.fields['options.0.title'], 'Option is required.');

  await org.put(`${rp}/status`, { status: 'closed' });
  assert.equal((await a.post(`${g}/councils/${id}/options`, { title: 'Late idea' })).status, 409);
});

test('lock in: organizer picks the winner, which becomes a Side Quest (not a Main Quest)', async () => {
  const { app } = setup();
  const { org, others: [a], g } = await groupWith(app, 1);
  const id = (await council(org, g)).body.id;
  const rp = `${g}/rounds/${id}`;
  const [opt] = (await a.get(g)).body.rounds[0].options;
  assert.equal((await a.put(`${rp}/winner`, { pitchId: opt.id })).status, 403);
  assert.equal((await org.put(`${rp}/winner`, { pitchId: opt.id })).status, 200);
  const made = await org.post(`${rp}/make-quest`);
  assert.equal(made.status, 201);
  const q = (await a.get(`${g}/quests/${made.body.questId}`)).body.quest;
  assert.equal(q.kind, 'side');
  assert.equal(q.isMain, false);
  assert.equal(q.title, 'Thai at Sukho');
  assert.equal(q.location, 'Mission St');
  assert.equal(q.state, 'proposed');
  assert.deepEqual(q.dateOptions.map((o) => o.start), ['2027-01-08']);
});

test('migration: an old Main Quest pin becomes a Main Quest; running twice is harmless', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qb-mig-'));
  const path = join(dir, 'old.db');
  try {
    // Build a database the way the previous version did (no is_main column).
    const old = openDb(path);
    old.raw.exec('ALTER TABLE quests DROP COLUMN is_main');
    const t = new Date().toISOString();
    old.run("INSERT INTO groups (id, name, trip_year, invite_code, is_sample, created_at) VALUES ('g','G',2027,'CODE1234',0,?)", t);
    old.run("INSERT INTO members (id, group_id, display_name, token_hash, role, joined_at) VALUES ('m','g','M',NULL,'organizer',?)", t);
    old.run("INSERT INTO quests (id, group_id, kind, title, author_id, created_at, updated_at) VALUES ('q1','g','side','Pinned','m',?,?)", t, t);
    old.run("INSERT INTO quests (id, group_id, kind, title, author_id, created_at, updated_at) VALUES ('q2','g','side','Other','m',?,?)", t, t);
    old.run("UPDATE groups SET main_quest_id = 'q1'");
    old.close();

    for (let i = 0; i < 2; i++) {
      const db = openDb(path);
      const rows = db.all('SELECT id, is_main FROM quests ORDER BY id');
      assert.deepEqual(rows.map((r) => [r.id, r.is_main]), [['q1', 1], ['q2', 0]]);
      assert.equal(db.get('SELECT COUNT(*) AS n FROM quests').n, 2, 'nothing lost');
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
