// The whiteboard's own arithmetic. Every sum the board shows is done here, in plain code that
// the tests can run, never in the assistant's head: the numbers table, the lines being watched,
// profit against cash, what today's price needs, what a share comes to in three cases, and when
// debt falls due.
//
// Nothing here is a forecast, a target or advice. It says what follows from the figures and from
// assumptions that are always shown beside the answer. What a share could be worth is only ever
// given as a range over three cases, never as one number.
import { STRONG_SOURCES, checkSources, given, hostType, isId, list, str, table } from './model.mjs';
import { word } from './words.mjs';

/** How many months one reading of a series covers. A "point" is a level on a date (cash, a share price). */
export const EVERY = table({ year: 12, half: 6, quarter: 3, point: 0 });

/**
 * The series the sums look for by name. Any other id is welcome too (a watch-point can test
 * anything), but these must mean exactly this, in these units, for the sums to be right.
 */
export const KNOWN = table({
  sales: { name: 'Sales', every: 'year', kind: 'money', what: 'from selling goods and services only; not "total income", which also counts interest it earned' },
  'op-profit': { name: 'Profit from running the business', every: 'year', kind: 'money', what: 'after wear and tear, before interest and tax; leave out interest and gains earned on its own cash' },
  profit: { name: 'Profit after tax', every: 'year', kind: 'money' },
  'cash-ops': { name: 'Cash from running the business', every: 'year', kind: 'money', what: 'cash from operations, after tax paid' },
  capex: { name: 'Spent on equipment and building products', every: 'year', kind: 'money', what: 'a plain amount with no minus sign; include development costs booked as an asset' },
  acquisitions: { name: 'Spent buying other businesses', every: 'year', kind: 'money' },
  dividends: { name: 'Paid out as dividends', every: 'year', kind: 'money', what: 'a plain amount with no minus sign' },
  buybacks: { name: 'Spent buying back its own shares', every: 'year', kind: 'money' },
  'debt-repaid': { name: 'Loans repaid', every: 'year', kind: 'money' },
  'interest-paid': { name: 'Interest paid on its loans', every: 'year', kind: 'money', what: 'a plain amount with no minus sign; only where the accounts show interest paid apart from cash from running the business, as Indian accounts do' },
  'debt-raised': { name: 'New loans taken', every: 'year', kind: 'money' },
  'shares-issued': { name: 'Raised by selling new shares', every: 'year', kind: 'money' },
  cash: { name: 'Cash and investments on hand', every: 'point', kind: 'money', what: 'cash, deposits and investments it could sell quickly' },
  debt: { name: 'Loans owed', every: 'point', kind: 'money', what: 'all borrowings; count lease debts too where the balance sheet shows them, and say so in the note' },
  book: { name: "Shareholders' funds", every: 'point', kind: 'money', what: 'what belongs to shareholders on the balance sheet' },
  'market-value': { name: 'Price of the whole company', every: 'point', kind: 'money', what: 'share price times number of shares' },
  price: { name: 'Share price', every: 'point', kind: 'price' },
  shares: { name: 'Number of shares', every: 'point', kind: 'shares' },
  multiple: { name: 'Price as a multiple of yearly profit', every: 'year', kind: 'ratio', what: 'one reading a year, to compare today with its own past' }
});

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;
/**
 * Which of the named figures cannot be below zero, or at zero. A cash-flow statement prints money going
 * out with a minus sign. Here it is the size that goes in, and the sums take it off themselves.
 */
const signRule = (id) => (['capex', 'acquisitions', 'dividends', 'buybacks', 'debt-repaid', 'interest-paid'].includes(id) ? { ok: (v) => v >= 0, say: (v) => `"${id}" is money that went out, so it goes in as a plain amount, not as ${v}. Cash-flow statements print it with a minus sign: leave the sign off.` }
  : ['debt-raised', 'shares-issued'].includes(id) ? { ok: (v) => v >= 0, say: (v) => `"${id}" is money that came in, so it cannot be ${v}. Give the amount as a plain number.` }
  : ['price', 'shares', 'market-value'].includes(id) ? { ok: (v) => v > 0, say: (v) => `"${id}" must be above zero. Got ${v}.` }
  : ['cash', 'debt', 'sales'].includes(id) ? { ok: (v) => v >= 0, say: (v) => `"${id}" cannot be below zero. Got ${v}.${id === 'debt' ? ' If it owes nothing, give 0.' : ''}` }
  : null);
/**
 * A reading the table would refuse today: money that went out typed with a minus sign, say, on a board saved before that was checked. No sum uses
 * one, because it would come out the wrong way round. The checks name it, and it is left off the maps until it is put right.
 */
const wrongSign = (id, p) => !!p && !!signRule(id) && !signRule(id).ok(p.value);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SCALES = ['thousand', 'lakh', 'crore', 'million', 'billion', 'trillion', 'mn', 'bn'];
const monthNo = (p) => Number(p.slice(0, 4)) * 12 + Number(p.slice(5, 7)) - 1;
export const monthsApart = (a, b) => monthNo(b) - monthNo(a);
const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d + 0; // adding nothing turns a minus zero into zero

// ---- Saying numbers plainly -------------------------------------------------------------

/**
 * A number as a person would write it: no false precision, thousands separated the way the currency's
 * readers expect. It gives the size only. Whether it is a minus is for the sentence to say ("minus
 * Rs 50 crore", "a loss of"), so anything that prints a bare figure uses `signed` or `per` instead.
 */
export function fmt(n, unit = '') {
  const a = Math.abs(n);
  const d = a >= 100 ? 0 : a >= 10 ? 1 : 2;
  return round(a, d).toLocaleString(localeOf(unit), { maximumFractionDigits: d });
}
const localeOf = (unit) => (/^(Rs|₹|INR)/i.test(unit) ? 'en-IN' : 'en-US');
/** The same with its sign kept, for a figure that stands alone: "-14". */
export const signed = (n, unit = '') => { const t = fmt(n, unit); return n < 0 && /[1-9]/.test(t) ? `-${t}` : t; };
/**
 * A figure as it was put in, not tidied: a share price, a share count. Someone checking the board by
 * hand multiplies these, so "14.07 crore" must not turn into "14.1".
 */
export function exact(n, unit = '') {
  const a = Math.abs(n);
  return a.toLocaleString(localeOf(unit), a > 0 && a < 0.01 ? { maximumSignificantDigits: 4 } : { maximumFractionDigits: a >= 1000 ? 2 : 4 });
}
const moneyParts = (unit) => { const [cur, ...rest] = str(unit).split(/\s+/); return { cur, scale: rest.join(' ') }; };
export const isMoneyUnit = (unit) => { const { cur, scale } = moneyParts(unit); return !!cur && !/^\d/.test(cur) && (SCALES.includes(scale.toLowerCase()) || (!scale && /^(Rs|₹|[A-Z]{0,3}\$|€|£|¥|[A-Z]{3})$/.test(cur))); };
/** The currency as it stands before a number: "Rs " with a space, "$" and "US$" without. */
export const curSign = (cur) => `${cur}${/[A-Za-z]$/.test(cur) ? ' ' : ''}`;

/** A value with its unit: "Rs 3,043 crore", "$4.2 billion", "14%", "52 of every 100", "111 days". `how` shapes the number itself. */
export function withUnit(v, unit, how = fmt) {
  const u = str(unit);
  const minus = v < 0 ? 'minus ' : '';
  if (isMoneyUnit(u)) { const { cur, scale } = moneyParts(u); return `${minus}${curSign(cur)}${how(v, u)}${scale ? ` ${scale}` : ''}`; }
  if (u === '%') return `${minus}${how === fmt ? pc(Math.abs(v)) : `${how(v)}%`}`;
  return `${minus}${how(v)}${u ? ` ${u}` : ''}`;
}
/**
 * Two figures that are being compared, each with its unit. When they differ but would print the same,
 * both are written out in full, so "Rs 2,699.6 crore" is never set against "Rs 2,700 crore" as a tie.
 */
export function apart(a, b, unit) {
  const both = (how) => [withUnit(a, unit, how), withUnit(b, unit, how)];
  const short = both(fmt);
  if (a === b || short[0] !== short[1]) return short;
  for (const d of [1, 2, 3, 4, 6, 8]) {
    const out = both((v, u) => Math.abs(v).toLocaleString(localeOf(u), { maximumFractionDigits: d }));
    if (out[0] !== out[1]) return out;
  }
  return both(exact);
}
/** A share "of every 100": one decimal while it is small, none once it is not. */
export const per = (x) => String(round(x, Math.abs(x) < 100 ? 1 : 0));
/** A percentage, to one decimal: "34.6%" must not read as "35%" beside a line drawn at 35. */
export const pc = (x) => { const v = round(x, Math.abs(x) < 100 ? 1 : 0); return `${Math.abs(v) >= 1000 ? v.toLocaleString('en-US') : v}%`; };

/** The month a date falls in, as YYYY-MM. */
/** Whether a period is over on this day. A year to December is not over on 10 December, however soon its results are expected. */
function ended(every, period, today) {
  const day = `${monthOf(today)}-${String(today.getDate()).padStart(2, '0')}`;
  if (period.length > 7) return period <= day;
  if (every === 'point') return period <= day.slice(0, 7); // a level can be read on any day of the month
  const [y, m] = period.split('-').map(Number);
  return `${period}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}` <= day;
}
export const monthOf = (d) => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : str(d).slice(0, 7));
/** A month (2026-03) or a day (2026-03-31) that exists: there is no 31 February. */
export const isPeriod = (v) => { const t = str(v); if (!PERIOD.test(t)) return false; if (t.length === 7) return true; const [y, m, d] = t.split('-').map(Number); return d <= new Date(y, m, 0).getDate(); };

