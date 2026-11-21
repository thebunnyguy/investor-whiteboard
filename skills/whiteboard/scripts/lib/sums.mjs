// The whiteboard's own arithmetic. Every sum the board shows is done here, in plain code that
// the tests can run, never in the assistant's head: the numbers table, the lines being watched,
// profit against cash, what today's price needs, and when debt falls due.
//
// Nothing here says what a share is worth or what to do about it. It says what follows from
// the figures and from assumptions that are always shown beside the answer.
import { STRONG_SOURCES, checkSources, given, hostType, isId, list, str } from './model.mjs';

/** How many months one reading of a series covers. A "point" is a level on a date (cash, a share price). */
export const EVERY = { year: 12, half: 6, quarter: 3, point: 0 };

/**
 * The series the sums look for by name. Any other id is welcome too (a watch-point can test
 * anything), but these must mean exactly this, in these units, for the sums to be right.
 */
export const KNOWN = {
  sales: { name: 'Sales', every: 'year', kind: 'money' },
  'op-profit': { name: 'Profit from running the business', every: 'year', kind: 'money', what: 'after wear and tear, before interest and tax' },
  profit: { name: 'Profit after tax', every: 'year', kind: 'money' },
  'cash-ops': { name: 'Cash from running the business', every: 'year', kind: 'money', what: 'cash from operations, after tax paid' },
  capex: { name: 'Spent on equipment and building products', every: 'year', kind: 'money', what: 'include development costs booked as an asset' },
  acquisitions: { name: 'Spent buying other businesses', every: 'year', kind: 'money' },
  dividends: { name: 'Paid out as dividends', every: 'year', kind: 'money' },
  buybacks: { name: 'Spent buying back its own shares', every: 'year', kind: 'money' },
  'debt-repaid': { name: 'Loans repaid', every: 'year', kind: 'money' },
  'debt-raised': { name: 'New loans taken', every: 'year', kind: 'money' },
  'shares-issued': { name: 'Raised by selling new shares', every: 'year', kind: 'money' },
  cash: { name: 'Cash and investments on hand', every: 'point', kind: 'money' },
  debt: { name: 'Loans owed', every: 'point', kind: 'money' },
  book: { name: "Shareholders' funds", every: 'point', kind: 'money', what: 'what belongs to shareholders on the balance sheet' },
  'market-value': { name: 'Price of the whole company', every: 'point', kind: 'money', what: 'share price times number of shares' },
  price: { name: 'Share price', every: 'point', kind: 'price' },
  shares: { name: 'Number of shares', every: 'point', kind: 'shares' },
  multiple: { name: 'Price as a multiple of yearly profit', every: 'year', kind: 'ratio', what: 'one reading a year, to compare today with its own past' }
};

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SCALES = ['thousand', 'lakh', 'crore', 'million', 'billion', 'trillion', 'mn', 'bn'];
const monthNo = (p) => Number(p.slice(0, 4)) * 12 + Number(p.slice(5, 7)) - 1;
export const monthsApart = (a, b) => monthNo(b) - monthNo(a);
const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;

// ---- Saying numbers plainly -------------------------------------------------------------

/** A number as a person would write it: no false precision, thousands separated the way the currency's readers expect. */
export function fmt(n, unit = '') {
  const a = Math.abs(n);
  const d = a >= 100 ? 0 : a >= 10 ? 1 : 2;
  return round(a, d).toLocaleString(/^(Rs|₹|INR)/i.test(unit) ? 'en-IN' : 'en-US', { maximumFractionDigits: d });
}
const moneyParts = (unit) => { const [cur, ...rest] = str(unit).split(/\s+/); return { cur, scale: rest.join(' ') }; };
export const isMoneyUnit = (unit) => { const { cur, scale } = moneyParts(unit); return !!cur && !/^\d/.test(cur) && (SCALES.includes(scale.toLowerCase()) || (!scale && /^(Rs|₹|\$|€|£|¥|[A-Z]{3})$/.test(cur))); };

