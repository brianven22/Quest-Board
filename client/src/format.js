const parseDay = (s) => new Date(`${s}T12:00:00`);

export function fmtDate(s, opts = {}) {
  if (!s) return '';
  return parseDay(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...opts });
}

export function fmtRange(start, end) {
  if (!start) return '';
  if (!end || end === start) return fmtDate(start, { year: 'numeric' });
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${fmtDate(start, sameYear ? {} : { year: 'numeric' })} – ${fmtDate(end, { year: 'numeric' })}`;
}

export function fmtMoney(amount, currency) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'code' }).format(amount);
  } catch {
    return `${currency} ${Number(amount).toFixed(2)}`;
  }
}

export const fmtCents = (cents, currency) => fmtMoney(cents / 100, currency);

export function fmtWhen(iso) {
  const d = new Date(iso);
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function relTime(iso) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} d ago`;
  return fmtWhen(iso);
}

export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const PITCH_TYPES = {
  trip: { label: 'Trip', hint: 'Destination, dates, activities, housing, travel, itinerary, costs' },
  outing: { label: 'Activity / Outing', hint: 'Restaurants, shows, hikes, game nights: place, time, price, booking' },
  custom: { label: 'Custom', hint: 'Anything else: the pitch, costs, and links' },
};

export const EXPENSE_CATEGORIES = {
  lodging: 'Lodging', transport: 'Transport', food: 'Food & drink', activities: 'Activities', supplies: 'Supplies', other: 'Other',
};

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