/** A period in words: "year to Mar 2026", "Jul-Sep 2026", "20 Nov 2026". */
export function periodName(period, every) {
  const y = period.slice(0, 4);
  const m = Number(period.slice(5, 7)) - 1;
  if (every === 'point') return period.length > 7 ? `${Number(period.slice(8, 10))} ${MONTHS[m]} ${y}` : `${MONTHS[m]} ${y}`;
  if (every === 'year') return `year to ${MONTHS[m]} ${y}`;
  if (every === 'twelve') return `twelve months to ${MONTHS[m]} ${y}`; // a twelve-month total that is not a financial year
  const start = ((m - (EVERY[every] - 1)) % 12 + 12) % 12;
  const head = start > m ? `${MONTHS[start]} ${Number(y) - 1}` : MONTHS[start];
  return every === 'half' ? `six months to ${MONTHS[m]} ${y}` : `${head}-${MONTHS[m]} ${y}`;
}

/** A period as it reads inside a sentence: "the year to Mar 2026", "the twelve months to Sep 2026", "Jan-Mar 2026", "31 Mar 2026". */
export const spell = (period, every) => `${['year', 'half', 'twelve'].includes(every) ? 'the ' : ''}${periodName(period, every)}`;

// ---- The numbers table ------------------------------------------------------------------

export const series = (figs, id) => list(figs).find((f) => f.id === id) || null;
const inOrder = (s) => [...s.points].sort((a, b) => a.period.localeCompare(b.period));
export const latest = (s) => (s && s.points.length ? inOrder(s).at(-1) : null);
/** The reading for a month. Where a month has several (cash on the 5th and on the 31st), the newest speaks for it. */
export const pointAt = (s, period) => (s ? inOrder(s).filter((p) => p.period.slice(0, 7) === period.slice(0, 7)).at(-1) || null : null);
/** The newest level on or before a date: the cash on hand when a year ended, say. */
const levelAt = (s, period) => (s ? inOrder(s).filter((p) => p.period.slice(0, 7) <= period.slice(0, 7)).at(-1) || null : null);

/**
 * A yearly series normally has one reading for each financial year, all ending in the same month. A
 * reading that ends in another month is the latest twelve months, put in so the sums do not start
 * from an old year. It is a real twelve-month total, but it is not a financial year: it overlaps the
 * one before. So a run of years, a promise for a year end and "a newer reading should be out" all go
 * by the financial years, and never count it as one more year.
 */
export function yearEnds(s) {
  if (!s || s.every !== 'year' || !s.points.length) return { month: null, full: s ? inOrder(s) : [], rolling: [] };
  const pts = inOrder(s);
  const count = new Map();
  for (const p of pts) count.set(p.period.slice(5, 7), (count.get(p.period.slice(5, 7)) || 0) + 1);
  const most = Math.max(...count.values());
  const month = pts.find((p) => count.get(p.period.slice(5, 7)) === most).period.slice(5, 7); // the commonest month; the oldest reading settles a tie
  return { month, full: pts.filter((p) => p.period.slice(5, 7) === month), rolling: pts.filter((p) => p.period.slice(5, 7) !== month) };
}
/** Whether one reading of a yearly series is a twelve-month total that is not a financial year. */
export const isRolling = (s, period) => { const y = yearEnds(s); return !!y.month && str(period).slice(5, 7) !== y.month; };
/** The word periodName takes for a reading of this series: "twelve" when it is twelve months that are not a financial year. */
export const spanOf = (s, period) => (s && s.every === 'year' && isRolling(s, period) ? 'twelve' : s ? s.every : 'year');

/**
 * Checks numbers before they go into the table. Each series says what it is, its unit and how
 * often it is reported; each reading says which period it is for and where it comes from.
 *
 *   { sources: [new documents],
 *     figures: [{ id, name, unit, every: "year|half|quarter|point",
 *                 points: [{ period: "2026-03", value: 3042.97, source: ["ar26"], basis: "reported|estimate", note }] }],
 *     drop: [{ id, period, why }] }      // takes out a reading put in by mistake (no period: the whole series)
 */
export function checkNumbers(input, board, today = new Date()) {
  const errors = [];
  const warnings = [];
  const d = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const src = checkSources(d.sources, board.sources);
  errors.push(...src.errors);
  warnings.push(...src.warnings);
  const typeOf = new Map(list(board.sources).map((s) => [s.id, s.type || '']));
  for (const s of list(d.sources)) if (s && isId(s.id)) typeOf.set(s.id, given(s.type) ? s.type : hostType(str(s.url)));
  const figs = list(d.figures);
  const drops = list(d.drop);
  // The accounts are kept in one money unit. A named figure in another would be added to or taken from the rest as if it were the same.
  const moneyIds = Object.keys(KNOWN).filter((k) => KNOWN[k].kind === 'money');
  const kept = list(board.figures).find((f) => moneyIds.includes(f.id) && !drops.some((x) => x && x.id === f.id && !given(x.period)));
  let money = kept ? { unit: kept.unit, id: kept.id } : null;
  if (!figs.length && !drops.length) errors.push('"figures" is empty. Give at least one series: { "id": "sales", "unit": "Rs crore", "every": "year", "points": [{ "period": "2026-03", "value": 3043, "source": ["ar26"] }] }.');
  const seen = new Set();
  for (const [i, f] of figs.entries()) {
    const at = `figures[${i}]${f && f.id ? ` "${f.id}"` : ''}`;
    if (!f || typeof f !== 'object') { errors.push(`${at}: must be an object.`); continue; }
    if (!isId(f.id)) { errors.push(`${at}: "id" must be short lowercase letters, digits, - or _.`); continue; }
    if (seen.has(f.id)) errors.push(`${at}: listed twice. Put all its readings in one entry.`);
    seen.add(f.id);
    const old = series(board.figures, f.id);
    const known = KNOWN[f.id];
    const every = given(f.every) ? f.every : old?.every || known?.every;
    const unit = given(f.unit) ? str(f.unit) : old?.unit || '';
    if (!(every in EVERY)) errors.push(`${at}: "every" must say how often it is reported: year, half, quarter, or point (a level on a date, such as cash or a share price).`);
    else if (known && every !== known.every) errors.push(`${at}: "${f.id}" is always "every": "${known.every}" (${known.name.toLowerCase()}${known.what ? `: ${known.what}` : ''}). For another rhythm use an id of your own, such as "${f.id}-q".`);
    else if (old && every !== old.every) errors.push(`${at}: this series is already kept as "${old.every}". Readings at another rhythm need an id of their own.`);
    if (!unit) errors.push(`${at}: "unit" is missing, for example "Rs crore", "$ million", "%", "days".`);
    else if (unit.length > 24) errors.push(`${at}: "unit" is ${unit.length} characters; keep it to 24 or fewer.`);
    else if (old && unit !== old.unit) errors.push(`${at}: this series is kept in "${old.unit}", and these readings are in "${unit}". Convert them, so every reading of one series is in one unit.`);
    else if (known?.kind === 'money' && !isMoneyUnit(unit)) errors.push(`${at}: "${unit}" is not a money unit. Write the currency and the scale, for example "Rs crore" or "$ million".`);
    else if (known?.kind === 'money' && money && unit !== money.unit) errors.push(`${at}: this is in "${unit}", but the accounts on this board are in "${money.unit}" (as "${money.id}" is). Convert it, so every money figure is in one unit.`);
    else if (known?.kind === 'money' && !money) money = { unit, id: f.id };
    if (!str(f.name) && !old && !known) errors.push(`${at}: "name" is missing: what this number is, in plain words ("Profit before tax, each quarter").`);
    else if (str(f.name).length > 60) errors.push(`${at}: "name" is ${str(f.name).length} characters; keep it to 60 or fewer.`);
    const points = list(f.points);
    if (!points.length) errors.push(`${at}: "points" is empty. Give at least one reading.`);
    const periods = new Set();
    for (const [j, p] of points.entries()) {
      const pat = `${at} points[${j}]`;
      if (!p || typeof p !== 'object') { errors.push(`${pat}: must be an object.`); continue; }
      if (!isPeriod(p.period)) { errors.push(`${pat}: "period" must be the month the period ended, as YYYY-MM (or YYYY-MM-DD for a level on a date), and a day that exists. Got ${JSON.stringify(p.period)}.`); continue; }
      if (!ended(every, p.period, today)) { errors.push(`${pat}: ${p.period} has not ended yet. A reading is for a period that is over: a forecast is not a reading.`); continue; }
      const key = every === 'point' ? p.period : p.period.slice(0, 7);
      if (periods.has(key)) errors.push(`${pat}: ${key} is given twice.`);
      periods.add(key);
      if (typeof p.value !== 'number' || !Number.isFinite(p.value)) errors.push(`${pat}: "value" must be a plain number, with no unit or commas (the unit is on the series). Got ${JSON.stringify(p.value)}.`);
      else if (known && signRule(f.id) && !signRule(f.id).ok(p.value)) errors.push(`${pat}: ${signRule(f.id).say(p.value)}`);
      const cited = list(p.source);
      for (const s of cited) if (!typeOf.has(s)) errors.push(`${pat}: source "${s}" isn't on the board. Add it under "sources" here, or cite one a map already defined.`);
      if (given(p.basis) && !['reported', 'estimate'].includes(p.basis)) errors.push(`${pat}: "basis" is "reported" (it is in a document) or "estimate" (your own working).`);
      if (!cited.length && p.basis !== 'estimate') errors.push(`${pat}: no "source". Cite the document it is in, or set "basis" to "estimate" and say how you worked it out in "note".`);
      if (p.basis === 'estimate' && str(p.note).length < 10) errors.push(`${pat}: an estimate needs a "note" saying how it was worked out.`);
      if (cited.length && p.basis !== 'estimate' && ['money', 'price', 'shares'].includes(known?.kind) && cited.every((s) => !STRONG_SOURCES.includes(typeOf.get(s)))) errors.push(`${pat}: this figure rests only on news. Cite the company's own filing or results, the exchange, or a data site that copies them.`);
      if (str(p.note).length > 200) errors.push(`${pat}: "note" is ${str(p.note).length} characters; keep it to 200 or fewer.`);
    }
  }
  for (const [i, x] of drops.entries()) {
    const at = `drop[${i}]`;
    const s = x && typeof x === 'object' ? series(board.figures, x.id) : null;
    if (!s) { errors.push(`${at}: there is no series "${x && typeof x === 'object' ? str(x.id) : ''}" in the numbers table. See it with: numbers`); continue; }
    if (given(x.period) && !s.points.some((p) => p.period === str(x.period) || p.period.slice(0, 7) === str(x.period))) errors.push(`${at}: "${s.id}" has no reading for ${str(x.period)}.`);
    const why = str(x.why);
    if (why.length < 10 || why.length > 200) errors.push(`${at}: say "why" in a plain sentence (10 to 200 characters). A reading is taken out only when it was put in by mistake. A figure the company restated is put in again with its new value.`);
    if (!given(x.period)) {
      const line = list(board.lines).find((l) => !l.off && l.measure === s.id);
      const promise = list(board.promises).find((p) => !p.off && p.test && p.test.measure === s.id);
      if (line || promise) errors.push(`${at}: "${s.id}" is what ${line ? `the line ${line.id}` : `the promise "${promise.label}"`} is tested on, so the whole series cannot be taken out. Take out the wrong readings one at a time, with "period".`);
    }
  }
  return { errors, warnings };
}

