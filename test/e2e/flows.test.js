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
  const boardUrl = a.url();

  // --- B joins with the invite code (shown on the Members page) ---
  await a.getByRole('link', { name: /members and invite/ }).click();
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

  // --- Main Quest: its own full trip form ---
  await a.goto(boardUrl);
  await a.getByRole('link', { name: /\+ Main Quest/ }).click();
  await a.getByRole('heading', { name: 'New Main Quest' }).waitFor();
  await a.getByRole('button', { name: 'Add Main Quest' }).click();
  await a.getByText('Give the Main Quest a name.').first().waitFor();
  await a.getByRole('textbox', { name: 'Name', exact: true }).fill('Ski week');
  await a.getByLabel('Destination').fill('Frost Ridge');
  await a.getByLabel('The plan').fill('Powder days and a big cabin.');
  await a.getByLabel('Start date').fill('2027-02-14');
  await a.getByLabel('End date').fill('2027-02-20');
  await a.getByRole('button', { name: '+ Add an activity' }).click();
  await a.getByLabel('Activity 1').fill('Hot springs');
  await a.getByRole('button', { name: 'Add Main Quest' }).click();
  await a.getByRole('heading', { name: 'Main Quests', level: 1 }).waitFor();
  const mq = card(a, 'Ski week');
  await mq.getByText('Main Quest', { exact: true }).waitFor();
  await mq.getByText('Hot springs').waitFor();
  await mq.getByText('Proposed', { exact: true }).waitFor();

  // --- Call a Council with one option ---
  await a.goto(boardUrl);
  await a.getByRole('link', { name: /Call a Council/ }).first().click();
  await a.getByRole('heading', { name: 'Call a Council' }).waitFor();
  await a.getByRole('button', { name: 'Call the Council' }).click();
  await a.getByText(/Ask the group a question/).first().waitFor();
  await a.getByLabel('Question').fill('Friday night?');
  await a.getByRole('textbox', { name: 'Option', exact: true }).fill('Thai at Sukho');
  await a.getByLabel('Where', { exact: true }).fill('Mission St');
  await a.getByLabel('Date', { exact: true }).fill('2027-01-08');
  await a.getByRole('button', { name: 'Call the Council' }).click();
  await a.getByRole('heading', { name: /Councils in session/ }).waitFor();
  const councilA = a.locator('article.council-card').filter({ hasText: 'Friday night?' });
  await councilA.getByText('Thai at Sukho', { exact: true }).waitFor();

  // --- B: For you asks for a vote; one option means "I'm in" ---
  await b.goto(boardUrl);
  await b.getByRole('link', { name: /Council: Friday night\?/ }).click();
  await b.waitForURL(/\/side-quests#c-/);
  const councilB = b.locator('article.council-card').filter({ hasText: 'Friday night?' });
  await councilB.getByRole('button', { name: 'I’m in' }).click();
  await b.getByText('You’re in. Only the total is shown.').waitFor();
  await councilB.getByRole('button', { name: '✓ I’m in' }).waitFor();
  await a.reload();
  await councilA.locator('.co-count').filter({ hasText: /^1 in$/ }).waitFor();
  assert.doesNotMatch(await councilA.innerText(), /\bBea\b/, 'never shows who is in');

  // --- B adds an alternative: the Council becomes a ranked choice ---
  await councilB.getByRole('button', { name: '+ Add an alternative' }).click();
  await councilB.getByLabel('Your alternative').fill('Trivia night');
  await councilB.getByRole('button', { name: 'Add alternative' }).click();
  await b.getByText('Alternative added. Everyone can rank the options now.').waitFor();
  await councilB.getByText('Tap in order of preference.').waitFor();
  // Her earlier "I'm in" carries over as her first choice.
  assert.deepEqual(await councilB.locator('.rank-title').allInnerTexts(), ['Thai at Sukho']);
  await councilB.getByRole('button', { name: /Add to ranking.*Trivia night/ }).click();
  await councilB.getByRole('button', { name: 'Move Trivia night up' }).click();
  assert.deepEqual(await councilB.locator('.rank-title').allInnerTexts(), ['Trivia night', 'Thai at Sukho']);
  await councilB.getByRole('button', { name: 'Update my ranking' }).click();
  await b.getByText('Your ranking is saved. Only you can see it.').waitFor();

  // --- A (organizer) locks it in from For you; it becomes a Side Quest ---
  await a.goto(boardUrl);
  await a.getByRole('link', { name: /Lock in: Friday night\?/ }).click();
  await a.waitForURL(/\/side-quests#c-/);
  a.once('dialog', (d) => d.accept());
  await councilA.getByRole('button', { name: /Lock it in.*Thai at Sukho/ }).click();
  await a.getByText(/"Thai at Sukho" is locked in/).waitFor();
  const qa = card(a, 'Thai at Sukho');
  await a.locator('.stage-proposed').getByRole('heading', { name: 'Thai at Sukho', exact: true }).waitFor();
  assert.equal(await a.getByRole('heading', { name: /Councils in session \(0\)/ }).count(), 1);

  // --- Date poll: private picks, counts only, manual confirm ---
  await b.goto(`${boardUrl}/side-quests`);
  const qb = card(b, 'Thai at Sukho');
  await qb.getByRole('checkbox').first().check();
  await b.getByText('Availability saved privately.').waitFor();
  await a.reload();
  await qa.getByText('1 person can make it').waitFor();
  assert.doesNotMatch(await qa.locator('.date-poll').innerText(), /\bBea\b/, 'poll never shows who');
  await qa.getByRole('button', { name: /^Confirm/ }).first().click();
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
  await a.getByRole('link', { name: 'Calendar', exact: true }).first().click();
  await a.getByRole('heading', { name: /Upcoming · Confirmed/ }).waitFor();
  const qc = card(a, 'Thai at Sukho');
  await qc.getByRole('button', { name: '1 Maybe' }).click();
  await qc.locator('.rsvp-names:visible li').filter({ hasText: /^Avery$/ }).waitFor();

  // --- Reactions dropdown: keyboard open/Escape, like toggle, comments ---
  await b.goto(`${boardUrl}/side-quests`);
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
  await qb.getByRole('button', { name: 'Dislike', exact: true }).click();
  await qb.getByRole('button', { name: 'Disliked', exact: true }).waitFor();
  assert.match(await rbtn.getAttribute('aria-label'), /0 likes, 1 dislike,/, 'one active reaction');
  await qb.getByRole('button', { name: 'Like', exact: true }).click();
  await qb.getByRole('button', { name: 'Liked', exact: true }).waitFor();
  await qb.getByRole('button', { name: /^Comments/ }).click();
  await qb.getByLabel('Add a comment').fill('Count me in!');
  await qb.getByRole('button', { name: 'Post comment' }).click();
  await qb.locator('.comment').filter({ hasText: 'Count me in!' }).filter({ hasText: /\bBea\b/ }).waitFor();

  // --- Quest Log idea, then "Make it a Side Quest" (prefilled) ---
  await a.goto(boardUrl);
  await a.getByRole('link', { name: 'Quest Log', exact: true }).first().click();
  await a.getByRole('link', { name: '+ Add an idea' }).click();
  await a.getByLabel('Title').fill('Pasta class');
  await a.getByRole('button', { name: 'Add quest' }).click();
  await a.waitForURL(/\/quest-log$/);
  await a.getByRole('heading', { name: 'Quest Log', level: 1, exact: true }).waitFor();
  await a.getByRole('link', { name: /Make it a Side Quest.*Pasta class/ }).click();
  assert.equal(await a.getByLabel('Title').inputValue(), 'Pasta class');
  await a.getByRole('button', { name: 'Add quest' }).click();
  await a.locator('.stage-unscheduled').getByRole('heading', { name: 'Pasta class', exact: true }).waitFor();

  // --- Expenses (Money tab) ---
  await a.getByRole('link', { name: 'Money', exact: true }).first().click();
  await a.getByRole('heading', { name: 'Money', level: 1 }).waitFor();
  await a.getByRole('button', { name: 'Add expense' }).click();
  const form = a.getByRole('form', { name: 'Add an expense' });
  await form.getByRole('button', { name: 'Add expense' }).click();
  await form.getByText('Title is required.').first().waitFor();
  await form.getByLabel('Title').fill('Cabin deposit');
  await form.getByLabel('Amount').fill('300');
  await form.getByLabel('Paid by').selectOption({ label: 'Bea' });
  await form.getByRole('button', { name: 'Add expense' }).click();
  await a.locator('.totals').filter({ hasText: '300.00' }).waitFor();
  await a.getByRole('button', { name: /^Edit\s+Cabin deposit/ }).click();
  const edit = a.getByRole('form', { name: /Edit expense/ });
  await edit.getByLabel('Amount').fill('250');
  await edit.getByRole('button', { name: 'Save expense' }).click();
  await a.locator('.totals').filter({ hasText: '250.00' }).waitFor();
  a.once('dialog', (d) => d.accept());
  await a.getByRole('button', { name: /^Remove\s+Cabin deposit/ }).click();
  await a.getByText('No expenses yet').waitFor();

  // --- Phone width: six bottom tabs switch pages, no horizontal scroll ---
  await a.setViewportSize({ width: 390, height: 844 });
  await a.goto(boardUrl);
  const bottomTabs = a.locator('nav.tabs-bottom');
  assert.equal(await bottomTabs.isVisible(), true, 'bottom tabs shown on phones');
  assert.equal(await a.locator('nav.tabs-top').isVisible(), false, 'top tabs hidden on phones');
  for (const [tab, heading] of [['Main Quests', 'Main Quests'], ['Side Quests', 'Side Quests'], ['Quest Log', 'Quest Log'], ['Calendar', 'Calendar'], ['Money', 'Money'], ['For you', 'Hi, Avery']]) {
    await bottomTabs.getByRole('link', { name: tab, exact: true }).click();
    await a.getByRole('heading', { name: heading, level: 1, exact: true }).waitFor();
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
