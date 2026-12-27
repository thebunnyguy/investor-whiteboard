// What management said it would do, for when, and what happened. The assistant records what was
// said and what became of it, each with the document it comes from. Whether that counts as kept,
// late or missed is worked out here, from the dates and the numbers table, never by the assistant.
//
// What was first promised is never rewritten. A date that moves is kept beside the first one, and
// a promise is always judged against the date it was first given.
import { given, list, str, table } from './model.mjs';
import { checker, copy, nextId } from './record.mjs';
import { EVERY, apart, isPeriod, latest, monthOf, monthsApart, periodName, series, withUnit, yearEnds } from './sums.mjs';
import { cap, count, joinAnd, word } from './words.mjs';

/** Every way a promise can stand, with the kind of box it is drawn as. */
export const PROMISE_STATES = table({
  kept: { name: 'Kept on time', kind: 'kept' },
  late: { name: 'Kept, but late', kind: 'slipped' },
  moved: { name: 'Pushed back', kind: 'slipped' },
  silent: { name: 'Date passed, no word found', kind: 'question' },
  missed: { name: 'Not kept', kind: 'broken' },
  dropped: { name: 'Dropped', kind: 'broken' },
  due: { name: 'Just fallen due', kind: 'notdue' },
  waiting: { name: 'Not due yet', kind: 'notdue' }
});
export const HAPPENED = table({ done: 'it was done', missed: 'the date came and it was not done', putoff: 'they put it off and gave no new date', dropped: 'they gave it up' });
export const PROMISE_LIMITS = { label: 38, what: 240, who: 40, quote: 300, result: 60, note: 240, why: 200, most: 20 };
/** Results come out a couple of months after a date passes. Until then, silence means nothing. */
const GRACE = 2;

const MON = (p) => periodName(monthOf(p), 'point');
/** "the year to Mar 2026", "Jan-Mar 2026", "Mar 2026": a period as it reads inside a sentence. */
const spell = (x, s) => `${['year', 'half'].includes(s.every) ? 'the ' : ''}${periodName(x.period, s.every)}`;
const isMonth = (v) => isPeriod(v) && str(v).length === 7;
/** The date it is due by now: the first one, or the last it was pushed back to. */
export const dueNow = (p) => (p.moved.length ? p.moved.at(-1).to : p.by);
export const openPromises = (board) => list(board.promises).filter((p) => !p.off);

/** The number a promise named, in words: "at least Rs 2,700 crore". */
export const levelWords = (t, s, level = withUnit(given(t.atLeast) ? t.atLeast : t.atMost, s?.unit || '')) => `${given(t.atLeast) ? 'at least' : 'at most'} ${level}`;
const levelOf = (t) => (given(t.atLeast) ? t.atLeast : t.atMost);
const met = (t, v) => (given(t.atLeast) ? v >= t.atLeast : v <= t.atMost);
/**
 * The readings that can settle a promise about a number, for months from the one it was made in, oldest first.
 * Where a month has several, the newest speaks for it. The exception is a promise to reach a level "by" a date:
 * it is kept the day the level is reached, so there every reading counts. Estimates are kept apart: only a
 * reported figure settles anything.
 */
