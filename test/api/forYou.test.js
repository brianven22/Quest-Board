import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeForYou } from '../../client/src/forYou.js';

const TODAY = '2027-03-10';

const round = (over = {}) => ({
  id: 'r1', title: 'Summer trip', status: 'open', pitchCount: 2, iVoted: false,
  myDraftCount: 0, ballotCount: 0, winner: null, questId: null, ...over,
});
const plan = (over = {}) => ({
  id: 'q1', kind: 'side', title: 'Hike', state: 'unscheduled', dateOptions: [], confirmed: null,
  myRsvp: null, isMainQuest: false, location: '', rsvp: { going: [], maybe: [], cant: [] }, ...over,
});
const board = ({ role = 'member', rounds = [], quests = [] } = {}) => ({
  group: { id: 'g1' }, me: { id: 'm1', name: 'Bea', role }, rounds, quests, activity: [],
});
const kinds = (b) => computeForYou(b, TODAY).needs.map((n) => n.kind);

test('rank: open vote with pitches I have not ranked', () => {
  assert.deepEqual(kinds(board({ rounds: [round()] })), ['rank']);
  assert.deepEqual(kinds(board({ rounds: [round({ iVoted: true })] })), []);
  assert.deepEqual(kinds(board({ rounds: [round({ pitchCount: 0 })] })), []);
  assert.deepEqual(kinds(board({ rounds: [round({ status: 'closed' })] })), []);
  const [n] = computeForYou(board({ rounds: [round()] }), TODAY).needs;
  assert.equal(n.href, '/g/g1/rounds/r1');
});

test('draft reminder only while the vote is open', () => {
  assert.ok(kinds(board({ rounds: [round({ myDraftCount: 1, iVoted: true })] })).includes('draft'));
  assert.ok(!kinds(board({ rounds: [round({ myDraftCount: 1, status: 'closed' })] })).includes('draft'));
});

test('pick dates: proposed plan where I picked nothing; links to the plan card', () => {
  const opts = [{ id: 'o1', start: '2027-04-01', end: '2027-04-01', count: 2, mine: false }];
  const b = board({ quests: [plan({ state: 'proposed', dateOptions: opts })] });
  const [n] = computeForYou(b, TODAY).needs;
  assert.equal(n.kind, 'pick-dates');
  assert.equal(n.href, '/g/g1/plans#q-q1');
  opts[0].mine = true;
  assert.deepEqual(kinds(b), []);
});

test('rsvp: confirmed upcoming plan with no response; past plans ignored', () => {
  const c = { optionId: 'o1', start: '2027-04-01', end: '2027-04-01' };
  assert.deepEqual(kinds(board({ quests: [plan({ state: 'confirmed', confirmed: c })] })), ['rsvp']);
  assert.deepEqual(kinds(board({ quests: [plan({ state: 'confirmed', confirmed: c, myRsvp: 'going' })] })), []);
  const past = { optionId: 'o1', start: '2027-01-01', end: '2027-01-02' };
  assert.deepEqual(kinds(board({ quests: [plan({ state: 'confirmed', confirmed: past })] })), []);
});

test('organizer-only items are hidden from regular members', () => {
  const rounds = [
    round({ id: 'a', iVoted: true, ballotCount: 3 }),
    round({ id: 'b', iVoted: true, winner: { id: 'p1', title: 'Beach' } }),
  ];
  const opts = [{ id: 'o1', start: '2027-04-01', end: '2027-04-01', count: 2, mine: true }];
  const quests = [plan({ state: 'proposed', dateOptions: opts })];
  assert.deepEqual(kinds(board({ rounds, quests })), []);
  assert.deepEqual(kinds(board({ role: 'organizer', rounds, quests })).sort(), ['choose-winner', 'confirm-date', 'make-plan']);
});

test('confirm-date shows totals only, never names', () => {
  const opts = [{ id: 'o1', start: '2027-04-01', end: '2027-04-01', count: 2, mine: true }, { id: 'o2', start: '2027-04-02', end: '2027-04-02', count: 1, mine: false }];
  const b = board({ role: 'organizer', quests: [plan({ state: 'proposed', dateOptions: opts })] });
  const n = computeForYou(b, TODAY).needs.find((x) => x.kind === 'confirm-date');
  assert.equal(n.detail, '3 date picks so far.');
  assert.doesNotMatch(JSON.stringify(n), /Bea|m1/);
});

test('sorting, coming up and the Big Trip', () => {
  const c = (start) => ({ optionId: 'x', start, end: start });
  const b = board({
    role: 'organizer',
    rounds: [round({ id: 'a', iVoted: true, status: 'open', ballotCount: 1 }), round({ id: 'z' })],
    quests: [
      plan({ id: 'late', state: 'confirmed', confirmed: c('2027-06-01'), myRsvp: 'going' }),
      plan({ id: 'soon', state: 'confirmed', confirmed: c('2027-03-20'), myRsvp: 'going', isMainQuest: true }),
      plan({ id: 'gone', state: 'confirmed', confirmed: c('2027-02-01'), myRsvp: 'going' }),
    ],
  });
  const out = computeForYou(b, TODAY);
  assert.equal(out.needs[0].kind, 'rank', 'my own actions come before organizer upkeep');
  assert.equal(out.needs.at(-1).kind, 'choose-winner', 'choosing a winner while voting is open is low priority');
  assert.deepEqual(out.comingUp.map((q) => q.id), ['soon', 'late']);
  assert.equal(out.bigTrip.id, 'soon');
});