/** A value with its unit: "Rs 3,043 crore", "$4.2 billion", "14%", "52 of every 100", "111 days". */
export function withUnit(v, unit) {
  const u = str(unit);
  const minus = v < 0 ? 'minus ' : '';
  if (isMoneyUnit(u)) { const { cur, scale } = moneyParts(u); return `${minus}${cur}${/^[A-Za-z]/.test(cur) ? ' ' : ''}${fmt(v, u)}${scale ? ` ${scale}` : ''}`; }
  if (u === '%') return `${minus}${pc(Math.abs(v))}`;
  return `${minus}${fmt(v)}${u ? ` ${u}` : ''}`;
}
/** A share "of every 100": one decimal while it is small, none once it is not. */
export const per = (x) => String(round(x, Math.abs(x) < 100 ? 1 : 0));
/** A percentage: one decimal while it is small, none once it is not. */
export const pc = (x) => `${Math.abs(x) < 10 ? round(x, 1) : Math.round(x)}%`;

/** A period in words: "year to Mar 2026", "Jul-Sep 2026", "20 Nov 2026". */
export function periodName(period, every) {
  const y = period.slice(0, 4);
  const m = Number(period.slice(5, 7)) - 1;
  if (every === 'point') return period.length > 7 ? `${Number(period.slice(8, 10))} ${MONTHS[m]} ${y}` : `${MONTHS[m]} ${y}`;
  if (every === 'year') return `year to ${MONTHS[m]} ${y}`;
  const start = ((m - (EVERY[every] - 1)) % 12 + 12) % 12;
  const head = start > m ? `${MONTHS[start]} ${Number(y) - 1}` : MONTHS[start];
  return every === 'half' ? `six months to ${MONTHS[m]} ${y}` : `${head}-${MONTHS[m]} ${y}`;
}

// ---- The numbers table ------------------------------------------------------------------

export const series = (figs, id) => list(figs).find((f) => f.id === id) || null;
const inOrder = (s) => [...s.points].sort((a, b) => a.period.localeCompare(b.period));
export const latest = (s) => (s && s.points.length ? inOrder(s).at(-1) : null);
const pointAt = (s, period) => (s ? s.points.find((p) => p.period.slice(0, 7) === period.slice(0, 7)) || null : null);
/** The newest level on or before a date: the cash on hand when a year ended, say. */
const levelAt = (s, period) => (s ? inOrder(s).filter((p) => p.period.slice(0, 7) <= period.slice(0, 7)).at(-1) || null : null);

/**
 * Checks numbers before they go into the table. Each series says what it is, its unit and how
 * often it is reported; each reading says which period it is for and where it comes from.
 *
 *   { sources: [new documents],
 *     figures: [{ id, name, unit, every: "year|half|quarter|point",
 *                 points: [{ period: "2026-03", value: 3042.97, source: ["ar26"], basis: "reported|estimate", note }] }] }
 */
export function checkNumbers(input, board) {
  const errors = [];
  const warnings = [];
  const d = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const src = checkSources(d.sources, board.sources);
  errors.push(...src.errors);
  warnings.push(...src.warnings);
  const typeOf = new Map(list(board.sources).map((s) => [s.id, s.type || '']));
  for (const s of list(d.sources)) if (s && isId(s.id)) typeOf.set(s.id, given(s.type) ? s.type : hostType(str(s.url)));
  const figs = list(d.figures);
  if (!figs.length) errors.push('"figures" is empty. Give at least one series: { "id": "sales", "unit": "Rs crore", "every": "year", "points": [{ "period": "2026-03", "value": 3043, "source": ["ar26"] }] }.');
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
    if (!str(f.name) && !old && !known) errors.push(`${at}: "name" is missing: what this number is, in plain words ("Profit before tax, each quarter").`);
    else if (str(f.name).length > 60) errors.push(`${at}: "name" is ${str(f.name).length} characters; keep it to 60 or fewer.`);
    const points = list(f.points);
    if (!points.length) errors.push(`${at}: "points" is empty. Give at least one reading.`);
    const periods = new Set();
    for (const [j, p] of points.entries()) {
      const pat = `${at} points[${j}]`;
      if (!p || typeof p !== 'object') { errors.push(`${pat}: must be an object.`); continue; }
      if (!PERIOD.test(str(p.period))) { errors.push(`${pat}: "period" must be the month the period ended, as YYYY-MM (or YYYY-MM-DD for a level on a date). Got ${JSON.stringify(p.period)}.`); continue; }
      const key = every === 'point' ? p.period : p.period.slice(0, 7);
      if (periods.has(key)) errors.push(`${pat}: ${key} is given twice.`);
      periods.add(key);
      if (typeof p.value !== 'number' || !Number.isFinite(p.value)) errors.push(`${pat}: "value" must be a plain number, with no unit or commas (the unit is on the series). Got ${JSON.stringify(p.value)}.`);
      const cited = list(p.source);
      for (const s of cited) if (!typeOf.has(s)) errors.push(`${pat}: source "${s}" isn't on the board. Add it under "sources" here, or cite one a map already defined.`);
      if (given(p.basis) && !['reported', 'estimate'].includes(p.basis)) errors.push(`${pat}: "basis" is "reported" (it is in a document) or "estimate" (your own working).`);
      if (!cited.length && p.basis !== 'estimate') errors.push(`${pat}: no "source". Cite the document it is in, or set "basis" to "estimate" and say how you worked it out in "note".`);
      if (p.basis === 'estimate' && str(p.note).length < 10) errors.push(`${pat}: an estimate needs a "note" saying how it was worked out.`);
      if (cited.length && p.basis !== 'estimate' && ['money', 'price', 'shares'].includes(known?.kind) && cited.every((s) => !STRONG_SOURCES.includes(typeOf.get(s)))) errors.push(`${pat}: this figure rests only on news. Cite the company's own filing or results, the exchange, or a data site that copies them.`);
      if (str(p.note).length > 200) errors.push(`${pat}: "note" is ${str(p.note).length} characters; keep it to 200 or fewer.`);
    }
  }
  return { errors, warnings };
}

