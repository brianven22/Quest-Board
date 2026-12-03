import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeForYou } from '../../client/src/forYou.js';

const TODAY = '2027-03-10';

const opt = (id, title = id) => ({ id, title, details: {}, firstChoice: 0, author: { id: 'x', name: 'X' } });
const council = (over = {}) => ({
  id: 'r1', title: 'Friday night?', status: 'open', options: [opt('o1')], pitchCount: 1, iVoted: false,
  myDraftCount: 0, ballotCount: 0, winner: null, questId: null, ...over,
});
const quest = (over = {}) => ({
  id: 'q1', kind: 'side', isMain: false, title: 'Hike', state: 'unscheduled', dateOptions: [], confirmed: null,
  myRsvp: null, location: '', rsvp: { going: [], maybe: [], cant: [] }, ...over,
});
const board = ({ role = 'member', rounds = [], quests = [] } = {}) => ({
  group: { id: 'g1' }, me: { id: 'm1', name: 'Bea', role }, rounds, quests, activity: [],
});
const kinds = (b) => computeForYou(b, TODAY).needs.map((n) => n.kind);

test("council: one option asks for I'm in; several ask to rank; links to the Council card", () => {
  const [one] = computeForYou(board({ rounds: [council()] }), TODAY).needs;
  assert.equal(one.kind, 'council');
  assert.match(one.detail, /I’m in/);
  assert.equal(one.href, '/g/g1/side-quests#c-r1');
  const [many] = computeForYou(board({ rounds: [council({ options: [opt('a'), opt('b')] })] }), TODAY).needs;
  assert.match(many.detail, /2 options to rank/);
  assert.deepEqual(kinds(board({ rounds: [council({ iVoted: true })] })), []);
  assert.deepEqual(kinds(board({ rounds: [council({ status: 'closed' })] })), []);
  assert.deepEqual(kinds(board({ rounds: [council({ winner: { id: 'o1', title: 'x' } })] })), []);
});

test('pick dates and RSVP link to the right tab for Main and Side Quests', () => {
  const opts = [{ id: 'o1', start: '2027-04-01', end: '2027-04-01', count: 2, mine: false }];
  const side = computeForYou(board({ quests: [quest({ state: 'proposed', dateOptions: opts })] }), TODAY).needs[0];
  assert.equal(side.kind, 'pick-dates');
  assert.equal(side.href, '/g/g1/side-quests#q-q1');
  const main = computeForYou(board({ quests: [quest({ isMain: true, state: 'proposed', dateOptions: opts })] }), TODAY).needs[0];
  assert.equal(main.href, '/g/g1/main#q-q1');
  assert.match(main.detail, /Main Quest/);
  opts[0].mine = true;
  assert.deepEqual(kinds(board({ quests: [quest({ state: 'proposed', dateOptions: opts })] })), []);

  const c = { optionId: 'o1', start: '2027-04-01', end: '2027-04-01' };
  assert.deepEqual(kinds(board({ quests: [quest({ state: 'confirmed', confirmed: c })] })), ['rsvp']);
  assert.deepEqual(kinds(board({ quests: [quest({ state: 'confirmed', confirmed: c, myRsvp: 'going' })] })), []);
  const past = { optionId: 'o1', start: '2027-01-01', end: '2027-01-02' };
  assert.deepEqual(kinds(board({ quests: [quest({ state: 'confirmed', confirmed: past })] })), []);
});

test('organizer-only items are hidden from regular members', () => {
  const rounds = [
    council({ id: 'a', iVoted: true, ballotCount: 3 }),
    council({ id: 'b', iVoted: true, winner: { id: 'o1', title: 'Thai' } }),
  ];
  const opts = [{ id: 'o1', start: '2027-04-01', end: '2027-04-01', count: 2, mine: true }];
  const quests = [quest({ state: 'proposed', dateOptions: opts })];
  assert.deepEqual(kinds(board({ rounds, quests })), []);
  assert.deepEqual(kinds(board({ role: 'organizer', rounds, quests })).sort(), ['confirm-date', 'lock-in', 'make-quest']);
});

test('confirm-date shows totals only, never names', () => {
  const opts = [{ id: 'o1', start: '2027-04-01', end: '2027-04-01', count: 2, mine: true }, { id: 'o2', start: '2027-04-02', end: '2027-04-02', count: 1, mine: false }];
  const b = board({ role: 'organizer', quests: [quest({ state: 'proposed', dateOptions: opts })] });
  const n = computeForYou(b, TODAY).needs.find((x) => x.kind === 'confirm-date');
  assert.equal(n.detail, '3 date picks so far.');
  assert.doesNotMatch(JSON.stringify(n), /Bea|m1/);
});

test('sorting, coming up and Main Quests', () => {
  const c = (start) => ({ optionId: 'x', start, end: start });
  const b = board({
    role: 'organizer',
    rounds: [council({ id: 'a', iVoted: true, ballotCount: 1 }), council({ id: 'z' })],
    quests: [
      quest({ id: 'late', state: 'confirmed', confirmed: c('2027-06-01'), myRsvp: 'going' }),
      quest({ id: 'soon', state: 'confirmed', confirmed: c('2027-03-20'), myRsvp: 'going', isMain: true }),
      quest({ id: 'gone', state: 'confirmed', confirmed: c('2027-02-01'), myRsvp: 'going' }),
      quest({ id: 'main2', isMain: true }),
    ],
  });
  const out = computeForYou(b, TODAY);
  assert.equal(out.needs[0].kind, 'council', 'my own actions first');
  assert.equal(out.needs.at(-1).kind, 'lock-in', 'locking in an open Council is low priority');
  assert.deepEqual(out.comingUp.map((q) => q.id), ['soon', 'late']);
  assert.deepEqual(out.mainQuests.map((q) => q.id), ['soon', 'main2']);
});