/**
 * Looks again at readings already in the table, by the rules a new reading must pass today. A board saved
 * by an earlier version can hold what would now be refused: money that went out written as a negative, a
 * figure in another money unit, a year that has not ended. The sums would be wrong on them, so each is named.
 */
export function auditNumbers(figures, today = new Date()) {
  const out = [];
  const money = list(figures).filter((f) => KNOWN[f.id]?.kind === 'money');
  for (const f of money.slice(1)) if (f.unit !== money[0].unit) out.push(`"${f.id}" is in "${f.unit}" but "${money[0].id}" is in "${money[0].unit}". Every money figure must be in one unit: take the wrong one out with "drop" (numbers -) and put it in again.`);
  for (const f of list(figures)) for (const p of list(f.points)) {
    const rule = KNOWN[f.id] ? signRule(f.id) : null;
    if (rule && !rule.ok(p.value)) out.push(`In the numbers table, ${rule.say(p.value)} It is recorded for ${p.period}: put the right figure in with: numbers -`);
    if (!isPeriod(p.period)) out.push(`In the numbers table, "${f.id}" has a reading for "${p.period}", which is not a date that exists. Take it out with "drop" (numbers -).`);
    else if (!ended(f.every, p.period, today)) out.push(`In the numbers table, "${f.id}" has a reading for ${p.period}, which has not ended yet. A forecast is not a reading: take it out with "drop" (numbers -).`);
  }
  return out;
}

/** Puts checked numbers into the table. A reading that changes keeps what it said before. Returns what is new and what moved. */
export function mergeNumbers(figures, input, now = new Date().toISOString()) {
  let out = list(figures).map((f) => ({ ...f, points: f.points.map((p) => ({ ...p })) }));
  const changes = [];
  const dropped = [];
  for (const x of list(input.drop)) {
    const s = out.find((f) => f.id === x.id);
    if (!s) continue;
    const gone = s.points.filter((p) => !given(x.period) || p.period === str(x.period) || p.period.slice(0, 7) === str(x.period));
    for (const p of gone) dropped.push({ id: s.id, name: s.name, unit: s.unit, every: s.every, period: p.period, value: p.value, why: str(x.why), at: now });
    s.points = s.points.filter((p) => !gone.includes(p));
  }
  out = out.filter((f) => f.points.length || !dropped.some((x) => x.id === f.id));
  for (const f of list(input.figures)) {
    let s = out.find((x) => x.id === f.id);
    if (!s) { s = { id: f.id, name: str(f.name) || KNOWN[f.id].name, unit: str(f.unit), every: given(f.every) ? f.every : KNOWN[f.id].every, points: [] }; out.push(s); }
    else if (str(f.name)) s.name = str(f.name);
    for (const p of list(f.points)) {
      const period = s.every === 'point' ? p.period : p.period.slice(0, 7);
      const basis = p.basis === 'estimate' ? 'estimate' : 'reported';
      const next = { period, value: p.value, source: list(p.source), basis, note: str(p.note), at: now, was: null };
      const at = s.points.findIndex((x) => x.period === period);
      if (at < 0) { s.points.push(next); changes.push({ id: s.id, period, was: null, now: p.value }); continue; }
      const old = s.points[at];
      if (old.value !== p.value) { next.was = { value: old.value, source: old.source, at: old.at }; changes.push({ id: s.id, period, was: old.value, now: p.value }); }
      else next.was = old.was || null;
      s.points[at] = next;
    }
    s.points.sort((a, b) => a.period.localeCompare(b.period));
  }
  return { figures: out, changes, dropped };
}

/**
 * How fast a yearly series has grown: over one year, three and five, where the readings exist. With neither
 * three nor five, over two years or four: leaving those out would hide what came before the latest year. The
 * record runs up to the newest financial year that has an earlier one a whole number of years before it. Only
 * when no two financial years can be compared does it go by the latest-twelve-months readings put in between.
 */
export function pastGrowth(s) {
  if (!s || s.every !== 'year') return [];
  const years = growthOver(s, yearEnds(s).full);
  return years.length ? years : growthOver(s, inOrder(s));
}
/** How the newest twelve months, when they are not a financial year, compare with the same twelve months a year before. Null when there is nothing to compare. */
export function latestTwelve(s) {
  const end = latest(s);
  if (!end || !isRolling(s, end.period)) return null;
  const start = s.points.find((p) => monthsApart(p.period, end.period) === 12);
  return start && start.value > 0 && end.value > 0 ? { to: end.period, rate: round((end.value / start.value - 1) * 100, 1) } : null;
}
function growthOver(s, pts) {
  for (let i = pts.length - 1; i >= 0; i--) {
    const end = pts[i];
    const over = (years) => {
      const start = pts.find((p) => monthsApart(p.period, end.period) === 12 * years);
      return start && start.value > 0 && end.value > 0 ? { years, rate: round(((end.value / start.value) ** (1 / years) - 1) * 100, 1), from: start.period, to: end.period, span: spanOf(s, end.period) } : null;
    };
    const out = [1, 3, 5].map(over).filter(Boolean);
    const between = out.some((x) => x.years > 1) ? null : over(4) || over(2);
    if (between) out.push(between);
    if (out.length) return out;
  }
  return [];
}

/** Why past growth cannot be worked out: "one" reading only, none whole years "apart", or a year at or below zero to grow from ("loss"). */
export function noGrowthWhy(s) {
  if (!s || s.points.length < 2) return 'one';
  const pts = inOrder(s);
  return pts.some((end) => [1, 2, 3, 4, 5].some((years) => pts.some((p) => monthsApart(p.period, end.period) === 12 * years))) ? 'loss' : 'apart';
}

// ---- Lines being watched ----------------------------------------------------------------

export const LINE_STATES = { clear: 'Clear', close: 'Close', crossed: 'Crossed', short: 'Not enough data' };
const RHYTHM = { year: ['year', 'years'], half: ['half-year', 'half-years'], quarter: ['quarter', 'quarters'], point: ['reading', 'readings'] };

/** The line in words: "below Rs 120 crore, two quarters in a row". */
export function lineWords(line, s, level = withUnit(line.level, s?.unit || '')) {
  const n = Math.max(1, line.runs || 1);
  return `${line.when} ${level}${n > 1 ? `, ${word(n)} ${RHYTHM[s?.every || 'point'][1]} in a row` : ''}`;
}

/**
 * Tests one line against the readings. The answer is one of four: clear, close, crossed, or
 * not enough data. A gap in the readings is never read as a pass: it is "not enough data".
 */
