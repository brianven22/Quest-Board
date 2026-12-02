/**
 * End-to-end flows with two real browser contexts (two members).
 * Requires `npm run build` first (the npm script does it).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = 3200 + Math.floor(Math.random() * 500);
const BASE = `http://localhost:${PORT}`;
let server;
let browser;
let dir;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'qb-e2e-'));
  server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
    env: { ...process.env, PORT: String(PORT), DB_PATH: join(dir, 'e2e.db') },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    server.on('exit', (c) => reject(new Error(`server exited ${c}`)));
  });
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  server?.kill();
  rmSync(dir, { recursive: true, force: true });
});

const card = (page, title) => page.locator('article').filter({ has: page.getByRole('heading', { name: title, exact: true }) });

async function newMember() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.errors = errors;
  return page;
}

test('sample group: name starts blank, blank is rejected, chosen name is used', async () => {
  const page = await newMember();
  await page.goto(BASE);
  await page.getByRole('link', { name: 'Explore the sample' }).click();
  const name = page.getByLabel('Your name');
  assert.equal(await name.inputValue(), '', 'name field starts blank');
  await page.getByRole('button', { name: 'Join group' }).click();
  await page.getByText('Enter your name so the group knows who you are.').waitFor();
  await name.fill('   ');
  await page.getByRole('button', { name: 'Join group' }).click();
  await page.getByText('Enter your name so the group knows who you are.').waitFor();
  await name.fill('Juniper');
  await page.getByRole('button', { name: 'Join group' }).click();
  await page.getByRole('heading', { name: 'Hi, Juniper' }).waitFor();
  await page.getByRole('link', { name: /members and invite/ }).click();
  await page.getByRole('heading', { name: 'Members (5)' }).waitFor();
  const members = await page.locator('.members').innerText();
  assert.match(members, /Juniper/);
  assert.doesNotMatch(members, /Guest/i);
  // Home lists the joined group.
  await page.goto(BASE);
  await page.getByRole('link', { name: /Bramblewood Wanderers/ }).waitFor();
  assert.deepEqual(page.errors, []);
});

test('full planning flow across two members', async () => {
  const a = await newMember();
  const b = await newMember();

  // --- A creates a group (validation first) ---
  await a.goto(BASE);
  await a.getByLabel('Group name').fill('');
  await a.getByRole('button', { name: 'Create group' }).click();
  await a.getByText('Group name is required.').first().waitFor();
  await a.getByLabel('Group name').fill('Trail Mix');
  await a.getByLabel('Your name').fill('Avery');
  await a.getByRole('button', { name: 'Create group' }).click();
  await a.getByRole('heading', { name: 'Hi, Avery' }).waitFor();
  await a.getByText('You’re all caught up').waitFor();
  const boardUrl = a.url();

  // --- B joins with the invite code (shown on the Members page) ---
  await a.getByRole('link', { name: 'Invite friends' }).click();
  const code = (await a.locator('.code-line code').innerText()).trim();
  await b.goto(BASE);
  await b.getByLabel('Invite code or link').fill(`${BASE}/join/${code}`);
  await b.getByRole('button', { name: 'Continue' }).click();
  await b.getByRole('heading', { name: 'Trail Mix' }).waitFor();
  await b.getByRole('button', { name: 'Join group' }).click();
  await b.getByText('Enter your name so the group knows who you are.').waitFor();
  await b.getByLabel('Your name').fill('Bea');
  await b.getByRole('button', { name: 'Join group' }).click();
  await b.getByRole('heading', { name: 'Hi, Bea' }).waitFor();

  // --- A starts a Trip vote from the Votes tab ---
  await a.goto(boardUrl);
  await a.getByRole('link', { name: 'Votes', exact: true }).click();
  await a.getByRole('heading', { name: 'Votes', level: 1 }).waitFor();
  await a.getByRole('link', { name: 'Start a vote' }).click();
  await a.getByRole('button', { name: 'Start vote' }).click();
  await a.getByText('Choose a pitch type.').first().waitFor();
  await a.getByLabel('Title').fill('Summer trip');
  await a.getByLabel(/^Trip/).check();
  await a.getByLabel(/^One pitch each/).check();
  await a.getByRole('button', { name: 'Start vote' }).click();
  await a.getByRole('heading', { name: 'Summer trip' }).waitFor();
  const roundUrl = a.url();

  // --- B drafts a pitch: invisible to A until published ---
  await b.goto(roundUrl);
  await b.getByRole('link', { name: 'Write a pitch' }).click();
  await b.getByRole('button', { name: 'Save draft' }).click();
  await b.getByText('Destination is required.').first().waitFor();
  await b.getByLabel('Title').fill('Beach week');
  await b.getByLabel('Destination').fill('Gull Bay');
  await b.getByLabel('The pitch').fill('Sun, sand, and a big rental house.');
  await b.getByLabel('Start date').fill('2027-07-01');
  await b.getByLabel('End date').fill('2027-07-06');
  await b.getByRole('button', { name: 'Save draft' }).click();
  await b.getByText('Draft · only you can see this').waitFor();
  const pitchUrl = b.url();

  await a.goto(roundUrl);
  await a.getByRole('heading', { name: 'Pitches', exact: true }).waitFor();
  assert.equal(await a.getByText('Beach week').count(), 0, 'draft hidden from others');
  await a.goto(pitchUrl);
  await a.getByText('That pitch could not be found.').waitFor();

  await b.getByRole('link', { name: 'Edit pitch' }).click();
  await b.getByRole('button', { name: 'Publish pitch' }).click();
  await b.getByRole('heading', { name: 'Beach week' }).waitFor();
  assert.equal(await b.getByText('Draft · only you can see this').count(), 0);

  // --- A pitches too ---
  await a.goto(roundUrl);
  await a.getByRole('link', { name: 'Write a pitch' }).click();
  await a.getByLabel('Title').fill('Ski week');
  await a.getByLabel('Destination').fill('Frost Ridge');
  await a.getByLabel('The pitch').fill('Powder days and a cabin.');
  await a.getByRole('button', { name: 'Publish pitch' }).click();
  await a.getByRole('heading', { name: 'Ski week' }).waitFor();

  // --- For you tells B to rank; the item links straight to the vote ---
  await b.goto(boardUrl);
  await b.getByRole('link', { name: /Rank the pitches: Summer trip/ }).click();
  await b.getByRole('heading', { name: 'Summer trip' }).waitFor();
  assert.equal(b.url(), roundUrl);

  // --- Both rank privately (keyboard-operable buttons) ---
  await b.getByRole('button', { name: /Add to ranking.*Beach week/ }).click();
  await b.getByRole('button', { name: /Add to ranking.*Ski week/ }).click();
  await b.getByRole('button', { name: 'Submit my ranking' }).click();
  await b.getByText('Your ranking is saved. Only you can see it.').waitFor();
  await b.goto(boardUrl);
  await b.getByRole('heading', { name: 'Hi, Bea' }).waitFor();
  assert.equal(await b.getByRole('link', { name: /Rank the pitches/ }).count(), 0, 'ranking clears the to-do');
  assert.equal(await b.getByRole('link', { name: /Choose a winner/ }).count(), 0, 'organizer items hidden from members');

  await a.goto(roundUrl);
  await a.getByRole('button', { name: /Add to ranking.*Beach week/ }).click();
  await a.getByRole('button', { name: /Add to ranking.*Ski week/ }).click();
  await a.getByRole('button', { name: 'Move Ski week up' }).click();
  assert.deepEqual(await a.locator('.rank-title').allInnerTexts(), ['Ski week', 'Beach week']);
  await a.getByRole('button', { name: 'Submit my ranking' }).click();
  await a.getByText('Your ranking is saved. Only you can see it.').waitFor();
  await a.getByText('2 ballots counted with instant runoff.').waitFor();
  const results = await a.locator('.results').innerText();
  assert.doesNotMatch(results, /\bBea\b|Avery/, 'results never name voters');
  assert.match(await a.locator('.organizer-panel').innerText(), /No winner chosen yet/, 'no automatic winner');

  // --- Organizer's For you asks for a winner (never picks one) ---
  await a.goto(boardUrl);
  await a.getByRole('link', { name: /Choose a winner: Summer trip/ }).click();
  await a.getByRole('heading', { name: 'Summer trip' }).waitFor();

  // --- Manual winner, then Make it a plan ---
  await a.getByRole('button', { name: /Choose as winner.*Beach week/ }).click();
  await a.getByText('Winner chosen:').waitFor();
  await a.getByRole('button', { name: 'Make it a plan' }).click();
  await a.getByText('now a plan').first().waitFor();

  // --- Date poll: private picks, counts only, manual confirm ---
  await a.goto(`${boardUrl}/plans`);
  const qa = card(a, 'Beach week');
  await qa.getByText('Proposed', { exact: true }).waitFor();
  await qa.getByRole('button', { name: '+ Suggest a date' }).click();
  await qa.getByLabel('Start date').fill('2027-07-08');
  await qa.getByRole('button', { name: 'Add date' }).click();
  await qa.getByText('2 candidate dates').waitFor();

  await b.goto(boardUrl);
  await b.getByRole('link', { name: /Pick your dates: Beach week/ }).click();
  await b.waitForURL(/\/plans#q-/);
  const qb = card(b, 'Beach week');
  await qb.getByRole('checkbox').first().check();
  await b.getByText('Availability saved privately.').waitFor();

  await a.reload();
  await qa.getByText('1 person can make it').waitFor();
  assert.doesNotMatch(await qa.locator('.date-poll').innerText(), /\bBea\b/, 'poll never shows who');
  assert.equal(await qa.getByRole('checkbox').first().isChecked(), false, 'A sees only own picks');
  await qa.getByRole('button', { name: /^Confirm/ }).last().click();
  await qa.getByText('Confirmed', { exact: true }).waitFor();

  // --- RSVPs and name lists ---
  await b.reload();
  await qb.getByRole('button', { name: 'Going', exact: true }).click();
  await b.getByText('Marked as Going.').waitFor();
  await a.reload();
  await qa.getByRole('button', { name: 'Maybe', exact: true }).click();
  await a.getByText('Marked as Maybe.').waitFor();
  const goingChip = qa.getByRole('button', { name: '1 Going' });
  await goingChip.click();
  assert.equal(await goingChip.getAttribute('aria-expanded'), 'true');
  await qa.locator('.rsvp-names:visible li').filter({ hasText: /^Bea$/ }).waitFor();

  // --- Calendar reuses the same card ---
  await a.getByRole('link', { name: 'Calendar', exact: true }).click();
  await a.getByRole('heading', { name: /Upcoming · Confirmed/ }).waitFor();
  const qc = card(a, 'Beach week');
  for (let i = 0; i < 24 && !(await a.getByRole('heading', { name: 'July 2027' }).count()); i++) {
    await a.getByRole('button', { name: 'Next month' }).click();
  }
  await qc.getByRole('button', { name: '1 Maybe' }).click();
  await qc.locator('.rsvp-names:visible li').filter({ hasText: /^Avery$/ }).waitFor();
  assert.equal(await a.locator('.cal-chip.cal-confirmed', { hasText: 'Beach week' }).count(), 1, 'chip on the confirmed date');

  // --- Reactions dropdown: keyboard open/Escape, like toggle, comments ---
  await b.goto(`${boardUrl}/plans`);
  const rbtn = qb.locator('.react-btn');
  await rbtn.focus();
  assert.equal(await rbtn.getAttribute('aria-expanded'), 'true', 'focus opens');
  await b.keyboard.press('ArrowDown');
  assert.match(await b.evaluate(() => document.activeElement.textContent), /Like/);
  await b.keyboard.press('Escape');
  assert.equal(await rbtn.getAttribute('aria-expanded'), 'false', 'Escape closes');
  assert.equal(await rbtn.evaluate((el) => el === document.activeElement), true, 'focus returns to button');
  await rbtn.click();
  await qb.getByRole('button', { name: 'Like', exact: true }).click();
  await qb.getByRole('button', { name: 'Liked', exact: true }).waitFor();
  assert.match(await rbtn.getAttribute('aria-label'), /1 like, 0 dislikes/);
  await qb.getByRole('button', { name: 'Dislike', exact: true }).click();
  await qb.getByRole('button', { name: 'Disliked', exact: true }).waitFor();
  assert.match(await rbtn.getAttribute('aria-label'), /0 likes, 1 dislike,/, 'one active reaction');
  await qb.getByRole('button', { name: 'Like', exact: true }).click();
  await qb.getByRole('button', { name: 'Liked', exact: true }).waitFor();
  await qb.getByRole('button', { name: /^Comments/ }).click();
  await qb.getByRole('button', { name: 'Post comment' }).click();
  await b.getByText('Write a comment before posting.').waitFor();
  await qb.getByLabel('Add a comment').fill('Count me in!');
  await qb.getByRole('button', { name: 'Post comment' }).click();
  await qb.locator('.comment').filter({ hasText: 'Count me in!' }).filter({ hasText: /\bBea\b/ }).waitFor();
  assert.match(await rbtn.getAttribute('aria-label'), /1 comment/);

  await a.goto(`${boardUrl}/plans`);
  await qa.locator('.react-btn').click();
  await qa.getByRole('button', { name: /^Who liked/ }).click();
  await qa.locator('.likers li').filter({ hasText: /^Bea$/ }).waitFor();

  // --- Expenses (Money tab) ---
  await a.getByRole('link', { name: 'Money', exact: true }).click();
  await a.getByRole('heading', { name: 'Money', level: 1 }).waitFor();
  await a.getByRole('button', { name: 'Add expense' }).click();
  const form = a.getByRole('form', { name: 'Add an expense' });
  await form.getByRole('button', { name: 'Add expense' }).click();
  await form.getByText('Title is required.').first().waitFor();
  await form.getByLabel('Title').fill('Beach house deposit');
  await form.getByLabel('Amount').fill('300');
  await form.getByLabel('Paid by').selectOption({ label: 'Bea' });
  await form.getByRole('button', { name: 'Add expense' }).click();
  await a.getByText('Expense added.').waitFor();
  await a.locator('.totals').filter({ hasText: '300.00' }).waitFor();
  assert.match(await a.locator('.expense').first().innerText(), /paid by Bea/);
  await a.getByRole('button', { name: /^Edit\s+Beach house deposit/ }).click();
  const edit = a.getByRole('form', { name: /Edit expense/ });
  await edit.getByLabel('Amount').fill('250');
  await edit.getByRole('button', { name: 'Save expense' }).click();
  await a.locator('.totals').filter({ hasText: '250.00' }).waitFor();
  a.once('dialog', (d) => d.accept());
  await a.getByRole('button', { name: /^Remove\s+Beach house deposit/ }).click();
  await a.getByText('No expenses yet').waitFor();

  // --- Phone width: bottom tab bar switches pages, no horizontal scroll ---
  await a.setViewportSize({ width: 390, height: 844 });
  await a.goto(boardUrl);
  const bottomTabs = a.locator('nav.tabs-bottom');
  assert.equal(await bottomTabs.isVisible(), true, 'bottom tabs shown on phones');
  assert.equal(await a.locator('nav.tabs-top').isVisible(), false, 'top tabs hidden on phones');
  for (const [tab, heading] of [['Votes', 'Votes'], ['Plans', 'Plans'], ['Calendar', 'Calendar'], ['Money', 'Money'], ['For you', 'Hi, Avery']]) {
    await bottomTabs.getByRole('link', { name: tab, exact: true }).click();
    await a.getByRole('heading', { name: heading, level: 1 }).waitFor();
    assert.equal(await bottomTabs.getByRole('link', { name: tab, exact: true }).getAttribute('aria-current'), 'page');
    const overflow = await a.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `${tab}: no horizontal scroll (overflow ${overflow}px)`);
  }

  assert.deepEqual(a.errors, []);
  assert.deepEqual(b.errors, []);
});

test('installable app: manifest, icons, service worker, and the API is never cached', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(BASE);

  const manifest = await (await page.request.get(`${BASE}/manifest.webmanifest`)).json();
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  for (const icon of manifest.icons) {
    const r = await page.request.get(`${BASE}${icon.src}`);
    assert.equal(r.status(), 200, icon.src);
    assert.equal(r.headers()['content-type'], 'image/png');
  }
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));
  assert.equal((await page.request.get(`${BASE}/sw.js`)).headers()['cache-control'], 'no-cache');
  assert.deepEqual(await (await page.request.get(`${BASE}/api/health`)).json(), { ok: true });

  // Service worker registers and takes control.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller), true, 'page is controlled');
  await page.evaluate(() => fetch('/api/sample'));

  // Offline: the app shell still opens, but API data is never served from cache.
  await ctx.setOffline(true);
  const apiOffline = await page.evaluate(() => fetch('/api/sample').then(() => 'served', () => 'failed'));
  assert.equal(apiOffline, 'failed', 'API must not come from the cache');
  await page.goto(`${BASE}/`);
  await page.getByRole('heading', { name: 'The Quest Board' }).waitFor();
  await page.getByText('Could not reach the server').first().waitFor(); // honest error instead of stale data
  await ctx.setOffline(false);
  await ctx.close();
});