/** Puts checked numbers into the table. A reading that changes keeps what it said before. Returns what is new and what moved. */
export function mergeNumbers(figures, input, now = new Date().toISOString()) {
  const out = list(figures).map((f) => ({ ...f, points: f.points.map((p) => ({ ...p })) }));
  const changes = [];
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
  return { figures: out, changes };
}

/** How fast a yearly series has grown: over the last year, three years and five, where the readings exist. */
export function pastGrowth(s) {
  const end = latest(s);
  if (!end || s.every !== 'year') return [];
  const out = [];
  for (const years of [1, 3, 5]) {
    const start = s.points.find((p) => monthsApart(p.period, end.period) === 12 * years);
    if (start && start.value > 0 && end.value > 0) out.push({ years, rate: round(((end.value / start.value) ** (1 / years) - 1) * 100, 1), from: start.period, to: end.period });
  }
  return out;
}

// ---- Lines being watched ----------------------------------------------------------------

export const LINE_STATES = { clear: 'Clear', close: 'Close', crossed: 'Crossed', short: 'Not enough data' };
const RHYTHM = { year: ['year', 'years'], half: ['half-year', 'half-years'], quarter: ['quarter', 'quarters'], point: ['reading', 'readings'] };
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const word = (n) => (n >= 0 && n < 10 ? WORDS[n] : String(n));

/** The line in words: "below Rs 120 crore, two quarters in a row". */
export function lineWords(line, s) {
  const n = Math.max(1, line.runs || 1);
  return `${line.when} ${withUnit(line.level, s?.unit || '')}${n > 1 ? `, ${word(n)} ${RHYTHM[s?.every || 'point'][1]} in a row` : ''}`;
}

/**
 * Tests one line against the readings. The answer is one of four: clear, close, crossed, or
 * not enough data. A gap in the readings is never read as a pass: it is "not enough data".
 */