export function testLine(line, s, today = new Date()) {
  const need = Math.max(1, line.runs || 1);
  if (!s || !s.points.length) return { state: 'short', run: 0, need, latest: null, due: false, text: 'There are no readings yet, so it cannot be tested.' };
  // A run of years is counted in financial years. The latest twelve months overlap the last of them, so they are never one more year.
  const ends = yearEnds(s);
  const years = s.every === 'year' && ends.full.length ? ends.full : inOrder(s);
  const newest = inOrder(s).at(-1);
  const extra = s.every === 'year' && newest.period > years.at(-1).period ? newest : null; // twelve months that end after the last financial year
  // One reading is enough to cross a line that asks for one, and twelve months to any month are a year's worth.
  const pts = need === 1 && extra ? [...years, extra] : years;
  const step = EVERY[s.every];
  const hit = (v) => (line.when === 'below' ? v < line.level : v > line.level);
  const last = pts.at(-1);
  let run = 0;
  let stopped = 'end'; // why the count stopped: a reading on the safe side, a missing period, or no earlier readings
  for (let i = pts.length - 1; i >= 0 && run < need; i--) {
    if (i < pts.length - 1 && step && need > 1 && monthsApart(pts[i].period, pts[i + 1].period) !== step) { stopped = 'gap'; break; }
    if (!hit(pts[i].value)) { stopped = 'safe'; break; }
    run++;
  }
  const name = s.name.replace(/,\s*each (quarter|year|half-year|half)$/i, ''); // "Profit, each quarter" reads oddly mid-sentence
  const [got, level] = apart(last.value, line.level, s.unit);
  const when = (p) => `${s.every === 'point' && p.period.length > 7 ? 'on' : 'in'} ${spell(p.period, spanOf(s, p.period))}`;
  const was = `${name} was ${got} ${when(last)}`;
  const many = RHYTHM[s.every][1];
  const now = monthOf(today);
  // Results arrive a couple of months after a period ends. Past that, a newer reading should exist. A financial year is waited for even when the latest twelve months are in.
  const due = step > 0 && monthsApart(years.at(-1).period, now) > step + (s.every === 'year' ? 3 : 2);
  let state;
  let text;
  if (run >= need) { state = 'crossed'; text = `${was}: ${lineWords(line, s, level)} has happened.`; }
  else if (run > 0 && stopped === 'safe') { state = 'close'; text = `${was}, on the wrong side of the line. That is ${word(run)} of the ${word(need)} ${many} in a row it takes.`; }
  else if (run > 0) { state = 'short'; text = `${was}, on the wrong side of the line, but ${stopped === 'gap' ? 'a reading before it is missing' : `there ${run === 1 ? 'is' : 'are'} only ${word(run)} of the ${word(need)} readings it takes`}. It cannot be said yet whether the line is crossed.`; }
  else {
    const near = given(line.near) ? line.near : 10;
    const gap = Math.abs(last.value - line.level);
    state = line.level !== 0 && gap <= Math.abs(line.level) * near / 100 + 1e-9 ? 'close' : 'clear';
    text = state === 'close' ? `${was}, within ${pc(near)} of the line (${line.when} ${level}).` : `${was}. The line is ${line.when} ${level}.`;
  }
  // A run of years cannot count the latest twelve months, but what they show is said, and a line they are already past is not called clear.
  if (need > 1 && extra) {
    const [more] = apart(extra.value, line.level, s.unit);
    const past = hit(extra.value);
    text += ` In ${spell(extra.period, 'twelve')} it was ${more}${past ? ', on the wrong side of the line' : state === 'crossed' ? ', back on the other side' : ''}. That overlaps the last financial year, so it is not counted as one more year.`;
    if (past && state === 'clear') state = 'close';
  }
  if (due) text += ` No ${s.every === 'year' && extra ? 'full year' : 'reading'} since ${extra && s.every === 'year' ? spell(years.at(-1).period, 'year') : 'then'}: a newer one should be out.`;
  return { state, run, need, latest: { period: last.period, value: last.value }, due, text };
}

// ---- Profit against cash ----------------------------------------------------------------

/**
 * Follows one year's profit through to cash: what the business actually produced, what it had
 * to spend to keep going and grow, what was left, and where that went. Anything not in the
 * table is left out and named, never guessed.
 */
export function cashBridge(figs, period) {
  const errors = [];
  const profit = series(figs, 'profit');
  const ops = series(figs, 'cash-ops');
  if (!profit || !ops) return { errors: ['The numbers table needs "profit" and "cash-ops" (cash from running the business) for the same year. Add them with: numbers -'] };
  const both = ops.points.filter((p) => pointAt(profit, p.period)).map((p) => p.period).sort();
  const at = period ? both.find((p) => p === period.slice(0, 7)) : both.at(-1);
  if (!at) return { errors: [period ? `There is no year ${period} with both "profit" and "cash-ops".` : 'No single year has both "profit" and "cash-ops".'] };
  const unit = ops.unit;
  for (const id of ['profit', 'sales', 'capex', 'acquisitions', 'dividends', 'buybacks', 'debt-repaid', 'interest-paid', 'debt-raised', 'shares-issued', 'cash']) {
    const s = series(figs, id);
    if (s && s.unit !== unit) errors.push(`"${id}" is in "${s.unit}" but "cash-ops" is in "${unit}". Put them in the same unit.`);
  }
  if (errors.length) return { errors };
  const sources = new Set();
  let guessed = false;
  const wrong = [];
  const take = (id) => { const p = pointAt(series(figs, id), at); if (wrongSign(id, p)) wrong.push(id); if (!p || wrongSign(id, p)) return null; for (const s of p.source) sources.add(s); if (p.basis === 'estimate') guessed = true; return { value: p.value, source: p.source, basis: p.basis, note: p.note }; };
  const row = { profit: take('profit'), ops: take('cash-ops'), sales: take('sales'), capex: take('capex') };
  const uses = ['acquisitions', 'dividends', 'buybacks', 'debt-repaid', 'interest-paid'].map((id) => ({ id, name: KNOWN[id].name, ...take(id) })).filter((u) => given(u.value) && u.value !== 0);
  const raised = ['debt-raised', 'shares-issued'].map((id) => ({ id, name: KNOWN[id].name, ...take(id) })).filter((u) => given(u.value) && u.value !== 0);
  const gap = row.ops.value - row.profit.value;
  const left = row.capex ? row.ops.value - row.capex.value : null;
  const spent = uses.reduce((t, u) => t + u.value, 0);
  const got = raised.reduce((t, u) => t + u.value, 0);
  const kept = left === null ? null : left - spent + got;
  // If the cash on hand is known at both ends of the year, the sums can be checked against it.
  const cash = series(figs, 'cash');
  const end = cash ? pointAt(cash, at) : null;
  const start = cash ? inOrder(cash).filter((p) => monthsApart(p.period, at) === 12).at(-1) || null : null;
  const moved = end && start && !wrongSign('cash', end) && !wrongSign('cash', start) ? end.value - start.value : null;
  // Whether what is left over on this map is what the cash on hand actually did. The two are set against each other, not against
  // the size of the business: Rs 20 crore added and Rs 8 crore lost do not agree, however large the company.
  const slack = Math.max(0.05 * Math.max(Math.abs(kept ?? 0), Math.abs(moved ?? 0)), 0.005 * Math.abs(row.ops.value));
  const agrees = kept !== null && moved !== null && Math.abs(moved - kept) <= slack && (kept * moved >= 0 || Math.max(Math.abs(kept), Math.abs(moved)) <= slack);
  // Payouts with no reading at all for this year. A zero is a reading; nothing is not, and one with the wrong sign is named apart. Interest is only
  // missed where accounts show it apart from the cash the business produced, as Indian ones do: American ones have already taken it off.
  const apartInterest = /^(rs|inr|₹)/i.test(unit);
  const none = (id) => !pointAt(series(figs, id), at);
  const unrecorded = ['dividends', 'buybacks', 'debt-repaid', 'interest-paid', 'acquisitions'].filter((id) => none(id) && (id !== 'interest-paid' || apartInterest));
  const unraised = ['debt-raised', 'shares-issued'].filter(none);
  const missing = ['capex', 'dividends'].filter((id) => !pointAt(series(figs, id), at));
  const notes = [];
  const share = row.profit.value > 0 ? row.ops.value / row.profit.value : null;
  if (row.ops.value <= 0) notes.push('The business used up cash this year instead of producing it.');
  else if (share !== null && share < 0.7) notes.push(`Only ${Math.round(share * 100)} of every 100 of profit arrived as cash. The rest is still owed by customers, sitting in stock, or was never cash in the first place.`);
  else if (share !== null && share > 1.3) notes.push('More cash came in than the profit shows. The usual reasons are costs that are not paid in cash that year, such as wear and tear on things bought earlier or staff paid in shares, and customers who pay in advance.');
  if (left !== null && left < 0) notes.push('After what it spent on equipment and building products, the business had no cash left over: it needed outside money or its savings.');
  const paid = uses.filter((u) => ['dividends', 'buybacks'].includes(u.id)).reduce((t, u) => t + u.value, 0);
  if (left !== null && left > 0 && paid > left) notes.push('It paid shareholders more than the cash it had left over. The difference came from its savings, new borrowing or new shares.');
  return { errors, period: at, unit, ...row, gap, left, uses, raised, spent, got, kept, moved, agrees, unrecorded, unraised, unexplained: kept !== null && moved !== null ? moved - kept : null, missing, wrong, notes, sources: [...sources], guessed };
}

// ---- What today's price needs -----------------------------------------------------------

export const ASSUME = table({
  method: { name: 'How it is worked out', values: ['business', 'lender'] },
  return: { name: 'What an owner needs to earn each year', unit: '%', min: 3, max: 40 },
  years: { name: 'How many years of faster growth', unit: 'years', min: 1, max: 30 },
  after: { name: 'Growth each year after that', unit: '%', min: 0, max: 12 },
  margin: { name: 'Kept as profit from each 100 of sales', unit: 'of every 100', min: 0.5, max: 90, method: 'business' },
  tax: { name: 'Tax on that profit', unit: '%', min: 0, max: 60, method: 'business' },
  invest: { name: 'Put in for every 100 of new yearly sales', unit: 'per 100', min: 0, max: 400, method: 'business' },
  earns: { name: "Earned on each 100 of shareholders' funds", unit: 'of every 100', min: 1, max: 60, method: 'lender' },
  growth: { name: 'Growth to hold fixed when testing the others', unit: '%', min: -20, max: 60, optional: true }
});

const need = (a, method) => Object.keys(ASSUME).filter((k) => k !== 'method' && !ASSUME[k].optional && (!ASSUME[k].method || ASSUME[k].method === method));

/**
 * What the company is priced at today, in the same unit as its accounts. When the table has a share
 * price and a share count, their product is used throughout, so every per-share figure on the board
 * can be checked by multiplying. "market-value" is used only when they are not both there.
 */