function readings(s, p) {
  // A promise for a year is settled by financial years. The latest twelve months to some other month overlap one, and settle nothing.
  const pts = (s.every === 'year' ? yearEnds(s).full : s.points).map((x) => ({ ...x, month: monthOf(x.period) })).filter((x) => x.month >= monthOf(p.said)).sort((a, b) => a.period.localeCompare(b.period));
  const speak = (xs) => (p.test.when === 'by' ? xs : [...new Map(xs.map((x) => [x.month, x])).values()]);
  return { reported: speak(pts.filter((x) => x.basis !== 'estimate')), guessed: speak(pts.filter((x) => x.basis === 'estimate')) };
}
/** The month this many months before. */
const before = (month, n) => { const k = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 - n; return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}`; };
const lastDay = (period) => period.length === 10 && Number(period.slice(8)) === new Date(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0).getDate();

/**
 * What the numbers table says about a promise about a number, or null when it cannot say yet.
 *
 * It looks at every reported reading since the promise was made, not only the one for the date.
 * A level reached after the first date is "kept, but late" from the month it was reached. A promise to
 * reach a level "by" a date (test.when = "by") is kept as soon as any reading up to that date reaches it.
 *
 * A figure that is not in the table is never taken as a figure that fell short. So "not kept" and "late" are
 * only said when the reading for the date is there, and, for a promise to get there "by" a date, when the
 * reading for every period up to it is.
 */
function byNumber(p, figures, out, now) {
  const s = p.test ? series(figures, p.test.measure) : null;
  if (!s) return null;
  const { reported, guessed } = readings(s, p);
  const due = dueNow(p);
  const t = p.test;
  const by = t.when === 'by';
  // Each reading set against the level, with enough digits to tell the two apart when they are close.
  const pair = (x) => apart(x.value, levelOf(t), s.unit);
  const promised = (x) => `The promise was ${levelWords(t, s, pair(x)[1])} ${by ? `by ${MON(p.by)}` : `for ${spell({ period: p.by }, s)}`}.`;
  const came = (x) => (s.every === 'point' ? `On ${periodName(x.period, 'point')} it stood at ${pair(x)[0]}.` : `${cap(spell(x, s))} came to ${pair(x)[0]}.`);
  const said = (x) => `${promised(x)} ${came(x)}`;
  const read = (x) => ({ value: pair(x)[0], result: `promised: ${levelWords(t, s, pair(x)[1])}`, source: x.source, basis: 'reported', fact: said(x) });
  const got = (x) => `${pair(x)[0]} ${s.every === 'point' ? `by ${periodName(x.period, 'point')}` : `in ${spell(x, s)}`}`;
  // A level can be read on any day. Until the month it was promised for is over, a reading inside that month is not yet the one for the date.
  const inMonth = (month) => reported.filter((x) => x.month === month).at(-1) || null;
  const isFinal = (x) => s.every !== 'point' || x.month < now || lastDay(x.period);
  const forDate = (month) => { const x = inMonth(month); return x && isFinal(x) ? x : null; };
  const first = forDate(p.by);
  // A period that ended in the very month the promise was made was all but over by then, so it cannot count as reaching it early.
  const since = monthOf(p.said);
  const early = by ? reported.find((x) => x.month > since && x.month <= p.by && met(t, x.value)) : null;
  if (early) return out('kept', `${said(early)}${early.month < p.by ? ` That was ${count(monthsApart(early.month, p.by), 'month')} ahead of the date.` : ''}`, read(early));
  if (first && met(t, first.value)) return out('kept', said(first), read(first));

  // What is not in the table, and could have been the reading that reached it: the one for the date itself, and for "by" every one up to it.
  const holes = (to) => {
    const none = first ? [] : [p.by]; // whatever else is there, without this one nobody can say it fell short
    if (!by) return none;
    if (!EVERY[s.every]) return forDate(to) || none.includes(to) ? none : [...none, to];
    for (let m = to; m > since; m = before(m, EVERY[s.every])) if (!inMonth(m) && !none.includes(m)) none.push(m);
    return none.sort();
  };
  const unsaid = (xs) => {
    const names = xs.length > 3 ? `${word(xs.length)} of the periods up to then` : joinAnd(xs.map((m) => spell({ period: m }, s)));
    return `The reported ${xs.length === 1 ? `figure for ${names} is` : `figures for ${names} are`} not in the numbers table, so it cannot be said whether it got there in time.`;
  };
  const lacking = holes(p.by);
  const missing = unsaid(lacking);
  const short = first && !lacking.length; // the date came, and it is known to have fallen short

  const after = reported.find((x) => x.month > p.by && met(t, x.value));
  if (after && short) return out('late', `${said(first)} It got there ${s.every === 'point' ? `by ${periodName(after.period, 'point')}` : `in ${spell(after, s)}`}, at ${pair(after)[0]}: ${count(monthsApart(p.by, after.month), 'month')} after the date first given.`, read(after));
  const last = due !== p.by ? forDate(due) : null;
  const pushed = due !== p.by ? ` It was then pushed back to ${MON(due)}.${p.moved.at(-1).why ? ` ${p.moved.at(-1).why.replace(/\.?$/, '.')}` : ''}` : '';
  if (after && due !== p.by) {
    // It got there after the first date, but the figure for that date is missing. They moved the date, so it stands as pushed back. It is not called late, and never "not kept".
    return out('moved', `${promised(after)}${pushed} It had reached ${got(after)}. ${missing}`, { ...read(after), reached: true, result: `reached by ${MON(after.month)}; first date not known`, brief: `was pushed back to ${MON(due)}, and had reached ${pair(after)[0]} by ${MON(after.month)}` });
  }
  if (!short && !last) {
    // Nothing reported settles it yet. Say what is known all the same: a level reached later, a figure for the date itself, an estimate, or a level already reached before the date.
    const partial = inMonth(p.by);
    const guess = guessed.filter((x) => x.month === p.by).at(-1);
    const sofar = reported.filter((x) => x.month > since && x.month < p.by && met(t, x.value)).at(-1);
    const hint = after ? `It had reached ${got(after)}. ${missing}${guess ? ` The figure there for it is an estimate, which settles nothing.` : ''}`
      : first ? `${came(first)} ${missing}`
        : partial ? `${came(partial)} ${MON(p.by)} is not over yet, so that does not settle it.`
          : guess ? `An estimate of ${withUnit(guess.value, s.unit)} for ${spell(guess, s)} is in the numbers table. The reported figure will settle this, not the estimate.`
            : sofar ? `It was already at ${pair(sofar)[0]} ${s.every === 'point' ? `on ${periodName(sofar.period, 'point')}` : `in ${spell(sofar, s)}`}. The reading for ${spell({ period: p.by }, s)} settles it.` : '';
    return hint ? { waitingOn: hint } : null;
  }
  // The first date was missed. A later date may still be open; if that has passed too, it is not kept.
  if (short && due !== p.by && !last) {
    // The later date can pass as well, with no figure for it. Then the board says so, and asks for the figure, and does not go on calling it "now by" a date that has gone.
    const over = monthsApart(due, now);
    return over > 0
      ? out('moved', `${said(first)}${pushed} That date passed ${count(over, 'month')} ago, and its figure is not in the numbers table.`, { ...read(first), result: `was by ${MON(due)}, no figure yet`, brief: `was pushed back to ${MON(due)}, with no figure yet`, overdue: over > GRACE ? over : 0 })
      : out('moved', `${said(first)}${pushed}`, { ...read(first), result: `now by ${MON(due)}` });
  }
  if (!last) return out('missed', said(first), read(first));
  // The later date came too, and it fell short then. That is only "not kept" when nothing is missing that could have got there before.
  const at = `For ${spell(last, s)}, the later date, it came to ${pair(last)[0]}.`;
  const unknown = by ? holes(due) : lacking;
  if (unknown.length) return out('moved', `${promised(last)}${pushed} ${at} ${unsaid(unknown)}`, { ...read(last), result: `short by ${MON(due)}; an earlier figure is missing`, brief: `was pushed back to ${MON(due)}, and had come to ${pair(last)[0]} by then, short of what was promised` });
  return out('missed', `${said(first)} ${at}`, read(last));
}

/**
 * Judges one promise. A promise about a number is settled by the number, as soon as a reported reading
 * can settle it, whatever anyone has said about it since. Anything else is settled by what the documents
 * say happened, and when. Until then it is waiting, just fallen due, pushed back, or past its date with
 * no word found.
 */
export function judge(p, figures, today = new Date()) {
  const due = dueNow(p);
  const now = monthOf(today);
  const o = p.outcome;
  const out = (state, text, more = {}) => ({ id: p.id, state, name: PROMISE_STATES[state].name, due, text, value: '', result: '', source: [], basis: 'reported', overdue: 0, ...more });
  const number = byNumber(p, figures, out, now);
  // What they gave up, or put off, stands as that whatever the figure came to. Unless the figure got there all the same, or it had already fallen short on its date when they said so.
  const gave = o && ['dropped', 'putoff'].includes(o.happened) ? o : null;
  const gaveUp = !gave ? '' : `${gave.happened === 'dropped' ? `They gave it up in ${MON(gave.on)}` : `In ${MON(gave.on)} they put it off and gave no new date`}: ${gave.result}.${gave.note ? ` ${gave.note}` : ''}`;
  if (number && number.state) {
    const stands = gave && !number.reached && !['kept', 'late'].includes(number.state) && !(number.state === 'missed' && monthsApart(due, monthOf(gave.on)) > 0);
    if (!stands) return gave ? { ...number, text: `${number.text} ${gaveUp}` } : number;
  }
  const figure = number ? ` ${number.fact || number.waitingOn}` : '';
  // A promise about a number is settled by the number. A result recorded in words does not stand in for a figure that is not there yet.
  const worded = p.test && o && ['done', 'missed'].includes(o.happened);
  const also = `${number && number.waitingOn ? ` ${number.waitingOn}` : ''}${worded ? ` A result was recorded in words in ${MON(o.on)} ("${o.result}"), but a promise about a number is settled by the reported figure, and that is not in the numbers table.` : ''}`;
  if (o?.happened === 'dropped') return out('dropped', `${gaveUp}${figure}`, { result: o.result, source: o.source });
  if (o?.happened === 'putoff') return out('moved', `First promised for ${MON(p.by)}. ${gaveUp}${figure}`, { result: 'put off, no new date', brief: 'was put off, with no new date', source: o.source, putOff: true });
  if (o?.happened === 'done' && !worded) {
    const months = monthsApart(p.by, monthOf(o.on));
    return out(months > 0 ? 'late' : 'kept', `Done in ${MON(o.on)}${months > 0 ? `, ${count(months, 'month')} after the date first given` : ''}: ${o.result}.${o.note ? ` ${o.note}` : ''}${also}`, { result: o.result, source: o.source });
  }
  if (o?.happened === 'missed' && !worded) return out('missed', `It was due by ${MON(due)}: ${o.result}.${o.note ? ` ${o.note}` : ''}${also}`, { result: o.result, source: o.source });
  const over = monthsApart(due, now);
  const silence = p.test ? 'the numbers table does not settle it yet' : 'nothing has been recorded about what happened';
  // A promise that was pushed back stays "pushed back" when its new date passes too. By the date first given it was not kept on time, whatever happens next.
  if (p.moved.length) {
    const m = p.moved.at(-1);
    const times = p.moved.length > 1 ? ` It has been pushed back ${p.moved.length === 2 ? 'twice' : `${word(p.moved.length)} times`}.` : '';
    const failed = p.moved.map((x, i) => ({ ...x, stood: i ? p.moved[i - 1].to : p.by })).filter((x) => x.failed).at(-1); // the date it stood at when that was said
    const why = `${failed ? ` ${MON(failed.stood)} came and went first: ${failed.failed}.` : ''}${m.why ? ` ${m.why.replace(/\.?$/, '.')}` : ''}`;
    if (over > GRACE) return out('moved', `First promised for ${MON(p.by)}, then pushed back to ${MON(due)}.${times}${why} That date has passed too, ${count(over, 'month')} ago, and ${silence}.${also}`, { result: `was by ${MON(due)}, no word since`, brief: `was pushed back to ${MON(due)}, with no word since`, source: m.source, overdue: over });
    if (over > 0) return out('moved', `First promised for ${MON(p.by)}, then pushed back to ${MON(due)}.${times}${why} That date passed ${count(over, 'month')} ago. What happened may not be out yet.${also}`, { result: `was by ${MON(due)}, just passed`, brief: `was pushed back to ${MON(due)}, which has just passed`, source: m.source });
    return out('moved', `First promised for ${MON(p.by)}, now for ${MON(due)}.${times}${why}${also}`, { result: `now by ${MON(due)}`, source: m.source });
  }
  if (over > GRACE) return out('silent', `It was due by ${MON(due)}, ${count(over, 'month')} ago, and ${silence}.${also}`, { result: `due ${count(over, 'month')} ago`, overdue: over });
  if (over > 0) return out('due', `It fell due in ${MON(due)}. What happened may not be out yet.${also}`, { result: `${count(over, 'month')} ago` });
  return out('waiting', over === 0 ? `It is due this month.${also}` : `It is due by ${MON(due)}, in ${count(-over, 'month')}.${also}`, { result: over === 0 ? 'due this month' : `${count(-over, 'month')} to go` });
}

const SAY = { kept: ['was kept on time', 'were kept on time'], late: ['was kept late', 'were kept late'], moved: ['was pushed back', 'were pushed back'], missed: ['was not kept', 'were not kept'], dropped: ['was dropped', 'were dropped'], silent: ['has passed its date with no word found', 'have passed their date with no word found'], due: ['has just fallen due, with no word yet', 'have just fallen due, with no word yet'] };
// The same, cut to the bone: what is left after "was", "were", "has" or "have", and whether that word may be left out after the first.
const TIGHT = { kept: ['kept on time', true], late: ['kept late', true], moved: ['pushed back', true], missed: ['not kept', true], dropped: ['dropped', true], silent: ['passed with no word found', false], due: ['just fallen due', false] };
/** How one promise stands, in a short sentence: '"Open 40 cafes" was not kept: 31 of the 40 were open.' */
export const inShort = (r) => (r.brief ? `"${r.label}" ${r.brief}.` : `"${r.label}" ${r.state === 'waiting' ? 'is not due yet' : SAY[r.state][0]}${r.state === 'moved' ? `, ${r.result}` : ['silent', 'due'].includes(r.state) ? '' : r.value ? `: it came to ${r.value}, ${r.result}` : r.result ? `: ${r.result}` : ''}.`);
/**
 * The record, counted. "Kept on time" is counted only among promises whose outcome is known: one that
 * has reached its date with nothing recorded is said apart, never counted as not kept. Too few to go on
 * is said to be too few.
 */
export function tally(rows) {
  const n = Object.fromEntries(Object.keys(PROMISE_STATES).map((k) => [k, rows.filter((r) => r.state === k).length]));
  const come = rows.length - n.waiting; // has reached its date, or been moved
  const settled = n.kept + n.late + n.moved + n.missed + n.dropped; // known to have been done on time, or not
  const open = n.silent + n.due; // reached its date, and nobody has said what happened
  const parts = Object.keys(SAY).filter((k) => n[k]).map((k) => `${word(n[k])} ${SAY[k][n[k] === 1 ? 0 : 1]}`);
  const of = `Of ${count(come, 'promise')} that ${come === 1 ? 'has' : 'have'} come due or moved, `;
  const lead = !rows.length ? 'No promises have been recorded.' : !come ? `${cap(count(rows.length, 'promise'))} recorded, and ${rows.length === 1 ? 'it has not' : 'none has'} come due yet.` : `${of}${joinAnd(parts)}.`;
  const rest = come && n.waiting ? `${cap(word(n.waiting))} more ${n.waiting === 1 ? 'is' : 'are'} not due yet.` : '';
  // The same count with nothing said twice, for a place too small for the full sentence. Every number is still in it.
  const tight = !come ? lead : `${of}${joinAnd(Object.keys(SAY).filter((k) => n[k]).map((k, i) => `${word(n[k])} ${i && TIGHT[k][1] ? TIGHT[k][0] : `${SAY[k][n[k] === 1 ? 0 : 1].split(' ')[0]} ${TIGHT[k][0]}`}`))}.`;
  return { ...n, come, settled, open, all: rows.length, few: settled < 5, words: [lead, rest].filter(Boolean).join(' '), lead, tight, rest };
}

/**
 * Works out what a set of changes to the promises would leave, without touching the board.
 *
 *   { sources: [new documents],
 *     add: [{ label, what, who, said: "2025-05-14", by: "2026-03", quote, source: ["call-may25"],
 *             test: { measure: "sales", atLeast: 2700 },            // only for a promise about a number
 *             moved: [...], outcome: {...} }],                      // when what happened is already known
 *     moved: [{ id, to: "2026-09", said: "2026-02-10", why, source }],
 *     results: [{ id, happened: "done|missed|dropped", on: "2026-03", result: "31 of the 40 opened", note, source }],
 *     remove: [{ id, why }] }
 *
 * `opts.source` is the document a reconciliation is about: used wherever no other is named.
 */
export function planPromises(input, board, opts = {}) {
  const today = opts.today || new Date();
  const now = monthOf(today);
  const at = today.toISOString();
  const d = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const figures = opts.figures || board.figures;
  const { errors, warnings, parts, text, day, own, ...check } = checker(d, board, { today, source: opts.source });
  parts(['add', 'moved', 'results', 'remove'], 'Nothing to record. Give at least one of: add (what was promised), moved (a new date), results (what happened), remove (one put in by mistake).');
  const cited = (x, where, what) => check.cited(x, where, what, "Look for the company's own words: the call transcript, the results or a filing.");
  const dateOf = new Map([...list(board.sources), ...list(d.sources).filter(Boolean)].map((s) => [s.id, str(s.date)]));
  /** Why a date could never be tested against a series: it is not the end of one of its periods. Empty when it could. */
  // A yearly series is anchored on its financial year end. A twelve-month reading to some other month, put in so the sums start from a recent figure, does not move that.
  const offRhythm = (s, month) => { const end = s && s.every === 'year' ? yearEnds(s).full.at(-1) || latest(s) : latest(s); return s && end && EVERY[s.every] && monthsApart(end.period, month) % EVERY[s.every] !== 0 ? `"${s.id}" is reported for ${spell(end, s)} and every ${EVERY[s.every]} months from there. ${month} is not the end of one of those, so it could never be tested. Give the month the period ends.` : ''; };
  const next = list(board.promises).map(copy);

  /** A new date for a promise. Only a later one: the first is never replaced. */
  const pushBack = (p, x, where) => {
    const before = errors.length;
    if (!isMonth(x?.to)) { errors.push(`${where}: "to" must be the new date it is promised for, as YYYY-MM.`); return; }
    if (monthsApart(dueNow(p), x.to) <= 0) errors.push(`${where}: ${x.to} is not later than ${dueNow(p)}, the date it stands at now. Only a push back is recorded here. If it was done early, give that under "results".`);
    // What was done or given up cannot move. What was missed or put off can be given a new date. It then stands as pushed back, which is still
    // not kept on time, and what had come of it by the date before is kept and told.
    if (p.outcome && ['done', 'dropped'].includes(p.outcome.happened)) errors.push(`${where}: "${p.label}" already has a result (${HAPPENED[p.outcome.happened]}), so its date cannot move.`);
    const said = day(x.said, where, 'said', 'when they gave the new date');
    if (said && monthsApart(monthOf(p.said), monthOf(said)) < 0) errors.push(`${where}: "said" is ${said}, before the promise itself was made (${p.said}). Give the day they gave the new date.`);
    if (said && monthsApart(monthOf(said), x.to) < 0) errors.push(`${where}: the new date (${x.to}) is before the day it was given (${said}).`);
    if (p.test) { const why = offRhythm(series(figures, p.test.measure), x.to); if (why) errors.push(`${where}: ${why}`); }
    const why = own(text(x.why, where, 'why', 10, PROMISE_LIMITS.why, false), where, 'why', true);
    const source = cited(x, where, 'where they gave the new date');
    if (errors.length > before) return;
    p.log.push({ at, what: 'moved', from: dueNow(p), to: x.to });
    const failed = p.outcome && p.outcome.happened === 'missed' ? p.outcome.result : '';
    if (p.outcome) { p.log.push({ at, what: 'corrected', was: p.outcome }); p.outcome = null; } // it has a date again
    p.moved.push({ at, to: x.to, said, why, source, ...(failed ? { failed } : {}) });
  };
  /** What became of a promise. Done or not is for the documents to say; on time or late is worked out from the dates. */
  const settleIt = (p, x, where) => {
    const before = errors.length;
    if (!HAPPENED[x?.happened]) { errors.push(`${where}: "happened" must be one of: ${Object.entries(HAPPENED).map(([k, v]) => `${k} (${v})`).join(', ')}. Partly done is "missed": say how far it got in "result".`); return; }
    const on = day(x.on, where, 'on', x.happened === 'done' ? 'when it was done' : x.happened === 'dropped' ? 'when they gave it up' : x.happened === 'putoff' ? 'when they said so' : 'when it was known');
    const result = own(text(x.result, where, 'result', 5, PROMISE_LIMITS.result), where, 'result', true).replace(/\.$/, '');
    const note = own(text(x.note, where, 'note', 10, PROMISE_LIMITS.note, false), where, 'note', true);
    const source = cited(x, where, 'that says what happened');
    if (on && monthsApart(monthOf(p.said), monthOf(on)) < 0) errors.push(`${where}: "on" is ${on}, before it was even promised (${p.said}).`);
    if (x.happened === 'missed' && monthsApart(dueNow(p), now) <= 0) errors.push(`${where}: "${p.label}" is due by the end of ${MON(dueNow(p))}, which has not passed. If they gave a new date, record it under "moved". If they put it off without one, use "putoff". If they gave it up, use "dropped".`);
    if (on && source.length && source.every((id) => dateOf.get(id)) && source.every((id) => { const d = dateOf.get(id).slice(0, 7); return d < on.slice(0, d.length); })) warnings.push(`${where}: this is said to have happened in ${MON(on)}, but the document cited is dated ${source.map((id) => dateOf.get(id)).sort().at(-1)}, before that. Cite the document that reports it.`);
    // The numbers table has the last word on a promise about a number, at every date and not only the latest.
    const byWords = p.test && ['done', 'missed'].includes(x.happened);
    const settled = byWords ? byNumber(p, figures, (state, text) => ({ state, text }), now) : null;
    if (settled && settled.state && settled.state !== 'moved') errors.push(`${where}: this promise is about a number, and the numbers table already settles it as "${PROMISE_STATES[settled.state].name.toLowerCase()}". ${settled.text} So it needs no result here. If the table is wrong, correct the reading with: numbers -`);
    // Words do not stand in for a figure that is not there yet: the board would call it kept, and say the table settled it.
    else if (byWords) errors.push(`${where}: this promise is about a number, so the reported figure settles it, not a result in words. Put the reading for ${MON(dueNow(p))} into the numbers table with: numbers -  If the company has stopped reporting that figure, record the promise again without a "test" and take this one off.`);
    if (errors.length > before) return;
    if (p.outcome) p.log.push({ at, what: 'corrected', was: p.outcome });
    p.outcome = { at, happened: x.happened, on, result, note, source };
    p.log.push({ at, what: 'result', happened: x.happened, on, result });
  };

  const added = [];
  const touched = new Set();
  const going = new Set(list(d.remove).map((x) => (typeof x === 'string' ? x : x?.id))); // taken off in this same go, so the right one can take its place
  for (const [i, x] of list(d.add).entries()) {
    const where = `add[${i}]${x && str(x.label) ? ` "${str(x.label)}"` : ''}`;
    if (!x || typeof x !== 'object') { errors.push(`${where}: must be an object.`); continue; }
    const before = errors.length;
    const label = own(text(x.label, where, 'label', 3, PROMISE_LIMITS.label), where, 'label', true);
    const what = own(text(x.what, where, 'what', 15, PROMISE_LIMITS.what), where, 'what', true);
    const who = text(x.who, where, 'who', 2, PROMISE_LIMITS.who, false);
    const quote = str(x.quote);
    if (quote.length > PROMISE_LIMITS.quote) errors.push(`${where}: "quote" is ${quote.length} characters; keep it to ${PROMISE_LIMITS.quote} or fewer.`);
    const said = day(x.said, where, 'said', 'when it was said');
    if (!isMonth(x.by)) errors.push(`${where}: "by" must be the month it was promised for, as YYYY-MM. For "in two to three years", use the end of the third. A hope with no date is not a promise that can be tracked.`);
    else if (said && monthsApart(monthOf(said), x.by) < 0) errors.push(`${where}: "by" (${x.by}) is before it was said (${said}).`);
    const source = cited(x, where, 'it was said in');
    let test = null;
    if (given(x.test)) {
      const t = typeof x.test === 'object' ? x.test : {};
      const s = series(figures, t.measure);
      const level = given(t.atLeast) ? t.atLeast : t.atMost;
      if (!s) errors.push(`${where}: test.measure "${t.measure}" is not in the numbers table. Put its readings in first with: numbers -`);
      if (given(t.atLeast) === given(t.atMost) || typeof level !== 'number' || !Number.isFinite(level)) errors.push(`${where}: "test" needs one plain number, "atLeast" or "atMost", in the unit of the series.`);
      if (given(t.when) && !['at', 'by'].includes(t.when)) errors.push(`${where}: test.when is "at" (the reading for that date must meet it: the default) or "by" (it is enough to reach it in any period up to that date).`);
      const why = isMonth(x.by) ? offRhythm(s, x.by) : '';
      if (why) errors.push(`${where}: ${why}`);
      test = { measure: str(t.measure), ...(given(t.atLeast) ? { atLeast: t.atLeast } : { atMost: t.atMost }), ...(t.when === 'by' ? { when: 'by' } : {}) };
    }
    if (next.some((p) => !p.off && !going.has(p.id) && p.label.toLowerCase() === label.toLowerCase() && p.by === x.by)) errors.push(`${where}: this is already recorded. Give what happened under "results", or a new date under "moved".`);
    if (errors.length > before) continue;
    const p = { id: nextId(next, 'p'), label, what, who, quote, said, by: x.by, source, test, moved: [], outcome: null, off: false, at, log: [{ at, what: 'recorded', by: x.by }] };
    for (const [j, m] of list(x.moved).entries()) pushBack(p, m, `${where} moved[${j}]`);
    if (given(x.outcome)) settleIt(p, x.outcome, `${where} outcome`);
    next.push(p);
    added.push(p.id);
  }
  const find = (id, where) => { const p = next.find((q) => q.id === id && !q.off); if (!p) errors.push(`${where}: there is no promise "${id}". See them with: promises`); return p; };
  for (const [part, act] of [['moved', pushBack], ['results', settleIt]]) for (const [i, x] of list(d[part]).entries()) {
    const p = find(x?.id, `${part}[${i}]`);
    if (p) { act(p, x, `${part}[${i}]`); touched.add(p.id); }
  }
  for (const [i, x] of list(d.remove).entries()) {
    const p = find(typeof x === 'string' ? x : x?.id, `remove[${i}]`);
    if (!p) continue;
    const why = str(x?.why);
    if (why.length < 10 || why.length > PROMISE_LIMITS.why) { errors.push(`remove[${i}]: say "why" in a plain sentence (10 to ${PROMISE_LIMITS.why} characters). A promise is only taken off when it was recorded by mistake. One that was not kept stays on the record.`); continue; }
    own(why, `remove[${i}]`, 'why', true);
    const stood = judge(p, figures, today);
    if (!['kept', 'waiting'].includes(stood.state)) warnings.push(`remove[${i}]: "${p.label}" stood as "${stood.name.toLowerCase()}". A promise is taken off only when it was recorded by mistake: one that was not kept stays on the record. The board will say that one was taken off, and why.`);
    p.off = true;
    p.log.push({ at, what: 'removed', why, stood: stood.state });
  }
  if (list(d.remove).length && next.length && !next.some((p) => !p.off)) errors.push('That would leave no promises at all, and a map the whiteboard draws cannot be taken off the board. Put the right one in with "add" in the same go, and this one can be removed.');
  if (next.filter((p) => !p.off).length > PROMISE_LIMITS.most) errors.push(`That makes ${next.filter((p) => !p.off).length} promises. Keep the ones that matter most: ${PROMISE_LIMITS.most} at most.`);
  if (errors.length) return { errors, warnings };
  return { errors, warnings, promises: next, added, touched: [...touched], moves: promiseMoves(board.promises, next, board.figures, figures, today) };
}

/** Which promises changed how they stand, because of a new result, a new date or a new number. */
export function promiseMoves(before, after, figuresBefore, figuresAfter, today = new Date()) {
  const was = new Map(list(before).filter((p) => !p.off).map((p) => [p.id, judge(p, figuresBefore, today)]));
  return list(after).filter((p) => !p.off && was.has(p.id)).map((p) => ({ p, now: judge(p, figuresAfter, today), was: was.get(p.id) }))
    .filter((x) => x.now.state !== x.was.state || (x.now.state === 'moved' && (x.now.due !== x.was.due || !!x.now.putOff !== !!x.was.putOff)))
    .map(({ p, now, was: w }) => ({ id: p.id, label: p.label, was: w.state, now: now.state, text: now.text, ...(w.state !== now.state ? {} : { again: now.putOff ? 'was put off, with no new date' : w.putOff ? 'has a date again' : 'was pushed back again' }) }));
}
/** One promise that moved, in a sentence. */
export const promiseMoved = (m) => `The promise "${m.label}" ${m.was === m.now ? m.again || 'was pushed back again' : `went from ${PROMISE_STATES[m.was].name.toLowerCase()} to ${PROMISE_STATES[m.now].name.toLowerCase()}`}. ${m.text}`;

/** Promises taken off the record, each with the reason given and how it stood then. The board says they were taken off: a record that only loses its misses would flatter. */
export const removedPromises = (board) => list(board.promises).filter((p) => p.off).map((p) => { const l = [...list(p.log)].reverse().find((x) => x.what === 'removed') || {}; return { id: p.id, label: p.label, why: str(l.why), stood: l.stood || '' }; });

/** Every promise with how it stands today, already in words, so the page never has to judge or format anything. */
export function promiseRows(board, today = new Date()) {
  return openPromises(board).map((p) => {
    const j = judge(p, board.figures, today);
    const s = p.test ? series(board.figures, p.test.measure) : null;
    return { ...j, kind: PROMISE_STATES[j.state].kind, label: p.label, what: p.what, who: p.who, quote: p.quote, said: p.said, by: p.by, saidIn: p.source, when: `Said in ${MON(p.said)}${p.who ? ` by ${p.who}` : ''}, for ${MON(p.by)}`, test: p.test && s ? `Judged by "${s.name}" in the numbers table: ${levelWords(p.test, s)}${p.test.when === 'by' ? `, in any period up to ${MON(p.by)}` : ''}` : '', moves: p.moved.map((m) => ({ text: `Pushed back to ${MON(m.to)} (said in ${MON(m.said)})${m.why ? `. ${m.why}` : ''}`, source: m.source })) };
  }).sort((a, b) => a.by.localeCompare(b.by) || a.id.localeCompare(b.id, 'en', { numeric: true }));
}
