import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import QuestCard, { STATE_LABEL } from '../components/QuestCard.jsx';
import { Empty } from '../components/ui.jsx';
import { todayStr } from '../format.js';
import { Pin } from '../components/icons.jsx';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Calendar entries per day. Proposed quests appear on each candidate date with NO counts. */
function buildEntries(quests) {
  const map = new Map();
  const add = (day, entry) => { if (!map.has(day)) map.set(day, []); map.get(day).push(entry); };
  const eachDay = (start, end, fn) => {
    const d = new Date(`${start}T12:00:00`);
    const last = new Date(`${end}T12:00:00`);
    for (let i = 0; d <= last && i < 62; i++) { fn(ymd(d)); d.setDate(d.getDate() + 1); }
  };
  for (const q of quests) {
    if (q.kind !== 'side') continue;
    if (q.confirmed) eachDay(q.confirmed.start, q.confirmed.end, (day) => add(day, { q, state: 'confirmed' }));
    else for (const o of q.dateOptions) eachDay(o.start, o.end, (day) => add(day, { q, state: 'proposed' }));
  }
  return map;
}

function MonthGrid({ quests }) {
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const entries = useMemo(() => buildEntries(quests), [quests]);
  const today = todayStr();
  const first = new Date(cursor);
  const start = new Date(first);
  start.setDate(1 - first.getDay());
  const weeks = [];
  const d = new Date(start);
  for (let w = 0; w < 6; w++) {
    const week = [];
    for (let i = 0; i < 7; i++) { week.push(new Date(d)); d.setDate(d.getDate() + 1); }
    if (w > 3 && week[0].getMonth() !== cursor.getMonth()) break;
    weeks.push(week);
  }
  const monthLabel = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const shift = (n) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + n, 1));

  return (
    <section className="card panel month" aria-labelledby="month-h">
      <div className="month-head">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => shift(-1)}>← <span className="sr-only">Previous month</span><span aria-hidden="true">Prev</span></button>
        <h2 id="month-h" aria-live="polite">{monthLabel}</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => shift(1)}><span className="sr-only">Next month</span><span aria-hidden="true">Next</span> →</button>
      </div>
      <table className="month-grid">
        <caption className="sr-only">{monthLabel}: confirmed plans and plans still picking dates</caption>
        <thead><tr>{WEEKDAYS.map((w) => <th key={w} scope="col">{w}</th>)}</tr></thead>
        <tbody>
          {weeks.map((week, wi) => (
            <tr key={wi}>
              {week.map((day) => {
                const key = ymd(day);
                const items = entries.get(key) || [];
                const out = day.getMonth() !== cursor.getMonth();
                return (
                  <td key={key} className={`${out ? 'out' : ''} ${key === today ? 'today' : ''}`}>
                    <span className="daynum">{day.getDate()}{key === today && <span className="sr-only"> (today)</span>}</span>
                    {items.length > 0 && (
                      <ul className="day-items">
                        {items.map(({ q, state }) => (
                          <li key={q.id + state}>
                            <a href={`#q-${q.id}`} className={`cal-chip cal-${state}`}>
                              {q.isMainQuest && <Pin />}{q.title}
                              <span className="cal-state">{STATE_LABEL[state]}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="legend small"><span className="cal-chip cal-confirmed">Confirmed</span> <span className="cal-chip cal-proposed">Proposed (candidate date)</span></p>
    </section>
  );
}

export default function CalendarPage() {
  const { board, reload } = useOutletContext();
  const today = todayStr();
  const side = board.quests.filter((q) => q.kind === 'side');
  const upcoming = side.filter((q) => q.confirmed && q.confirmed.end >= today).sort((a, b) => a.confirmed.start.localeCompare(b.confirmed.start));
  const past = side.filter((q) => q.confirmed && q.confirmed.end < today).sort((a, b) => b.confirmed.start.localeCompare(a.confirmed.start));
  const proposed = side.filter((q) => q.state === 'proposed').sort((a, b) => a.dateOptions[0].start.localeCompare(b.dateOptions[0].start));
  const unscheduled = side.filter((q) => q.state === 'unscheduled');

  const group = (id, title, sub, list, emptyText) => (
    <section className="board-section" aria-labelledby={id}>
      <h2 id={id}>{title} <span className="muted">({list.length})</span></h2>
      {sub && <p className="section-sub">{sub}</p>}
      {list.length
        ? <div className="cards">{list.map((q) => <QuestCard key={q.id} quest={q} onChanged={reload} />)}</div>
        : <Empty title={emptyText} />}
    </section>
  );

  return (
    <main id="main" tabIndex={-1} className="page calendar-page">
      <h1>Calendar</h1>
      <p className="lede">Plans by date. Plans still picking dates show on every suggested date until an organizer confirms one. Who picked which date stays private.</p>
      <div className="calendar-layout">
        <MonthGrid quests={board.quests} />
        <div className="agenda">
          {group('cal-up', 'Upcoming · Confirmed', null, upcoming, 'No confirmed plans coming up.')}
          {group('cal-prop', 'Proposed', 'Candidate dates are still being polled.', proposed, 'Nothing waiting on a date.')}
          {group('cal-un', 'Unscheduled', 'No candidate dates yet.', unscheduled, 'Everything has at least one date.')}
          {past.length > 0 && (
            <details className="closed-rounds">
              <summary>Past plans ({past.length})</summary>
              <div className="cards">{past.map((q) => <QuestCard key={q.id} quest={q} onChanged={reload} />)}</div>
            </details>
          )}
        </div>
      </div>
    </main>
  );
}
