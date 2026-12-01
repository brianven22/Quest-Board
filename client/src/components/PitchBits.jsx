import { fmtMoney, fmtRange, fmtDate } from '../format.js';

/** Optional fields per pitch type; missing ones feed the quiet "Missing:" hint. */
export const OPTIONAL_FIELDS = {
  trip: [
    ['dates', 'dates', (d) => d.startDate],
    ['activities', 'activities', (d) => d.activities?.length],
    ['housing', 'housing', (d) => d.housing],
    ['gettingThere', 'getting there', (d) => d.gettingThere],
    ['itinerary', 'itinerary', (d) => d.itinerary?.length],
    ['costs', 'costs', (d) => d.costs?.length],
  ],
  outing: [
    ['date', 'date', (d) => d.date],
    ['priceLevel', 'price level', (d) => d.priceLevel],
    ['booking', 'booking info', (d) => d.booking],
    ['costs', 'costs', (d) => d.costs?.length],
  ],
  custom: [['costs', 'costs', (d) => d.costs?.length], ['links', 'links', (d) => d.links?.length]],
};

export function missingFor(type, details) {
  return (OPTIONAL_FIELDS[type] || []).filter(([, , has]) => !has(details || {})).map(([, label]) => label);
}

export function MissingHint({ type, details }) {
  const missing = missingFor(type, details);
  if (!missing.length) return null;
  return <p className="missing-hint">Missing: {missing.join(', ')}</p>;
}

/** Totals per currency and basis. Nothing is converted between currencies. */
export function CostSummary({ costs }) {
  if (!costs?.length) return null;
  const sums = {};
  for (const c of costs) {
    const k = `${c.currency}|${c.basis}`;
    sums[k] = (sums[k] || 0) + Number(c.amount);
  }
  return (
    <p className="cost-summary">
      <strong>Est. cost:</strong>{' '}
      {Object.entries(sums).map(([k, v], i) => {
        const [cur, basis] = k.split('|');
        return <span key={k}>{i > 0 && ' + '}{fmtMoney(v, cur)} {basis === 'per_person' ? 'per person' : 'total'}</span>;
      })}
    </p>
  );
}

export function CostTable({ costs }) {
  if (!costs?.length) return null;
  return (
    <table className="cost-table">
      <caption className="sr-only">Estimated costs</caption>
      <thead><tr><th scope="col">Item</th><th scope="col">Amount</th><th scope="col">Basis</th></tr></thead>
      <tbody>
        {costs.map((c, i) => (
          <tr key={i}><td>{c.label}</td><td>{fmtMoney(c.amount, c.currency)}</td><td>{c.basis === 'per_person' ? 'per person' : 'total'}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

export const priceLabel = (n) => (n ? '$'.repeat(n) : '');

/** One-line key facts for a compact pitch card. */
export function keyFacts(type, d) {
  const f = [];
  if (type === 'trip') {
    if (d.destination) f.push(d.destination);
    if (d.startDate) f.push(fmtRange(d.startDate, d.endDate));
    if (d.nights != null) f.push(`${d.nights} ${d.nights === 1 ? 'night' : 'nights'}`);
  }
  if (type === 'outing') {
    if (d.place) f.push(d.place);
    if (d.date) f.push(`${fmtDate(d.date)}${d.time ? ` · ${d.time}` : ''}`);
    if (d.priceLevel) f.push(priceLabel(d.priceLevel));
  }
  return f;
}

export function Links({ links }) {
  if (!links?.length) return null;
  return (
    <ul className="link-list">
      {links.map((l, i) => (
        <li key={i}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.label || l.url}<span className="sr-only"> (opens in a new tab)</span></a></li>
      ))}
    </ul>
  );
}

/** Full read-out of a pitch's details. */
export function PitchDetails({ type, d }) {
  const row = (label, value) => (value ? <><dt>{label}</dt><dd>{value}</dd></> : null);
  return (
    <div className="pitch-details">
      <dl>
        {type === 'trip' && <>
          {row('Destination', d.destination)}
          {row('Dates', d.startDate && fmtRange(d.startDate, d.endDate))}
          {row('Length', d.nights != null && `${d.nights} nights`)}
          {row('Housing', d.housing && <>{d.housing}{d.housingUrl && <> · <a href={d.housingUrl} target="_blank" rel="noopener noreferrer">listing<span className="sr-only"> (opens in a new tab)</span></a></>}</>)}
          {row('Getting there', d.gettingThere)}
        </>}
        {type === 'outing' && <>
          {row('Place', d.place)}
          {row('Address', d.address)}
          {row('When', d.date && `${fmtDate(d.date, { year: 'numeric' })}${d.time ? ` at ${d.time}` : ''}`)}
          {row('Duration', d.duration)}
          {row('Price', d.priceLevel && priceLabel(d.priceLevel))}
          {row('Booking', d.booking)}
          {row('Bring / order', d.bringOrOrder)}
        </>}
      </dl>
      {type === 'trip' && d.activities?.length > 0 && (
        <><h4>Activities</h4><ul className="bullets">{d.activities.map((a, i) => <li key={i}>{a}</li>)}</ul></>
      )}
      {type === 'trip' && d.itinerary?.length > 0 && (
        <><h4>Itinerary</h4><ol className="itinerary">{d.itinerary.map((it, i) => <li key={i}><strong>{it.label}:</strong> {it.plan}</li>)}</ol></>
      )}
      {d.costs?.length > 0 && <><h4>Estimated costs</h4><CostTable costs={d.costs} /><CostSummary costs={d.costs} /></>}
      {d.links?.length > 0 && <><h4>Links</h4><Links links={d.links} /></>}
      {d.notes && <><h4>Notes and sources</h4><p className="pre">{d.notes}</p></>}
    </div>
  );
}