function priced(figs, unit) {
  const errors = [];
  const { cur, scale } = moneyParts(unit);
  const mv = latest(series(figs, 'market-value'));
  const price = latest(series(figs, 'price'));
  const shares = latest(series(figs, 'shares'));
  if (mv && series(figs, 'market-value').unit !== unit) errors.push(`"market-value" is in "${series(figs, 'market-value').unit}" but the accounts are in "${unit}". Put it in the same unit.`);
  if (price && series(figs, 'price').unit !== cur) errors.push(`"price" should be in "${cur}" a share (the accounts are in "${unit}"). It is in "${series(figs, 'price').unit}".`);
  const su = series(figs, 'shares')?.unit || '';
  if (shares && su.replace(/\s*shares$/i, '').toLowerCase() !== scale.toLowerCase()) errors.push(`"shares" should be counted in ${scale || 'single shares'} (the accounts are in "${unit}"), so that price times shares comes out in "${unit}". It is in "${su}".`);
  if (!mv && !(price && shares)) errors.push('The numbers table needs what the company is priced at today: either "market-value", or both "price" (a share) and "shares" (how many there are). Open the source for it; do not back it out of another figure.');
  if (errors.length) return { errors };
  const fromShares = price && shares ? price.value * shares.value : null;
  const used = fromShares !== null ? [price, shares] : [mv];
  const value = fromShares !== null ? fromShares : mv.value;
  const warnings = mv && fromShares !== null && Math.abs(fromShares - mv.value) / mv.value > 0.03 ? [`"market-value" (${fmt(mv.value, unit)}) and price times shares (${fmt(fromShares, unit)}) differ by more than 3 in 100. The sums use price times shares. Check which is right.`] : [];
  // Without a share count, a share price only belongs beside the price of the whole company when both are from the same day.
  const quoted = price && (fromShares !== null || price.period === mv.period);
  return { errors, warnings, noShares: !!price && !shares, value, price: quoted ? price.value : null, shares: shares ? shares.value : null, date: fromShares !== null ? price.period : mv.period, counted: fromShares !== null, basis: used.some((x) => x.basis === 'estimate') ? 'estimate' : 'reported', sources: [...new Set(used.flatMap((x) => x.source))] };
}

/**
 * What the business is worth to all who fund it, under one set of assumptions, in two parts: the
 * years of faster growth, and everything after them. Fractions, not percentages.
 *
 * Money goes in when sales grow. When they shrink, nothing that was put in earlier is handed back:
 * a factory or a product that was built is not un-built because fewer people buy from it.
 */
function businessParts(sales, a) {
  let s = sales;
  let pv = 0;
  const putIn = (from, to) => Math.max(0, to - from) * a.invest;
  for (let y = 1; y <= a.years; y++) {
    const next = s * (1 + a.growth);
    pv += (next * a.margin * (1 - a.tax) - putIn(s, next)) / (1 + a.return) ** y;
    s = next;
  }
  const next = s * (1 + a.after);
  const after = (next * a.margin * (1 - a.tax) - putIn(s, next)) / (a.return - a.after);
  return { near: pv, later: after / (1 + a.return) ** a.years };
}

/**
 * The same for a lender, whose raw material is money itself: what shareholders can be paid while it
 * grows. Its profit follows what it earns on its funds. So a case that has it earning less on each 100
 * than it does today starts from less profit, in step, and one that has it earning more starts from more.
 *
 * The lender is followed through its own balance sheet. Its funds at the end of each year are that
 * year's profit divided by what it earns on each 100 of them, which is how "what it earns today" is
 * measured. Each year it holds back exactly what its funds must rise by and pays out the rest; when it
 * grows faster than it earns, that is money its owners put in. Done this way the sum moves one way
 * with growth at every rate: up when it earns enough to make growing worth while, down when it does not.
 */
function lenderParts(profit, a) {
  let e = profit * (a.earnsToday ? a.earns / a.earnsToday : 1); // the profit its funds make at this rate, before any growth
  let pv = 0;
  const paid = (from, to) => to - (to - from) / a.earns; // the year's profit, less the rise in its funds
  for (let y = 1; y <= a.years; y++) {
    const next = e * (1 + a.growth);
    pv += paid(e, next) / (1 + a.return) ** y;
    e = next;
  }
  const next = e * (1 + a.after);
  return { near: pv, later: (paid(e, next) / (a.return - a.after)) / (1 + a.return) ** a.years };
}
const partsOf = (method, latestYear, a) => (method === 'lender' ? lenderParts(latestYear, a) : businessParts(latestYear, a));
/** The assumptions as fractions, the way the two sums above take them. `earnsToday` is what a lender earns on its funds now, as a percentage. */
const fractions = (x, earnsToday = 0) => ({ return: x.return / 100, after: x.after / 100, years: Math.round(x.years), growth: given(x.growth) ? x.growth / 100 : null, margin: (x.margin || 0) / 100, tax: (x.tax || 0) / 100, invest: (x.invest || 0) / 100, earns: (x.earns || 0) / 100, earnsToday: earnsToday / 100 });

/** Each assumption nudged one modest step the unkind way, to find which one an answer leans on most. */
const NUDGES = {
  business: [['return', 1, 'an owner needed'], ['margin', -2, 'it kept'], ['tax', 5, 'tax took'], ['invest', 10, 'it had to put in'], ['after', -1, 'growth afterwards was'], ['years', -3, 'the faster growth lasted']],
  lender: [['return', 1, 'an owner needed'], ['earns', -2, 'it earned'], ['after', -1, 'growth afterwards was'], ['years', -3, 'the faster growth lasted']]
};
/** Growth for ever must be at least one point below what an owner needs. Rounded, so 7.2 beside 8.2 is exactly one. */
const tooClose = (after, needed) => round(needed - after, 6) < 1;
/** A modest step is never more than a quarter of what is kept or earned. So a thin margin is tested as well, and not wiped out by the test. */
const stepOf = (key, value, by) => (['margin', 'earns'].includes(key) ? Math.sign(by) * Math.min(Math.abs(by), Math.max(0.1, round(value / 4, 1))) : by);
const nudged = (from, key, by) => {
  const to = round(from[key] + stepOf(key, from[key], by), 2); // 16.4 less 2 is 14.4, not 14.399999999999999
  return to < ASSUME[key].min || to > ASSUME[key].max || (key === 'after' && tooClose(to, from.return)) || (key === 'return' && tooClose(from.after, to)) || (key === 'earns' && typeof from.after === 'number' && to <= from.after) ? null : to;
};

/** Finds where f crosses zero between lo and hi. Says so when it never does, instead of pinning the answer to an end. */
function solve(f, lo, hi) {
  const steps = 160;
  let a = lo;
  let fa = f(a);
  if (!Number.isFinite(fa)) return { none: 'unknown' };
  if (fa >= 0) return { none: 'low' }; // already enough at the lowest value tried
  for (let i = 1; i <= steps; i++) {
    const b = lo + ((hi - lo) * i) / steps;
    const fb = f(b);
    if (Number.isFinite(fb) && fb >= 0) {
      let x = a;
      let y = b;
      for (let k = 0; k < 50; k++) { const mid = (x + y) / 2; if (f(mid) >= 0) y = mid; else x = mid; }
      return { value: (x + y) / 2 };
    }
    a = b; fa = fb;
  }
  return { none: 'high' };
}

/**
 * How fast it must grow for a sum to reach a target, looked at across the whole range and never assumed
 * to rise all the way. Usually more growth is worth more, and one rate earns the price. But when new
 * sales cost more to build than they bring back, or a lender grows faster than it earns on its funds,
 * more growth is worth less. Then the price is earned only up to a rate, between two rates, or by none.
 *
 *   { value, shape: "rises" }           the lowest rate that earns it; faster earns more
 *   { value, atMost, shape: "band" }    earned between these two rates, and not above the second
 *   { atMost, shape: "falls" }          earned at this rate or slower, down to the slowest tried
 *   { none: "always" }                  earned at every rate tried
 *   { none: "never", best, edge }       earned at no rate; `best` is where the sum is highest, and what it is there;
 *                                       `edge` says when that is the slowest ("low") or fastest ("high") rate tried
 *
 * Rates are percentages to one decimal.
 */
function growthFor(value, target, lo = -0.2, hi = 0.6) {
  const steps = 160;
  const at = (i) => lo + ((hi - lo) * i) / steps;
  const f = Array.from({ length: steps + 1 }, (_, i) => value(at(i)) - target);
  if (f.some((x) => !Number.isFinite(x))) return { none: 'unknown' };
  const ok = f.map((x) => x >= 0);
  if (ok.every(Boolean)) return { none: 'always' };
  if (!ok.some(Boolean)) {
    const top = f.indexOf(Math.max(...f));
    // The sum can peak between two of the rates tried. Look closer there before saying that no rate earns the price.
    let x = at(Math.max(0, top - 1));
    let y = at(Math.min(steps, top + 1));
    const [bad1, bad2] = [x, y];
    for (let k = 0; k < 60; k++) { const p = x + (y - x) / 3; const q = y - (y - x) / 3; if (value(p) < value(q)) x = p; else y = q; }
    const peak = (x + y) / 2;
    if (value(peak) - target < 0) return { none: 'never', best: { growth: round(peak * 100, 1), value: value(peak) }, edge: top === 0 ? 'low' : top === steps ? 'high' : null };
    const edgeOf = (bad) => { let u = bad; let v = peak; for (let k = 0; k < 50; k++) { const mid = (u + v) / 2; if (value(mid) - target >= 0) v = mid; else u = mid; } return round(((u + v) / 2) * 100, 1); };
    return { value: edgeOf(bad1), atMost: edgeOf(bad2), shape: 'band' };
  }
  // Where it crosses between two neighbouring points, found to within a hair.
  const cross = (i) => { let x = at(i); let y = at(i + 1); for (let k = 0; k < 50; k++) { const mid = (x + y) / 2; if ((value(mid) - target >= 0) === ok[i]) x = mid; else y = mid; } return round(((x + y) / 2) * 100, 1); };
  const first = ok.indexOf(true);
  const stops = ok.indexOf(false, first); // the first rate above that at which it is no longer enough
  const out = {};
  if (first > 0) out.value = cross(first - 1);
  if (stops > 0) out.atMost = cross(stops - 1);
  return { ...out, shape: out.value === undefined ? 'falls' : out.atMost === undefined ? 'rises' : 'band' };
}