export function testLine(line, s, today = new Date()) {
  const need = Math.max(1, line.runs || 1);
  if (!s || !s.points.length) return { state: 'short', run: 0, need, latest: null, due: false, text: 'There are no readings yet, so it cannot be tested.' };
  const pts = inOrder(s);
  const step = EVERY[s.every];
  const hit = (v) => (line.when === 'below' ? v < line.level : v > line.level);
  const last = pts.at(-1);
  let run = 0;
  let stopped = 'end'; // why the count stopped: a reading on the safe side, a missing period, or no earlier readings
  for (let i = pts.length - 1; i >= 0 && run < need; i--) {
    if (i < pts.length - 1 && step && monthsApart(pts[i].period, pts[i + 1].period) !== step) { stopped = 'gap'; break; }
    if (!hit(pts[i].value)) { stopped = 'safe'; break; }
    run++;
  }
  const name = s.name.replace(/,\s*each (quarter|year|half-year|half)$/i, ''); // "Profit, each quarter" reads oddly mid-sentence
  const was = `${name} was ${withUnit(last.value, s.unit)} in ${periodName(last.period, s.every)}`;
  const many = RHYTHM[s.every][1];
  const now = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  // Results arrive a couple of months after a period ends. Past that, a newer reading should exist.
  const due = step > 0 && monthsApart(last.period, now) > step + (s.every === 'year' ? 3 : 2);
  let state;
  let text;
  if (run >= need) { state = 'crossed'; text = `${was}: ${lineWords(line, s)} has happened.`; }
  else if (run > 0 && stopped === 'safe') { state = 'close'; text = `${was}, on the wrong side of the line. That is ${word(run)} of the ${word(need)} ${many} in a row it takes.`; }
  else if (run > 0) { state = 'short'; text = `${was}, on the wrong side of the line, but ${stopped === 'gap' ? 'a reading before it is missing' : `there ${run === 1 ? 'is' : 'are'} only ${word(run)} of the ${word(need)} readings it takes`}. It cannot be said yet whether the line is crossed.`; }
  else {
    const near = given(line.near) ? line.near : 10;
    const gap = Math.abs(last.value - line.level);
    state = line.level !== 0 && gap <= Math.abs(line.level) * near / 100 ? 'close' : 'clear';
    text = state === 'close' ? `${was}, within ${pc(near)} of the line (${line.when} ${withUnit(line.level, s.unit)}).` : `${was}. The line is ${line.when} ${withUnit(line.level, s.unit)}.`;
  }
  if (due) text += ` No reading since then: a newer one should be out.`;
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
  for (const id of ['profit', 'sales', 'capex', 'acquisitions', 'dividends', 'buybacks', 'debt-repaid', 'debt-raised', 'shares-issued', 'cash']) {
    const s = series(figs, id);
    if (s && s.unit !== unit) errors.push(`"${id}" is in "${s.unit}" but "cash-ops" is in "${unit}". Put them in the same unit.`);
  }
  if (errors.length) return { errors };
  const sources = new Set();
  let guessed = false;
  const take = (id) => { const p = pointAt(series(figs, id), at); if (!p) return null; for (const s of p.source) sources.add(s); if (p.basis === 'estimate') guessed = true; return { value: p.value, source: p.source, basis: p.basis, note: p.note }; };
  const row = { profit: take('profit'), ops: take('cash-ops'), sales: take('sales'), capex: take('capex') };
  const uses = ['acquisitions', 'dividends', 'buybacks', 'debt-repaid'].map((id) => ({ id, name: KNOWN[id].name, ...take(id) })).filter((u) => given(u.value) && u.value !== 0);
  const raised = ['debt-raised', 'shares-issued'].map((id) => ({ id, name: KNOWN[id].name, ...take(id) })).filter((u) => given(u.value) && u.value !== 0);
  const gap = row.ops.value - row.profit.value;
  const left = row.capex ? row.ops.value - row.capex.value : null;
  const spent = uses.reduce((t, u) => t + u.value, 0);
  const got = raised.reduce((t, u) => t + u.value, 0);
  const kept = left === null ? null : left - spent + got;
  // If the cash on hand is known at both ends of the year, the sums can be checked against it.
  const cash = series(figs, 'cash');
  const end = cash ? pointAt(cash, at) : null;
  const start = cash ? cash.points.find((p) => monthsApart(p.period, at) === 12) : null;
  const moved = end && start ? end.value - start.value : null;
  const missing = ['capex', 'dividends'].filter((id) => !pointAt(series(figs, id), at));
  const notes = [];
  const share = row.profit.value > 0 ? row.ops.value / row.profit.value : null;
  if (row.ops.value <= 0) notes.push('The business used up cash this year instead of producing it.');
  else if (share !== null && share < 0.7) notes.push(`Only ${Math.round(share * 100)} of every 100 of profit arrived as cash. The rest is still owed by customers, sitting in stock, or was never cash in the first place.`);
  else if (share !== null && share > 1.3) notes.push('More cash came in than the profit shows. The usual reason is costs that are counted against profit but are not paid in cash that year, such as wear and tear on things bought earlier.');
  if (left !== null && left < 0) notes.push('After what it spent on equipment and building products, the business had no cash left over: it needed outside money or its savings.');
  const paid = uses.filter((u) => ['dividends', 'buybacks'].includes(u.id)).reduce((t, u) => t + u.value, 0);
  if (left !== null && left > 0 && paid > left) notes.push('It paid shareholders more than the cash it had left over. The difference came out of savings or new borrowing.');
  return { errors, period: at, unit, ...row, gap, left, uses, raised, kept, moved, unexplained: kept !== null && moved !== null ? moved - kept : null, missing, notes, sources: [...sources], guessed };
}

