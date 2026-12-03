import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/** Parse `data` with `schema`; throw a 400 with per-field messages on failure. */
export function parse(schema, data) {
  const r = schema.safeParse(data ?? {});
  if (r.success) return r.data;
  const fields = {};
  for (const issue of r.error.issues) {
    const key = issue.path.join('.') || '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  throw new HttpError(400, 'Some fields need attention.', { fields });
}

const isRealDate = (s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** Required trimmed string. */
export const reqStr = (max, label = 'This field') =>
  z.string({ required_error: `${label} is required.`, invalid_type_error: `${label} is required.` })
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} must be ${max} characters or fewer.`);

/** Optional trimmed string; blank becomes ''. */
export const optStr = (max) =>
  z.string().trim().max(max, `Must be ${max} characters or fewer.`).optional().default('');

export const dateStr = z.string().trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2027-02-14.')
  .refine(isRealDate, 'That date does not exist.');

/** Optional date: '' / null / undefined -> null. */
export const optDate = z.preprocess(
  (v) => (v === '' || v === undefined ? null : v),
  dateStr.nullable(),
).default(null);

const httpUrl = z.string().trim().max(500)
  .refine((v) => { try { return ['http:', 'https:'].includes(new URL(v).protocol); } catch { return false; } },
    'Use a full link starting with http:// or https://');

const optUrl = z.preprocess((v) => (v === '' || v == null ? '' : v), z.union([z.literal(''), httpUrl])).default('');

export const currency = z.string().trim().toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code like USD.');

const amount = z.coerce.number({ invalid_type_error: 'Enter an amount.' })
  .min(0, 'Amount cannot be negative.')
  .max(10_000_000, 'Amount is too large.')
  .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, 'Use at most 2 decimal places.');

const costLine = z.object({
  label: reqStr(80, 'Cost label'),
  amount,
  currency,
  basis: z.enum(['per_person', 'total']).default('per_person'),
}).strict();

const link = z.object({
  label: optStr(80),
  url: httpUrl,
}).strict();

const common = {
  costs: z.array(costLine).max(30).default([]),
  links: z.array(link).max(20).default([]),
  notes: optStr(2000),
};

export const pitchDetails = {
  trip: z.object({
    destination: reqStr(120, 'Destination'),
    startDate: optDate,
    endDate: optDate,
    nights: z.preprocess((v) => (v === '' || v == null ? null : v),
      z.coerce.number().int('Use a whole number.').min(0).max(365).nullable()).default(null),
    activities: z.array(reqStr(200, 'Activity')).max(40).default([]),
    housing: optStr(1000),
    housingUrl: optUrl,
    gettingThere: optStr(1000),
    itinerary: z.array(z.object({ label: reqStr(60, 'Day label'), plan: reqStr(1000, 'Plan') }).strict()).max(60).default([]),
    ...common,
  }).strict().refine((d) => !d.startDate || !d.endDate || d.endDate >= d.startDate,
    { message: 'End date must be on or after the start date.', path: ['endDate'] }),
  outing: z.object({
    place: optStr(120),
    address: optStr(300),
    date: optDate,
    time: z.preprocess((v) => (v === '' || v == null ? '' : v),
      z.union([z.literal(''), z.string().regex(/^\d{2}:\d{2}$/, 'Use a time like 19:30.')])).default(''),
    duration: optStr(80),
    priceLevel: z.preprocess((v) => (v === '' || v == null ? null : v),
      z.coerce.number().int().min(1).max(4).nullable()).default(null),
    booking: optStr(500),
    bringOrOrder: optStr(1000),
    ...common,
  }).strict(),
  custom: z.object({ ...common }).strict(),
};

/** A Council option: short on purpose. Only the title is required. */
export const councilOption = z.object({
  title: reqStr(120, 'Option'),
  where: optStr(200),
  date: optDate,
  time: z.preprocess((v) => (v === '' || v == null ? '' : v),
    z.union([z.literal(''), z.string().regex(/^\d{2}:\d{2}$/, 'Use a time like 19:30.')])).default(''),
  cost: z.preprocess((v) => (v === '' || v == null ? null : v),
    z.coerce.number({ invalid_type_error: 'Enter a number.' }).min(0, 'Cost cannot be negative.').max(100000).nullable()).default(null),
  currency: z.preprocess((v) => (v === '' || v == null ? 'USD' : v), currency).default('USD'),
  notes: optStr(1000),
  link: optUrl,
}).strict();

export const pitchBase = z.object({
  title: reqStr(120, 'Title'),
  body: reqStr(5000, 'The pitch'),
  details: z.record(z.any()).default({}),
  status: z.enum(['draft', 'published']).default('draft'),
});

export const displayName = reqStr(40, 'Your name');

export const schemas = {
  createGroup: z.object({
    name: reqStr(80, 'Group name'),
    tripYear: z.coerce.number({ invalid_type_error: 'Enter a year.' }).int('Enter a year.').min(2000, 'Enter a year from 2000 on.').max(2100, 'Enter a year before 2100.'),
    displayName,
  }),
  join: z.object({ displayName }),
  rename: z.object({ displayName }),
  round: z.object({
    title: reqStr(120, 'Title'),
    description: optStr(2000),
    pitchType: z.enum(['trip', 'outing', 'custom'], { errorMap: () => ({ message: 'Choose a pitch type.' }) }),
    limitMode: z.enum(['one_each', 'unlimited'], { errorMap: () => ({ message: 'Choose how many pitches each person can make.' }) }),
    deadline: optDate,
  }),
  roundEdit: z.object({
    title: reqStr(120, 'Title'),
    description: optStr(2000),
    deadline: optDate,
  }),
  roundStatus: z.object({ status: z.enum(['open', 'closed']) }),
  winner: z.object({ pitchId: z.string().min(1).nullable() }),
  pitchStatus: z.object({ status: z.enum(['draft', 'published']) }),
  ballot: z.object({ rankings: z.array(z.string().min(1)).max(100) }),
  dateRange: z.object({ start: dateStr, end: optDate }).transform((d) => ({ start: d.start, end: d.end ?? d.start }))
    .refine((d) => d.end >= d.start, { message: 'End date must be on or after the start date.', path: ['end'] }),
  quest: z.object({
    kind: z.enum(['main', 'side', 'log'], { errorMap: () => ({ message: 'Choose Main Quest, Side Quest or Quest Log.' }) }),
    title: reqStr(120, 'Title'),
    location: optStr(200),
    details: optStr(5000),
    dates: z.array(z.any()).max(20).default([]),
    trip: z.record(z.any()).optional(),
  }),
  questEdit: z.object({
    title: reqStr(120, 'Title'),
    location: optStr(200),
    details: optStr(5000),
    trip: z.record(z.any()).optional(),
  }),
  setMain: z.object({ isMain: z.boolean() }),
  council: z.object({
    question: reqStr(120, 'Question'),
    details: optStr(2000),
    options: z.array(z.any(), { invalid_type_error: 'Add at least one option.' })
      .min(1, 'Add at least one option.').max(6, 'A Council can have up to 6 options.'),
  }),
  availability: z.object({ optionIds: z.array(z.string().min(1)).max(50) }),
  confirm: z.object({ optionId: z.string().min(1).nullable() }),
  rsvp: z.object({ status: z.enum(['going', 'maybe', 'cant', 'interested', 'not_for_me']).nullable() }),
  mainQuest: z.object({ questId: z.string().min(1).nullable() }),
  reaction: z.object({
    targetType: z.enum(['round', 'pitch', 'quest']),
    targetId: z.string().min(1),
    kind: z.enum(['like', 'dislike']),
  }),
  commentTarget: z.object({ targetType: z.enum(['round', 'pitch', 'quest']), targetId: z.string().min(1) }),
  comment: z.object({
    targetType: z.enum(['round', 'pitch', 'quest']),
    targetId: z.string().min(1),
    body: reqStr(2000, 'Comment'),
  }),
  expense: z.object({
    title: reqStr(120, 'Title'),
    amount: z.coerce.number({ invalid_type_error: 'Enter an amount.' })
      .positive('Amount must be more than 0.')
      .max(10_000_000, 'Amount is too large.')
      .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, 'Use at most 2 decimal places.'),
    currency,
    category: z.enum(['lodging', 'transport', 'food', 'activities', 'supplies', 'other'], { errorMap: () => ({ message: 'Choose a category.' }) }),
    payerId: reqStr(40, 'Payer'),
    date: dateStr,
    notes: optStr(1000),
  }),
};