/**
 * What both sums below start from: the latest year, what the shares cost today, its cash and loans,
 * and the assumptions, all checked. Nothing is filled in: whatever is missing is named.
 *
 *   assume: { method, return, years, after, margin, tax, invest, growth }   percentages as written (12, not 0.12)
 */
function startFrom(figs, assume) {
  const errors = [];
  const method = assume?.method === 'lender' ? 'lender' : 'business';
  const base = series(figs, method === 'lender' ? 'profit' : 'sales');
  if (!base || !latest(base)) return { errors: [`The numbers table needs "${method === 'lender' ? 'profit' : 'sales'}" for the latest year. Add it with: numbers -`] };
  const unit = base.unit;
  const p = priced(figs, unit);
  errors.push(...p.errors);
  for (const k of need(assume, method)) {
    const v = assume?.[k];
    const spec = ASSUME[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) errors.push(`The assumption "${k}" is missing (${spec.name.toLowerCase()}). Nothing is assumed for you: set it, and say why.`);
    else if (v < spec.min || v > spec.max) errors.push(`"${k}" is ${v}; it must be between ${spec.min} and ${spec.max} (${spec.unit}). Write percentages as numbers: 12, not 0.12.`);
    else if (k === 'years' && !Number.isInteger(v)) errors.push(`"years" is ${v}; it must be a whole number of years.`);
  }
  if (given(assume?.growth) && (typeof assume.growth !== 'number' || assume.growth < ASSUME.growth.min || assume.growth > ASSUME.growth.max)) errors.push(`"growth" must be a number between ${ASSUME.growth.min} and ${ASSUME.growth.max}.`);
  if (typeof assume?.return === 'number' && typeof assume?.after === 'number' && tooClose(assume.after, assume.return)) errors.push(`"after" (${assume.after}) must be at least one point below "return" (${assume.return}). Nothing grows faster than owners need it to earn, for ever.`);
  if (method === 'lender' && typeof assume?.after === 'number' && typeof assume?.earns === 'number' && assume.after >= assume.earns) errors.push(`"after" (${assume.after}) must be below "earns" (${assume.earns}). A lender cannot grow for ever faster than it earns without asking its owners for more money.`);
  const end = latest(base);
  const sources = new Set([...list(end.source), ...list(p.sources)]);
  const lvl = (id) => { const pt = latest(series(figs, id)); if (wrongSign(id, pt)) errors.push(`${signRule(id).say(pt.value)} Put the right figure in with: numbers -`); if (pt) for (const s of pt.source) sources.add(s); return pt; };
  let cash = null;
  let debt = null;
  if (method === 'business') {
    for (const id of ['cash', 'debt', 'op-profit', 'profit']) { const s = series(figs, id); if (s && s.unit !== unit) errors.push(`"${id}" is in "${s.unit}" but "sales" is in "${unit}". Put them in the same unit.`); }
    cash = lvl('cash'); debt = lvl('debt');
    if (!cash || !debt) errors.push('The numbers table needs "cash" (cash and investments on hand) and "debt" (loans owed), so that the price of the shares can be turned into the price of the business. If it owes nothing, give "debt" as 0 with its source.');
  }
  // A lender's profit follows what it earns on its funds, so the sums need to know what that is today.
  let earnsToday = 0;
  let book = null;
  if (method === 'lender') {
    const funds = series(figs, 'book');
    const newest = latest(funds);
    if (funds && funds.unit !== unit) errors.push(`"book" is in "${funds.unit}" but "profit" is in "${unit}". Put them in the same unit.`);
    // The funds must be the ones that profit was made on: the balance sheet at the end of the same period, give or take a quarter.
    // The one on the very date wins; failing that the nearest, and of two as near, the one that had already been drawn up.
    const off = (x) => monthsApart(end.period, x.period);
    book = funds ? inOrder(funds).filter((x) => Math.abs(off(x)) <= 3).sort((x, y) => Math.abs(off(x)) - Math.abs(off(y)) || off(x) - off(y) || y.period.localeCompare(x.period))[0] || null : null;
    if (!newest || !(newest.value > 0)) errors.push('The numbers table needs "book" (shareholders\' funds) for a lender, above zero. What it earns on each 100 of its funds decides its profit in every case, so the sums cannot start without it.');
    else if (!book) errors.push(`"book" (shareholders' funds) is dated ${periodName(newest.period, 'point')}, but "profit" is for ${spell(end.period, spanOf(base, end.period))}. Give the funds as they stood at the end of that period, so that what it earns on them is like for like.`);
    else if (!(book.value > 0)) errors.push('"book" (shareholders\' funds) must be above zero for this way of working it out.');
    else { for (const s of book.source) sources.add(s); if (end.value > 0) earnsToday = (end.value / book.value) * 100; }
  }
  if (end.value <= 0) errors.push(`The latest "${base.id}" is not above zero, so growth from it means nothing. This way of working it out does not fit.`);
  return errors.length ? { errors } : { errors, method, unit, base, end, p, cash, debt, lvl, sources, earnsToday, book };
}

/**
 * Works backwards from today's price: under the assumptions given, how fast must it grow, how
 * much must it keep, and for how long, for the price to be earned. It does not say what the
 * shares are worth: a price can be met by many mixes of growth, profit and time, and this
 * shows one of them at a time, with every assumption in view.
 */
export function priceNeeds(figs, assume) {
  const start = startFrom(figs, assume);
  if (start.errors.length) return { errors: start.errors };
  const { errors, method, unit, base, end, p, cash, debt, lvl, sources } = start;
  const a = fractions(assume, start.earnsToday);
  // The shares are priced; the sums value the whole business. Loans are added and cash taken off to compare like with like.
  const target = method === 'business' ? p.value + debt.value - cash.value : p.value;
  const value = (g, o = {}) => { const x = partsOf(method, end.value, { ...a, growth: g, ...o }); return x.near + x.later; };
  const growthNeeded = (o) => growthFor((g) => value(g, o), target);
  const needs = { growth: growthNeeded({}) };
  if (a.growth !== null) {
    const key = method === 'business' ? 'margin' : 'earns';
    const r = solve((m) => value(a.growth, { [key]: m }) - target, 0.005, 0.9);
    needs[key] = r.value === undefined ? r : { value: round(r.value * 100, 1) };
    // "How long must the faster growth last" only means something when it is faster than what follows, and when lasting longer is worth more.
    if (a.growth <= a.after || value(a.growth, { years: 40 }) <= value(a.growth, { years: 1 })) needs.years = { none: 'worse' };
    else if (value(a.growth, { years: 0 }) >= target) needs.years = { none: 'already' };
    else {
      let yrs = null;
      for (let n = 1; n <= 40; n++) if (value(a.growth, { years: n }) >= target) { yrs = n; break; }
      needs.years = yrs === null ? { none: 'high' } : { value: yrs };
    }
  }
  // Why growing faster would not help, when it does not: said on the map so "no rate earns it" is never left unexplained.
  const drag = method === 'business'
    ? (a.invest > 0 && (a.margin * (1 - a.tax)) / a.invest < a.return ? { kind: 'costly', back: round((a.margin * (1 - a.tax)) * 100, 1), cost: assume.invest, rate: round(((a.margin * (1 - a.tax)) / a.invest) * 100, 1), return: assume.return } : null)
    : (a.earns * (1 + a.return) <= a.return ? { kind: 'thin', earns: assume.earns, return: assume.return } : null);
  // Which assumption moves the answer most: each is nudged one modest step the unkind way.
  const sens = [];
  if (needs.growth.value !== undefined) for (const [key, by, words] of NUDGES[method]) {
    const to = nudged(assume, key, by);
    if (to === null) continue;
    const r = growthNeeded({ [key]: key === 'years' ? to : to / 100 });
    sens.push({ key, words, from: assume[key], to, unit: ASSUME[key].unit, growth: r.value ?? null, need: r, move: r.value === undefined ? Infinity : round(r.value - needs.growth.value, 1) });
  }
  sens.sort((x, y) => Math.abs(y.move) - Math.abs(x.move));

  // What it keeps today is read from one period for both figures: the one the sums start from when profit from running the
  // business is there for it, else the newest that has both. The box says which.
  const ops = method === 'business' ? series(figs, 'op-profit') : null;
  const sold = ops ? inOrder(base).filter((x) => pointAt(ops, x.period)).at(-1) || null : null;
  const op = sold ? pointAt(ops, sold.period) : null;
  const profit = lvl('profit');
  const book = method === 'lender' ? start.book : null;
  // Where today's level comes from: an estimate that feeds it makes it an estimate too.
  const pair = method === 'business' ? op : book;
  const beside = method === 'business' ? sold : end;
  const from = pair ? { basis: [pair.basis, beside.basis].includes('estimate') ? 'estimate' : 'reported', source: [...new Set([...list(pair.source), ...list(beside.source)])] } : null;
  const history = series(figs, 'multiple');
  const past = history ? inOrder(history).map((x) => x.value).sort((x, y) => x - y) : [];
  if (history) for (const x of history.points) for (const s of x.source) sources.add(s);
  return {
    errors, warnings: p.noShares ? [...p.warnings, 'The numbers table has a "price" (a share) but not "shares" (how many there are), so the sums use "market-value". Add "shares" and they can be checked one share at a time.'] : p.warnings, method, unit, period: end.period, span: spanOf(base, end.period), priceDate: p.date, priceBasis: p.basis, counted: p.counted, price: p.price, shares: p.shares, marketValue: p.value,
    cash: cash ? cash.value : null, debt: debt ? debt.value : null, target, base: end.value, drag,
    // An estimate anywhere under the price of the business makes that an estimate too.
    targetBasis: [p.basis, cash?.basis, debt?.basis].includes('estimate') ? 'estimate' : 'worked',
    // The growth it needs rests on the price, the cash and loans, and the year the sums start from. An estimate in any of them makes it one.
    cashDate: cash ? cash.period : null, debtDate: debt ? debt.period : null,
    needBasis: [p.basis, method === 'business' ? cash?.basis : null, method === 'business' ? debt?.basis : null, end.basis, book?.basis].includes('estimate') ? 'estimate' : 'worked',
    // For a lender the sums start from what its funds make at the assumed rate, which is the reported profit only when that rate is today's.
    start: method === 'lender' ? { profit: end.value * (start.earnsToday ? assume.earns / start.earnsToday : 1), reported: end.value, funds: book.value, fundsDate: book.period } : null,
    today: {
      margin: op && sold.value ? round((op.value / sold.value) * 100, 1) : null, marginPeriod: sold ? sold.period : null, marginSpan: sold ? spanOf(base, sold.period) : null,
      earns: book && book.value > 0 ? round((end.value / book.value) * 100, 1) : null,
      growth: pastGrowth(base), noGrowth: noGrowthWhy(base), from,
      multiple: profit && profit.value > 0 ? round(p.value / profit.value, 1) : null, multipleBasis: [p.basis, profit?.basis].includes('estimate') ? 'estimate' : 'worked', profitPeriod: profit ? profit.period : null, profitSpan: profit ? spanOf(series(figs, 'profit'), profit.period) : null,
      past: past.length >= 3 ? { low: past[0], high: past.at(-1), middle: past.length % 2 ? past[(past.length - 1) / 2] : round((past[past.length / 2 - 1] + past[past.length / 2]) / 2, 1), years: past.length } : null
    },
    assume: { ...assume, method }, needs, sens, sources: [...sources]
  };
}