// ---- What today's price needs -----------------------------------------------------------

export const ASSUME = {
  method: { name: 'How it is worked out', values: ['business', 'lender'] },
  return: { name: 'What an owner needs to earn each year', unit: '%', min: 3, max: 40 },
  years: { name: 'How many years of faster growth', unit: 'years', min: 1, max: 30 },
  after: { name: 'Growth each year after that', unit: '%', min: 0, max: 12 },
  margin: { name: 'Kept as profit from each 100 of sales', unit: 'of every 100', min: 0.5, max: 90, method: 'business' },
  tax: { name: 'Tax on that profit', unit: '%', min: 0, max: 60, method: 'business' },
  invest: { name: 'Put in for every 100 of new yearly sales', unit: 'per 100', min: 0, max: 400, method: 'business' },
  earns: { name: "Earned on each 100 of shareholders' funds", unit: 'of every 100', min: 1, max: 60, method: 'lender' },
  growth: { name: 'Growth to hold fixed when testing the others', unit: '%', min: -20, max: 60, optional: true }
};

const need = (a, method) => Object.keys(ASSUME).filter((k) => k !== 'method' && !ASSUME[k].optional && (!ASSUME[k].method || ASSUME[k].method === method));

/** What the company is priced at today, in the same unit as its accounts. */
function priced(figs, unit) {
  const errors = [];
  const { cur, scale } = moneyParts(unit);
  const mv = latest(series(figs, 'market-value'));
  const price = latest(series(figs, 'price'));
  const shares = latest(series(figs, 'shares'));
  const sources = new Set([...(mv?.source || []), ...(price?.source || []), ...(shares?.source || [])]);
  if (mv && series(figs, 'market-value').unit !== unit) errors.push(`"market-value" is in "${series(figs, 'market-value').unit}" but the accounts are in "${unit}". Put it in the same unit.`);
  if (price && series(figs, 'price').unit !== cur) errors.push(`"price" should be in "${cur}" a share (the accounts are in "${unit}"). It is in "${series(figs, 'price').unit}".`);
  const su = series(figs, 'shares')?.unit || '';
  if (shares && su.replace(/\s*shares$/i, '').toLowerCase() !== scale.toLowerCase()) errors.push(`"shares" should be counted in ${scale || 'single shares'} (the accounts are in "${unit}"), so that price times shares comes out in "${unit}". It is in "${su}".`);
  if (!mv && !(price && shares)) errors.push('The numbers table needs what the company is priced at today: either "market-value", or both "price" (a share) and "shares" (how many there are). Open the source for it; do not back it out of another figure.');
  if (errors.length) return { errors };
  const fromShares = price && shares ? price.value * shares.value : null;
  const value = mv ? mv.value : fromShares;
  const warnings = mv && fromShares && Math.abs(fromShares - mv.value) / mv.value > 0.03 ? [`"market-value" (${fmt(mv.value, unit)}) and price times shares (${fmt(fromShares, unit)}) differ by more than 3 in 100. Check which is right.`] : [];
  return { errors, warnings, value, price: price ? price.value : null, shares: shares ? shares.value : null, date: (mv || price).period, sources: [...sources] };
}

/** What the business is worth to all who fund it, under one set of assumptions. Fractions, not percentages. */
function businessValue(sales, a, g = a.growth, m = a.margin, years = a.years) {
  let s = sales;
  let pv = 0;
  for (let y = 1; y <= years; y++) {
    const next = s * (1 + g);
    pv += (next * m * (1 - a.tax) - (next - s) * a.invest) / (1 + a.return) ** y;
    s = next;
  }
  const next = s * (1 + a.after);
  const after = (next * m * (1 - a.tax) - (next - s) * a.invest) / (a.return - a.after);
  return pv + after / (1 + a.return) ** years;
}

