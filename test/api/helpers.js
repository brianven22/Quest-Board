import request from 'supertest';
import { randomBytes } from 'node:crypto';
import { openDb } from '../../server/db.js';
import { createApp } from '../../server/app.js';
import { ensureSampleGroup } from '../../server/seed.js';

export function setup({ seed = false } = {}) {
  const db = openDb(':memory:');
  if (seed) ensureSampleGroup(db);
  const app = createApp(db);
  return { db, app };
}

/** A fake browser: one secret token, and helpers that send it. */
export function browser(app) {
  const token = randomBytes(32).toString('base64url');
  const withToken = (r) => r.set('X-Member-Token', token);
  return {
    token,
    get: (url) => withToken(request(app).get(`/api${url}`)),
    post: (url, body) => withToken(request(app).post(`/api${url}`)).send(body),
    put: (url, body) => withToken(request(app).put(`/api${url}`)).send(body),
    patch: (url, body) => withToken(request(app).patch(`/api${url}`)).send(body),
    del: (url) => withToken(request(app).delete(`/api${url}`)),
  };
}

/** Creates a group with an organizer and N additional members. */
export async function groupWith(app, n = 1) {
  const org = browser(app);
  const created = await org.post('/groups', { name: 'Test Crew', tripYear: 2027, displayName: 'Olive' });
  if (created.status !== 201) throw new Error(JSON.stringify(created.body));
  const { groupId, inviteCode } = created.body;
  const others = [];
  for (let i = 0; i < n; i++) {
    const b = browser(app);
    const j = await b.post(`/invites/${inviteCode}/join`, { displayName: `Member ${i + 1}` });
    if (j.status !== 201) throw new Error(JSON.stringify(j.body));
    b.memberId = j.body.memberId;
    others.push(b);
  }
  return { org, others, groupId, inviteCode, g: `/groups/${groupId}` };
}

export const tripDetails = (over = {}) => ({ destination: 'Somewhere', ...over });