// ---- What a share could be worth, in three cases ------------------------------------------

/** The three cases, always all three: one number alone would claim to know the future. */
export const CASES = table({
  careful: { name: 'Careful', what: 'It goes slower or harder than most people hope.' },
  middle: { name: 'Middle', what: 'It goes about as well as the record so far would suggest.' },
  hopeful: { name: 'Hopeful', what: 'Most of what it is trying works.' }
});
/**
 * What a case may change: how the business does. What an owner needs to earn each year is not on
 * the list. It is about the owner, so it is the same in all three.
 */
export const CASE_KEYS = ['growth', 'years', 'after', 'margin', 'tax', 'invest', 'earns'];
/** Three figures are as many as an estimate like this can honestly carry. */
const about = (v) => Number(v.toPrecision(3));

/**
 * Runs the price map's own sum forwards: if the business does this, what is it worth today, and
 * what does that leave for each share once its loans are taken off and its cash is added. Each case
 * starts from the price map's assumptions and changes only what it names.
 *
 *   cases: { careful: { growth: 5, margin: 13 }, middle: { growth: 9 }, hopeful: { growth: 13 } }
 *
 * Every figure given back is rounded first and compared second, so the numbers on the map agree
 * with each other when someone checks them by hand.
 */
export function valueCases(figs, assume, cases) {
  const start = startFrom(figs, assume);
  if (start.errors.length) return { errors: start.errors };
  const { method, unit, base, end, p, cash, debt, sources } = start;
  const errors = [];
  const lender = method === 'lender';
  const { cur } = moneyParts(unit);
  // A figure per share needs both the price of one and how many there are. Without them the range is for all the shares together.
  const perShare = p.price !== null && p.shares !== null && p.shares > 0;
  const cost = perShare ? p.price : p.value;
  const work = (all) => {
    const parts = partsOf(method, end.value, fractions(all, start.earnsToday));
    const business = parts.near + parts.later;
    const owners = lender ? business : business - debt.value + cash.value;
    const nothing = !(owners > 0); // nothing is left for shareholders: the loans come to more than the business and its cash, or the business itself comes to nothing
    const shown = nothing ? 0 : about(perShare ? owners / p.shares : owners);
    const why = !nothing ? '' : lender || business + cash.value <= 0 ? 'business' : 'loans';
    // How much of it is earned after the years of faster growth. It can be more than all of it, when the early years take money in and give none back.
    return { business, owners, nothing, why, shown, near: parts.near, later: parts.later, room: nothing ? null : round(((shown - cost) / shown) * 100, 1), far: business > 0 ? Math.round((parts.later / business) * 100) : null, startProfit: lender ? end.value * (start.earnsToday ? all.earns / start.earnsToday : 1) : null };
  };
  const rows = [];
  for (const [key, c] of Object.entries(CASES)) {
    const set = cases?.[key];
    if (!set || typeof set !== 'object') { errors.push(`The ${key} case is missing. All three are needed (careful, middle, hopeful): one number alone would claim to know the future.`); continue; }
    if (!given(set.growth)) errors.push(`${key}: "growth" is missing: how fast ${base.id === 'profit' ? 'profit' : 'sales'} grow each year in this case, as a number (9, not 0.09).`);
    for (const [k, v] of Object.entries(set)) {
      const spec = ASSUME[k];
      if (k === 'return') errors.push(`${key}: "return" is what an owner needs to earn. It is about the owner, not the business, so it is the same in all three cases. Change it with: price -`);
      else if (!CASE_KEYS.includes(k) || (spec.method && spec.method !== method)) errors.push(`${key}: "${k}" is not something a case can change. For this company they are: ${CASE_KEYS.filter((x) => !ASSUME[x].method || ASSUME[x].method === method).join(', ')}.`);
      else if (typeof v !== 'number' || !Number.isFinite(v)) errors.push(`${key}: "${k}" must be a plain number. Write percentages as 9, not 0.09.`);
      else if (v < spec.min || v > spec.max) errors.push(`${key}: "${k}" is ${v}; it must be between ${spec.min} and ${spec.max} (${spec.unit}).`);
      else if (k === 'years' && !Number.isInteger(v)) errors.push(`${key}: "years" is ${v}; it must be a whole number of years.`);
    }
    const all = { ...assume, ...set };
    if (typeof all.after === 'number' && tooClose(all.after, all.return)) errors.push(`${key}: "after" (${all.after}) must be at least one point below "return" (${all.return}). Nothing grows faster than owners need it to earn, for ever.`);
    if (lender && typeof all.after === 'number' && all.after >= all.earns) errors.push(`${key}: "after" (${all.after}) must be below "earns" (${all.earns}). A lender cannot grow for ever faster than it earns without asking its owners for more money.`);
    rows.push({ key, name: c.name, what: c.what, set, all });
  }
  if (errors.length) return { errors };
  for (const r of rows) Object.assign(r, work(r.all));
  const [careful, middle, hopeful] = rows;
  // When a case that only grows slower comes out higher, nothing in it is "kinder": under these assumptions growth itself costs more than it brings back.
  const dragOn = (r) => {
    if (work({ ...r.all, growth: r.all.growth + 1 }).business >= r.business) return '';
    if (lender) return `it earns ${r.all.earns} on each 100 of its funds, too little beside the ${r.all.return}% an owner needs for growing to add anything`;
    const back = r.all.margin * (1 - r.all.tax / 100);
    return `each 100 put into growing brings back about ${per((back / r.all.invest) * 100)} a year after tax (100 of new yearly sales costs ${r.all.invest} to build and brings back ${per(back)}), less than the ${r.all.return} an owner needs on each 100`;
  };
  for (const [a, b] of [[careful, middle], [middle, hopeful]]) if (a.owners > b.owners) {
    const why = b.set.growth > a.set.growth ? dragOn(b) : '';
    errors.push(why
      ? `The ${a.key} case comes out above the ${b.key} one, although it grows slower. Under these assumptions growing faster makes it worth less: ${why}. So these cases cannot differ in growth alone. Make the ${a.key} case worse in what it ${lender ? 'earns' : 'keeps or must put in'}, or look again at ${lender ? '"earns" and "return"' : '"invest", "margin" and "return"'} on the price map.`
      : `The ${a.key} case comes out above the ${b.key} one. Check both: something in the ${a.key} case is kinder than in the ${b.key} one.`);
  }
  if (errors.length) return { errors };

  const warnings = [...p.warnings];
  const grew = pastGrowth(base);
  const past = [...grew].reverse()[0] || null; // the longest stretch there is
  const stretch = past && `${past.years === 1 ? 'year' : `${past.years} years`} to ${periodName(past.to, 'point')}`;
  const going = (g) => (g < 0 ? `shrinking ${-g}% a year` : g === 0 ? 'staying level' : `growing ${g}% a year`);
  const did = past && (past.rate < 0 ? `fell ${pc(-past.rate)} a year` : past.rate === 0 ? 'stayed level' : `managed ${pc(past.rate)} a year`);
  if (past && middle.set.growth > past.rate) warnings.push(`The middle case has it ${going(middle.set.growth)}. Over the ${stretch} it ${did}. Say in its reason what changes, or lower it.`);
  if (past && careful.set.growth >= past.rate) warnings.push(`The careful case has it ${going(careful.set.growth)}, no slower than the record: over the ${stretch} it ${did}. Careful should mean slower than that.`);
  // "after" cannot go below 0, so a case that already ends level has nothing left to change.
  // Only where growth is worth having: when it costs more than it brings back, growing faster later lowers the answer and flatters nothing.
  for (const r of rows) if (r.set.growth < r.all.after && r.all.after > 0 && work({ ...r.all, after: Math.max(0, Math.min(r.all.after, r.set.growth)) }).business < r.business) warnings.push(`The ${r.key} case ${r.set.growth < 0 ? `shrinks ${-r.set.growth}% a year` : r.set.growth === 0 ? 'stays level' : `grows ${r.set.growth}% a year`} at first and then grows ${r.all.after}% a year for ever. Growth that speeds up later flatters the answer: set "after" to ${r.set.growth > 0 ? `${r.set.growth} or less` : '0'} in this case.`);
  if (!careful.nothing && hopeful.shown < careful.shown * 1.2) warnings.push('The careful and hopeful cases come out almost the same. That claims more certainty than anyone has. Make them really different, or say why the range is this narrow.');
  if (!perShare) warnings.push('The numbers table does not have both "price" (a share) and "shares" (how many there are), so the range is for all the shares together and not for one.');

  // Which assumption the middle case leans on most. Growth is nudged too: here it is an input, not the answer.
  const sens = [];
  if (!middle.nothing) for (const [key, by, words] of [['growth', -2, `${lender ? 'profit' : 'sales'} grew`], ...NUDGES[method]]) {
    const to = nudged(middle.all, key, by);
    if (to === null || (lender && key === 'earns' && to <= middle.all.after)) continue;
    const r = work({ ...middle.all, [key]: to });
    if (r.shown !== middle.shown) sens.push({ key, words, from: middle.all[key], to, unit: ASSUME[key].unit, shown: r.shown, nothing: r.nothing, move: round(((r.shown - middle.shown) / middle.shown) * 100, 1) });
  }
  sens.sort((x, y) => Math.abs(y.move) - Math.abs(x.move));
  // Where today's price falls among the three.
  // The price is set beside each case as the map shows the two: a gap too small to show is called the same, here and in every box.
  const side = (c) => (c.nothing ? 1 : c.room === 0 ? 0 : cost < c.shown ? -1 : 1);
  const place = side(careful) < 0 ? 'below' : side(careful) === 0 ? 'careful' : side(middle) < 0 ? 'lower' : side(middle) === 0 ? 'middle' : side(hopeful) < 0 ? 'upper' : side(hopeful) === 0 ? 'hopeful' : 'above';
  // What an owner needs to earn is the same in every case, so the range leaves it out. One point either way on the middle case shows how much rides on it.
  const turn = (by) => { const to = round(middle.all.return + by, 2); return to < ASSUME.return.min || to > ASSUME.return.max || tooClose(middle.all.after, to) ? null : { return: to, ...work({ ...middle.all, return: to }) }; };
  const swing = middle.nothing ? null : { more: turn(1), less: turn(-1) };
  return {
    errors, warnings, method, unit, cur, perShare, period: end.period, span: spanOf(base, end.period), reported: end.value, priceDate: p.date, priceBasis: p.basis, counted: p.counted, price: p.price, shares: p.shares, marketValue: p.value, cost,
    // What a case comes to rests on the year it starts from, the cash and loans, and the share count. An estimate in any of them makes it one.
    basis: [perShare ? p.basis : null, method === 'business' ? cash?.basis : null, method === 'business' ? debt?.basis : null, end.basis, start.book?.basis].includes('estimate') ? 'estimate' : 'worked',
    cash: cash ? cash.value : null, debt: debt ? debt.value : null, cashDate: cash ? cash.period : null, debtDate: debt ? debt.period : null, cases: rows, sens, swing, place, growth: grew, earnsToday: start.earnsToday, assume: { ...assume, method }, sources: [...sources]
  };
}