/** The same for a lender, whose raw material is money itself: what shareholders can be paid while it grows. */
function lenderValue(profit, a, g = a.growth, earns = a.earns, years = a.years) {
  let e = profit;
  let pv = 0;
  for (let y = 1; y <= years; y++) {
    e *= 1 + g;
    pv += (e * (1 - g / earns)) / (1 + a.return) ** y;
  }
  const next = e * (1 + a.after);
  return pv + ((next * (1 - a.after / earns)) / (a.return - a.after)) / (1 + a.return) ** years;
}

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
 * Works backwards from today's price: under the assumptions given, how fast must it grow, how
 * much must it keep, and for how long, for the price to be earned. It never says what the
 * shares are worth: a price can be met by many mixes of growth, profit and time, and this
 * shows one of them at a time, with every assumption in view.
 *
 *   assume: { method, return, years, after, margin, tax, invest, growth }   percentages as written (12, not 0.12)
 */
export function priceNeeds(figs, assume) {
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
  }
  if (given(assume?.growth) && (typeof assume.growth !== 'number' || assume.growth < ASSUME.growth.min || assume.growth > ASSUME.growth.max)) errors.push(`"growth" must be a number between ${ASSUME.growth.min} and ${ASSUME.growth.max}.`);
  if (typeof assume?.return === 'number' && typeof assume?.after === 'number' && assume.after >= assume.return - 1) errors.push(`"after" (${assume.after}) must be at least one point below "return" (${assume.return}). Nothing grows faster than owners need it to earn, for ever.`);
  const end = latest(base);
  const sources = new Set([...list(end.source), ...list(p.sources)]);
  const lvl = (id) => { const pt = latest(series(figs, id)); if (pt) for (const s of pt.source) sources.add(s); return pt; };
  let cash = null;
  let debt = null;
  if (method === 'business') {
    for (const id of ['cash', 'debt']) { const s = series(figs, id); if (s && s.unit !== unit) errors.push(`"${id}" is in "${s.unit}" but "sales" is in "${unit}". Put them in the same unit.`); }
    cash = lvl('cash'); debt = lvl('debt');
    if (!cash || !debt) errors.push('The numbers table needs "cash" (cash and investments on hand) and "debt" (loans owed), so that the price of the shares can be turned into the price of the business. If it owes nothing, give "debt" as 0 with its source.');
  }
  if (end.value <= 0) errors.push(`The latest "${base.id}" is not above zero, so growth from it means nothing. This way of working it out does not fit.`);
  if (errors.length) return { errors };

  const a = { return: assume.return / 100, after: assume.after / 100, years: Math.round(assume.years), growth: given(assume.growth) ? assume.growth / 100 : null, margin: (assume.margin || 0) / 100, tax: (assume.tax || 0) / 100, invest: (assume.invest || 0) / 100, earns: (assume.earns || 0) / 100 };
  // The shares are priced; the sums value the whole business. Loans are added and cash taken off to compare like with like.
  const target = method === 'business' ? p.value + debt.value - cash.value : p.value;
  const value = (g, o = {}) => (method === 'business' ? businessValue(end.value, { ...a, ...o }, g, o.margin ?? a.margin, o.years ?? a.years) : lenderValue(end.value, { ...a, ...o }, g, o.earns ?? a.earns, o.years ?? a.years));
  const growthFor = (o) => { const r = solve((g) => value(g, o) - target, -0.2, 0.6); return r.value === undefined ? r : { value: round(r.value * 100, 1) }; };
  const needs = { growth: growthFor({}) };
  if (a.growth !== null) {
    const key = method === 'business' ? 'margin' : 'earns';
    const r = solve((m) => value(a.growth, { [key]: m }) - target, 0.005, 0.9);
    needs[key] = r.value === undefined ? r : { value: round(r.value * 100, 1) };
    let yrs = null;
    for (let n = 1; n <= 40; n++) if (value(a.growth, { years: n }) >= target) { yrs = n; break; }
    needs.years = yrs === null ? { none: 'high' } : { value: yrs };
  }
  // Which assumption moves the answer most: each is nudged one modest step the unkind way.
  const nudges = method === 'business'
    ? [['return', 1, 'an owner needed'], ['margin', -2, 'it kept'], ['invest', 10, 'it had to put in'], ['after', -1, 'growth afterwards was'], ['years', -3, 'the faster growth lasted']]
    : [['return', 1, 'an owner needed'], ['earns', -2, 'it earned'], ['after', -1, 'growth afterwards was'], ['years', -3, 'the faster growth lasted']];
  const sens = [];
  if (needs.growth.value !== undefined) for (const [key, by, words] of nudges) {
    const to = assume[key] + by;
    if (to < ASSUME[key].min || to > ASSUME[key].max || (key === 'after' && to >= assume.return - 1) || (key === 'return' && assume.after >= to - 1)) continue;
    const r = growthFor({ [key]: key === 'years' ? to : to / 100 });
    sens.push({ key, words, from: assume[key], to, unit: ASSUME[key].unit, growth: r.value ?? null, none: r.none || null, move: r.value === undefined ? Infinity : round(r.value - needs.growth.value, 1) });
  }
  sens.sort((x, y) => Math.abs(y.move) - Math.abs(x.move));

  const op = method === 'business' ? pointAt(series(figs, 'op-profit'), end.period) : null;
  const profit = lvl('profit');
  const book = method === 'lender' ? lvl('book') : null;
  // Where today's level comes from: an estimate that feeds it makes it an estimate too.
  const pair = method === 'business' ? op : book;
  const from = pair ? { basis: [pair.basis, end.basis].includes('estimate') ? 'estimate' : 'reported', source: [...new Set([...list(pair.source), ...list(end.source)])] } : null;
  const history = series(figs, 'multiple');
  const past = history ? inOrder(history).map((x) => x.value).sort((x, y) => x - y) : [];
  if (history) for (const x of history.points) for (const s of x.source) sources.add(s);
  return {
    errors, warnings: p.warnings, method, unit, period: end.period, priceDate: p.date, price: p.price, shares: p.shares, marketValue: p.value,
    cash: cash ? cash.value : null, debt: debt ? debt.value : null, target, base: end.value,
    today: {
      margin: op && end.value ? round((op.value / end.value) * 100, 1) : null,
      earns: book && book.value > 0 ? round((end.value / book.value) * 100, 1) : null,
      growth: pastGrowth(base), from,
      multiple: profit && profit.value > 0 ? round(p.value / profit.value, 1) : null, profitPeriod: profit ? profit.period : null,
      past: past.length >= 3 ? { low: past[0], high: past.at(-1), middle: past.length % 2 ? past[(past.length - 1) / 2] : round((past[past.length / 2 - 1] + past[past.length / 2]) / 2, 1), years: past.length } : null
    },
    assume: { ...assume, method }, needs, sens, sources: [...sources]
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
  for (const id of ['cash', 'cash-ops', 'capex']) { const s = series(figs, id); if (s && unit && s.unit !== unit) errors.push(`"${id}" in the numbers table is in "${s.unit}" but the debt is in "${unit}". Put them in the same unit.`); }
  const cash = levelAt(series(figs, 'cash'), str(d.asOf) || '9999-12');
  if (!cash) errors.push('The numbers table needs "cash" (cash and investments on hand) at the balance sheet date.');
  if (errors.length) return { errors };
  const ops = latest(series(figs, 'cash-ops'));
  const capex = ops ? pointAt(series(figs, 'capex'), ops.period) : null;
  const yearly = ops ? Math.max(0, ops.value - (capex ? capex.value : 0)) : null;
  const lines = d.lines || 0;
  let owed = 0;
  const rows = [...due].sort((a, b) => a.by.localeCompare(b.by)).map((x) => {
    owed += x.amount;
    const months = monthsApart(d.asOf, x.by);
    const made = yearly === null ? 0 : (yearly * months) / 12;
    const cover = owed <= cash.value ? 'cash' : owed <= cash.value + made ? 'business' : owed <= cash.value + made + lines ? 'lines' : 'new';
    return { by: x.by, amount: x.amount, what: str(x.what), owedByThen: owed, months, made: round(made, 1), cover };
  });
  const sources = new Set([...list(d.source), ...cash.source, ...(ops ? ops.source : []), ...(capex ? capex.source : [])]);
  return { errors, unit, asOf: d.asOf, total: owed, cash: cash.value, cashAt: cash.period, yearly, yearlyPeriod: ops ? ops.period : null, lines, rows, pinch: rows.find((r) => r.cover !== 'cash') || null, sources: [...sources] };
}