/** Where the company sits among its rivals on one measure, with each rival's growth beside it: a lower multiple alone proves nothing. */
export function amongPeers(own, peers) {
  const rows = list(peers).filter((x) => typeof x.multiple === 'number' && x.multiple > 0);
  if (!rows.length || own === null) return null;
  const vals = rows.map((x) => x.multiple).sort((a, b) => a - b);
  return { low: vals[0], high: vals.at(-1), middle: vals.length % 2 ? vals[(vals.length - 1) / 2] : round((vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2, 1), cheaperThan: rows.filter((x) => x.multiple > own).length, of: rows.length, rows };
}

// ---- When debt falls due ----------------------------------------------------------------

/**
 * Sets what must be repaid, date by date, against what it could be repaid with: cash on hand
 * first, then cash the business produces (at last year's rate, which is an assumption and is
 * said to be one), then bank lines it has but has not used. What is left needs new borrowing.
 *
 *   debt: { unit, asOf: "2026-03", source: [...], lines: 500, due: [{ by: "2027-03", amount: 250, what: "Bank loans" }] }
 */
export function debtCover(debt, figs) {
  const errors = [];
  const d = debt && typeof debt === 'object' ? debt : {};
  const unit = str(d.unit);
  if (!isMoneyUnit(unit)) errors.push('"unit" is missing: the money unit of the amounts, for example "Rs crore".');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(str(d.asOf))) errors.push('"asOf" is needed: the month the balance sheet is dated, as YYYY-MM.');
  const due = list(d.due);
  if (!due.length) errors.push('"due" is empty. List what must be repaid and by when: [{ "by": "2027-03", "amount": 250, "what": "Bank loans" }]. If the company has no loans, there is no debt map to draw.');
  for (const [i, x] of due.entries()) {
    if (!x || !/^\d{4}-(0[1-9]|1[0-2])$/.test(str(x.by))) errors.push(`due[${i}]: "by" must be the month it must be repaid by, as YYYY-MM.`);
    else if (!errors.length && monthsApart(d.asOf, x.by) < 0) errors.push(`due[${i}]: ${x.by} is before the balance sheet date ${d.asOf}.`);
    if (!x || typeof x.amount !== 'number' || !(x.amount > 0)) errors.push(`due[${i}]: "amount" must be a number above 0.`);
    if (x && str(x.what).length > 38) errors.push(`due[${i}]: "what" is ${str(x.what).length} characters; keep it to 38 or fewer.`);
  }
  if (due.length > 6) errors.push(`${due.length} dates is too many to read. Keep the nearest five and put everything later into one last entry.`);
  if (given(d.lines) && !(typeof d.lines === 'number' && d.lines >= 0)) errors.push('"lines" must be a number: bank lines it has agreed but not used.');
  if (!list(d.source).length) errors.push('"source" is missing: the document the repayment dates come from (usually the notes to the annual accounts).');
  // What is owed with no single date to repay it by, such as lease debts. It is not set against cash, but it is not left out of what the company owes.
  const other = given(d.other) ? d.other : null;
  if (other && (typeof other !== 'object' || typeof other.amount !== 'number' || !(other.amount > 0))) errors.push('"other" must be { "amount": a number above 0, "what": "Lease debts" }: what it owes that has no single repayment date.');
  else if (other && (str(other.what).length < 3 || str(other.what).length > 38)) errors.push('other: say "what" it is in 3 to 38 characters, for example "Lease debts".');
  for (const id of ['cash', 'cash-ops', 'capex', 'interest-paid']) { const s = series(figs, id); if (s && unit && s.unit !== unit) errors.push(`"${id}" in the numbers table is in "${s.unit}" but the debt is in "${unit}". Put them in the same unit.`); }
  // The cash must be the cash on that balance sheet. An older figure set against today's loans would be comparing two different days.
  const cash = /^\d{4}-\d{2}$/.test(str(d.asOf)) ? pointAt(series(figs, 'cash'), d.asOf) : null;
  const older = levelAt(series(figs, 'cash'), str(d.asOf) || '9999-12');
  if (!cash) errors.push(`The numbers table needs "cash" (cash and investments on hand) at the balance sheet date${/^\d{4}-\d{2}$/.test(str(d.asOf)) ? `, ${periodName(d.asOf, 'point')}` : ''}.${older ? ` The newest reading before it is from ${periodName(older.period, 'point')}: add the one for the balance sheet date.` : ''}`);
  if (errors.length) return { errors };
  const ops = latest(series(figs, 'cash-ops'));
  const wrong = [];
  const right = (id) => { const p = ops ? pointAt(series(figs, id), ops.period) : null; if (wrongSign(id, p)) { wrong.push(id); return null; } return p; };
  const capex = right('capex');
  const interest = right('interest-paid');
  // What the business has to spare each year, after its own spending and the interest it paid where the accounts show that apart.
  // Below zero it is using cash up, and that is counted against the cash on hand as time passes: a business burning cash cannot also repay from it.
  const yearly = ops ? ops.value - (capex ? capex.value : 0) - (interest ? interest.value : 0) : null;
  const lines = d.lines || 0;
  let owed = 0;
  const rows = [...due].sort((a, b) => a.by.localeCompare(b.by)).map((x) => {
    owed = round(owed + x.amount, 6); // 1.1 and 2.2 come to 3.3, not to a hair more
    const months = monthsApart(d.asOf, x.by);
    const made = yearly === null ? 0 : (yearly * months) / 12;
    const onHand = cash.value + Math.min(0, made); // what is left of today's cash by then
    const cover = owed <= onHand ? 'cash' : made > 0 && owed <= cash.value + made ? 'business' : owed <= onHand + Math.max(0, made) + lines ? 'lines' : yearly === null ? 'unknown' : 'new'; // without what the business produces, nobody can say that it is not enough
    return { by: x.by, amount: x.amount, what: str(x.what), owedByThen: owed, months, made: round(made, 1), onHand: round(onHand, 1), cover };
  });
  const sources = new Set([...list(d.source), ...cash.source, ...(ops ? ops.source : []), ...(capex ? capex.source : []), ...(interest ? interest.source : [])]);
  return { errors, unit, asOf: d.asOf, other: other ? { amount: other.amount, what: str(other.what) } : null, interest: interest ? interest.value : null, total: owed, cash: cash.value, cashAt: cash.period, cashSource: cash.source, cashBasis: cash.basis === 'estimate' ? 'estimate' : 'reported', yearly, yearlyPeriod: ops ? ops.period : null, capexMissing: !!ops && !capex, wrong, burning: yearly !== null && yearly < 0, lines, rows, pinch: rows.find((r) => r.cover !== 'cash') || null, sources: [...sources] };
}
