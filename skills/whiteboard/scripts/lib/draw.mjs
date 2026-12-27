// The maps the whiteboard draws itself. The assistant supplies numbers, assumptions and records;
// the boxes, the figures in them and the words that tie them together are worked out here, so a
// sum on the board can always be traced back to the numbers table and never to a guess.
//
// Each function returns an ordinary map, in the same shape the assistant writes one, and it
// goes through the same checks before it is drawn.
import { LIMITS, list, str } from './model.mjs';
import { ASSUME, amongPeers, apart, cashBridge, curSign, debtCover, exact, fmt, latest, latestTwelve, monthOf, monthsApart, noGrowthWhy, pc, per, periodName, priceNeeds, series, signed, spanOf, valueCases, withUnit } from './sums.mjs';
import { EFFECTS, forceRows, placeId } from './forces.mjs';
import { PROMISE_STATES, inShort, promiseRows, removedPromises, tally } from './promises.mjs';
import { cap, count, joinAnd, word } from './words.mjs';

/**
 * As many whole sentences as fit, with a closing one that says how many more there are. A list is never
 * cut short in silence: either every item is named, or the reader is told how many are not.
 */
const someOf = (sentences, max, more) => {
  const out = [];
  for (const s of sentences) {
    const rest = sentences.length - out.length - 1;
    const size = [...out, s].join(' ').length + (rest ? more(rest).length + 1 : 0);
    if (out.length && size > max) break;
    out.push(s);
  }
  return out.length < sentences.length ? `${out.join(' ')} ${more(sentences.length - out.length)}` : out.join(' ');
};
/** Keeps a sentence inside the board's limits by ending it early, never by failing. */
const fit = (text, max) => { const t = str(text).replace(/\s+/g, ' '); if (t.length <= max) return t; const cut = t.slice(0, max - 1); return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 40))}…`; };
/** As many whole sentences as fit, and always the first. A thought is left out before one is cut in half. */
const asMany = (sentences, max) => sentences.reduce((out, s) => (out && out.length + s.length + 1 > max ? out : out ? `${out} ${s}` : s), '');
/** The same for a text already put together: when it is too long, its last sentences go. It is only cut inside one when the first alone does not fit. */
const whole = (text, max) => {
  const t = str(text).replace(/\s+/g, ' ');
  if (t.length <= max) return t;
  let out = '';
  for (const s of t.split(/(?<=[.!?]["”]?) (?=["“\p{Lu}])/u)) { if ((out ? out.length + 1 : 0) + s.length > max) break; out = out ? `${out} ${s}` : s; }
  return out || fit(t, max);
};
const clampW = (w) => Math.max(1, Math.min(100, Math.round(w * 10) / 10));
const MON = (p) => periodName(p, 'point');

/** Tidies a map before it is checked: every text inside its limit, empty columns closed up. */
function finish(map) {
  const used = [...new Set(map.nodes.map((n) => n.col))].sort((a, b) => a - b);
  const names = used.map((c) => map.columns[c]);
  for (const n of map.nodes) {
    n.col = used.indexOf(n.col);
    n.label = fit(n.label, LIMITS.label); n.sub = fit(n.sub, LIMITS.sub); n.detail = whole(n.detail, LIMITS.detail); n.value = fit(n.value, LIMITS.value);
  }
  for (const e of map.edges) if (e.label) e.label = fit(e.label, LIMITS.edgeLabel);
  const ids = new Set(map.nodes.map((n) => n.id));
  map.walkthrough = map.walkthrough.map((s) => ({ title: fit(s.title, LIMITS.stepTitle), text: whole(s.text, LIMITS.step), focus: s.focus.filter((f) => ids.has(f)) })).filter((s) => s.focus.length);
  return { ...map, columns: names, summary: whole(map.summary, LIMITS.summary), layout: 'columns' };
}

// ---- Profit to cash ----------------------------------------------------------------------

const USE_LABELS = { acquisitions: 'Bought other businesses', dividends: 'Paid out as dividends', buybacks: 'Bought back its own shares', 'debt-repaid': 'Repaid loans', 'interest-paid': 'Paid as interest', 'debt-raised': 'New loans taken', 'shares-issued': 'Sold new shares' };
/** What a payout is called when it is named as missing from the table. */
const USE_NAMES = { dividends: 'dividends', buybacks: 'share buy-backs', 'debt-repaid': 'loan repayments', 'interest-paid': 'interest paid', acquisitions: 'purchases of other businesses' };
const USE_DETAILS = {
  acquisitions: 'Cash paid to buy other companies or parts of them. Whether it was money well spent shows up later, in what those businesses earn.',
  dividends: 'Cash handed to shareholders. It leaves the business for good.',
  buybacks: 'Cash used to buy the company\'s own shares back from shareholders, which leaves fewer shares to split future profit between.',
  'debt-repaid': 'Cash used to pay lenders back. It lowers the interest bill and the risk, and leaves less for everything else.',
  'interest-paid': 'Interest paid to its lenders in the year. It is paid before shareholders see anything.',
  'debt-raised': 'Money borrowed during the year. It has to be paid back, with interest, out of future cash.',
  'shares-issued': 'Money raised by selling new shares. It does not have to be paid back, but every existing shareholder now owns a slightly smaller part.'
};

export function cashMap(board, period) {
  const r = cashBridge(board.figures, period);
  if (r.errors.length) return { errors: r.errors };
  const u = r.unit;
  const m = (v) => withUnit(v, u);
  const size = (v) => m(Math.abs(v)); // the sentence says whether it is a loss or a shortfall; the figure gives only how big
  const when = periodName(r.period, 'year');
  const ofSales = (v) => (r.sales && r.sales.value > 0 ? `${per((Math.abs(v) / r.sales.value) * 100)} of every 100 of sales` : '');
  const basisOf = (x) => (x.basis === 'estimate' ? 'estimate' : 'reported');
  const guess = (...xs) => (xs.some((x) => x && x.basis === 'estimate') ? 'estimate' : 'worked'); // a sum that rests on an estimate is one too
  const loss = r.profit.value < 0;
  const burn = r.ops.value < 0;
  const flows = r.ops.value > 0; // shares of the cash produced only mean something when there was some
  const ofCash = (v) => per((v / r.ops.value) * 100);
  // A link's thickness is its share of the cash produced. Past the whole of it, there is no honest thickness to draw.
  const share = (v, extra = '') => (flows && v > 0 && v <= r.ops.value ? { kind: 'money', weight: clampW((v / r.ops.value) * 100), detail: `${m(v)}: ${ofCash(v)} of every 100 of the cash the business produced${extra}.` } : flows && v > r.ops.value ? { kind: 'money', detail: `${m(v)}: more than all the cash the business produced (${ofCash(v)} for every 100 of it)${extra}.` } : { kind: 'flow' });
  // Money that did not come from running the business is measured against it, never called a share of it.
  const asMuch = (v, all = v) => { const part = all - v > 1e-9 ? ` of the ${m(all)}` : ''; return flows ? { kind: 'money', ...(v > 0 && v <= r.ops.value ? { weight: clampW((v / r.ops.value) * 100) } : {}), detail: `${m(v)}${part}: as much as ${ofCash(v)} for every 100 of the cash the business produced.` } : { kind: 'flow', ...(part ? { detail: `${m(v)}${part}.` } : {}) }; };
  const ofLeft = (v) => (r.left > 0 ? `, and ${per((v / r.left) * 100)} of every 100 of the cash left over` : '');
  const nodes = [];
  const edges = [];
  nodes.push({ id: 'profit', kind: 'profit', col: 0, label: loss ? 'Loss after tax' : 'Profit after tax', value: size(r.profit.value), sub: ofSales(r.profit.value), basis: basisOf(r.profit), source: r.profit.source, detail: loss ? `What the accounts say was lost in the ${when}. A loss is an accountant's measure, not money leaving the bank: it counts sales that have not been paid for yet, and spreads the cost of big purchases over many years.` : `What the accounts say was earned in the ${when}. Profit is an accountant's measure, not money in the bank: it counts sales that have not been paid for yet, and spreads the cost of big purchases over many years.` });
  const beside = r.gap === 0 ? 'the same as the profit' : `${size(r.gap)} ${r.gap > 0 ? 'more' : 'less'} than the ${loss ? 'loss would suggest' : 'profit'}`;
  nodes.push({ id: 'ops', kind: 'cash', col: 1, label: burn ? 'Cash the business used up' : 'Cash the business produced', value: size(r.ops.value), sub: ofSales(r.ops.value), basis: basisOf(r.ops), source: r.ops.source, detail: burn ? `In the ${when} more cash went out to staff, suppliers and in tax than arrived from customers. A business in that position pays for everything else from its savings or from outside.` : `The cash that actually arrived from customers in the ${when}, less what was paid to staff, suppliers and in tax. This, not profit, is what pays for everything else. It was ${beside}.` });
  // How profit and cash stand to each other, in the few words a link has room for. A loss and cash used up are said as that, never as "more cash".
  const gapLabel = loss && burn ? (r.gap === 0 ? 'all of it left as cash' : `used ${size(r.gap)} ${r.gap > 0 ? 'less' : 'more'} than the loss`)
    : loss ? 'cash came in all the same' : burn ? 'yet it used cash up'
      : r.gap === 0 ? 'all of it arrived as cash' : `${size(r.gap)} ${r.gap > 0 ? 'more' : 'less'} as cash`;
  edges.push({ from: 'profit', to: 'ops', kind: 'flow', label: gapLabel.length <= LIMITS.edgeLabel ? gapLabel : loss && burn ? (r.gap > 0 ? 'used less than the loss' : 'used more than the loss') : r.gap >= 0 ? 'more arrived as cash' : 'less arrived as cash' });
  const short = r.left !== null && r.left < 0;
  const covered = r.left !== null && r.left >= r.spent; // the cash left over was enough for everything that was paid out
  if (r.capex) {
    nodes.push({ id: 'capex', kind: 'cost', col: 2, label: 'Equipment and building products', value: m(r.capex.value), sub: flows ? `${ofCash(r.capex.value)} for every 100 of that cash` : '', basis: basisOf(r.capex), source: r.capex.source, detail: `What it spent on things that last longer than a year: equipment, buildings, and the cost of building its own products where the accounts treat that as something owned and not as a running cost.${r.capex.note ? ` ${r.capex.note}` : ''}` });
    nodes.push({ id: 'left', kind: short ? 'risk' : 'profit', col: 3, label: short ? 'Short after that spending' : 'Cash left over', value: size(r.left), sub: ofSales(r.left), basis: guess(r.ops, r.capex), source: [...new Set([...r.ops.source, ...r.capex.source])], detail: short ? (burn ? 'The business used up cash, and then spent on equipment and building products as well. All of it had to come from its savings or from outside.' : 'It spent more on equipment and building products than the business produced in cash. The gap had to come from its savings or from outside.') : 'The cash the business produced, less what it spent on equipment and building products. Some call this free cash flow. It is not all free: loans and other promises still have to be met out of it.' });
    edges.push({ from: 'ops', to: 'capex', label: 'spent first', ...share(r.capex.value) });
    edges.push({ from: 'ops', to: 'left', label: r.left > 0 ? 'left over' : 'nothing left', ...share(r.left) });
  } else {
    const turned = r.wrong.includes('capex');
    nodes.push({ id: 'capex', kind: 'question', col: 2, label: 'Spent on the business', sub: turned ? 'the figure needs putting right' : 'not in the numbers yet', detail: turned ? 'What it spent on equipment and building products in this year is in the numbers table with a minus sign. Used as it is, it would add the spending back and not take it away. So it is left out, and the cash left over cannot be worked out until the figure is put right.' : 'What it spent on equipment and building products in this year has not been found yet, so the cash left over cannot be worked out. Until it is, this map stops here.' });
    edges.push({ from: 'ops', to: 'capex', label: 'not known' });
  }
  for (const x of r.uses) {
    nodes.push({ id: x.id, kind: 'cash', col: 4, label: USE_LABELS[x.id], value: m(x.value), sub: flows ? `${ofCash(x.value)} for every 100 of cash produced` : '', basis: basisOf(x), source: x.source, detail: `${USE_DETAILS[x.id]}${x.note ? ` ${x.note}` : ''}` });
    // Nothing can flow out of a shortfall. What was paid out all the same was paid for with money raised or savings, further down.
    if (!r.capex) edges.push({ from: 'ops', to: x.id, ...share(x.value) });
    else if (r.left > 0) edges.push({ from: 'left', to: x.id, ...share(x.value, covered ? ofLeft(x.value) : '') });
  }
  const extras = r.raised.map((x) => ({ ...x, label: USE_LABELS[x.id], detail: USE_DETAILS[x.id], kind: 'revenue', basis: basisOf(x) }));
  // What is left after everything shown is only called savings when the cash on hand says so too. Otherwise the map says
  // what is left, what the cash on hand actually did, and that the difference is something it does not show.
  const either = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs.at(-1)}`);
  const badly = r.wrong.filter((id) => USE_NAMES[id]);
  const signs = badly.length ? `The figure in the numbers table for ${joinAnd(badly.map((id) => USE_NAMES[id]))} has the wrong sign, so it is left out until it is put right.` : '';
  const notIn = r.unrecorded.map((id) => USE_NAMES[id]);
  const notInWords = notIn.length > 3 ? `${notIn.slice(0, 3).join(', ')} and others` : joinAnd(notIn); // short enough that the sentence it sits in is never cut
  const rose = (v) => `${v >= 0 ? 'rose' : 'fell'} by ${size(v)}`;
  let tail = '';
  if (r.kept !== null) {
    const src = [...new Set(r.sources)];
    const basis = guess(r.ops, r.capex, ...r.uses, ...r.raised);
    const worked = 'It is worked out by taking the other boxes away from the cash left over.';
    const gone = r.unexplained === null ? '' : r.unexplained < 0
      ? `The difference of ${size(r.unexplained)} went on things this map does not show${notIn.length ? `, such as ${notInWords}, which the numbers table does not have for this year` : ', such as lease payments, a fall in what its investments are worth or currency moves'}.`
      // Its cash on hand already counts the investments it could sell, so selling some explains nothing.
      : `The difference of ${size(r.unexplained)} came from things this map does not show, such as ${either([...r.unraised.map((id) => (id === 'debt-raised' ? 'new loans' : 'new shares')), ...(r.uses.some((x) => x.id === 'acquisitions') ? ['cash and investments that came with a business it bought'] : []), 'gains on its investments', 'currency moves'].slice(0, 3))}.`;
    const unchecked = [`Whether it ${r.kept >= 0 ? 'went into' : 'came out of'} its savings cannot be checked here: the numbers table does not have the cash on hand at both ends of the year.`, notIn.length && r.kept >= 0 ? `Nothing is recorded for ${notInWords}, so some of it may have gone there.` : ''];
    // Whole sentences, the ones a reader needs most first. A figure left out for its sign changes the sum, so that comes before how the sum was done.
    const inFull = (first, ...then) => asMany([first, signs, ...then, worked].filter(Boolean), LIMITS.detail);
    const agreed = r.moved === null ? '' : `The cash on hand ${rose(r.moved)} over the year, which agrees.`;
    if (r.kept >= 0) {
      const sure = r.agrees;
      nodes.push({ id: 'kept', kind: 'cash', col: 4, label: sure ? 'Added to its savings' : 'Left after what is shown', value: m(r.kept), sub: sure || r.moved === null ? '' : `the cash on hand ${rose(r.moved)}`, basis, source: src, detail: inFull('What remains after everything else on this map.', ...(sure ? [agreed] : r.moved === null ? unchecked : [`${r.moved < 0 ? 'It did not go into its savings' : r.moved < r.kept ? 'Not all of it went into its savings' : 'Its savings rose by more than this'}: the cash on hand ${rose(r.moved)} over the year.`, gone])) });
      // Only what the cash left over did not pay out comes from there. Money that was raised has a link of its own, below.
      const over = r.left - r.spent;
      if (over > 0 || !r.raised.length) edges.push({ from: 'left', to: 'kept', ...share(Math.max(0, over), ofLeft(Math.max(0, over))) });
      tail = sure ? `${m(r.kept)} was added to its savings` : r.moved === null ? `${m(r.kept)} is left after what is shown here` : `${m(r.kept)} is left after what is shown here, and the cash on hand ${rose(r.moved)}, so ${size(r.unexplained)} ${r.unexplained < 0 ? 'went on' : 'came from'} things this map does not show`;
    } else {
      const sure = r.agrees;
      extras.push({ id: 'kept', label: sure ? 'Taken from its savings' : 'Paid for from elsewhere', value: -r.kept, kind: sure ? 'cash' : 'question', basis, source: src, detail: sure ? inFull('The business paid out more than it had left over, so the rest came from cash it already held.', agreed)
        : inFull(`The boxes on this map come to ${size(r.kept)} more than the cash left over.`, ...(r.moved === null ? unchecked : [`${r.moved >= 0 ? 'It did not come out of its savings' : r.moved > r.kept ? 'Only part of it came out of its savings' : 'Its savings fell by more than this'}: the cash on hand ${rose(r.moved)} over the year.`, gone])) });
      tail = sure ? `${m(-r.kept)} came out of its savings` : r.moved === null ? `the boxes here come to ${m(-r.kept)} more than the cash left over` : `the boxes here come to ${m(-r.kept)} more than the cash left over, and the cash on hand ${rose(r.moved)}, so ${size(r.unexplained)} ${r.unexplained < 0 ? 'went on' : 'came from'} things this map does not show`;
    }
  }
  // Where money raised, and savings, went. First they fill the gap the equipment spending left, then they pay for what was paid out beyond the
  // cash left over, and what is still there goes into its cash. Each link carries only its own part. Money has no name on it: where the cash
  // left over paid for some of the payouts, the map says these helped with the biggest, and does not pretend to know which paid for which.
  for (const x of extras) nodes.push({ id: x.id, kind: x.kind, col: 3, label: x.label, value: m(x.value), basis: x.basis, source: x.source, detail: x.detail });
  if (r.left === null) for (const x of extras) edges.push({ from: x.id, to: 'ops', label: 'came in as well', ...asMuch(x.value) });
  else {
    const byValue = (a, b) => b.value - a.value;
    const uses = [...r.uses].sort(byValue);
    const beyond = Math.max(0, r.spent - Math.max(0, r.left));
    const sinks = [...(short ? [{ id: 'left', need: -r.left, label: 'filled the gap' }] : []), ...(r.left > 0 ? (beyond > 0 ? [{ id: uses[0].id, need: beyond, label: 'helped pay for' }] : []) : uses.map((x) => ({ id: x.id, need: x.value, label: 'helped pay for' })))];
    for (const x of [...extras.filter((e) => e.id !== 'kept').sort(byValue), ...extras.filter((e) => e.id === 'kept')]) {
      let there = x.value;
      for (const s of sinks) {
        const part = Math.min(there, s.need);
        if (!(part > 1e-9)) continue;
        edges.push({ from: x.id, to: s.id, label: s.label, ...asMuch(part, x.value) });
        there -= part; s.need -= part;
      }
      const all = there >= x.value - 1e-9;
      if (there > 1e-9 && nodes.some((n) => n.id === 'kept' && n.col === 4)) edges.push({ from: x.id, to: 'kept', label: r.agrees ? (all ? 'went into its cash' : 'the rest went into its cash') : all ? 'adds to what is left' : 'the rest', ...asMuch(there, x.value) });
    }
  }
  const went = [...[...r.uses].sort((a, b) => b.value - a.value).map((x) => `${m(x.value)} ${({ acquisitions: 'bought other businesses', dividends: 'went out as dividends', buybacks: 'bought back shares', 'debt-repaid': 'repaid loans', 'interest-paid': 'was paid as interest' })[x.id]}`)];
  const start = loss ? `The accounts show a loss of ${size(r.profit.value)} for the ${when}` : `The accounts show a profit of ${m(r.profit.value)} for the ${when}`;
  const arrived = burn ? `Running the business used up ${size(r.ops.value)} of cash` : `The cash that came in from running the business was ${m(r.ops.value)}, ${beside}`;
  const took = extras.filter((x) => x.id !== 'kept');
  // Every sum in this step is whole. When there are too many payouts to name, the smallest give way and the step says how many there are.
  const restWords = () => {
    const tookIn = took.length ? `It ${went.length ? 'also ' : ''}took in ${took.map((x) => `${m(x.value)} from ${x.id === 'debt-raised' ? 'new loans' : 'selling new shares'}`).join(' and ')}.` : '';
    const say = (n) => [went.length ? `${cap(went.slice(0, n).join('; '))}${n < went.length ? `; ${count(went.length - n, 'smaller payment is', 'smaller payments are')} on the map` : ''}.` : '', tookIn, tail ? `${cap(tail)}.` : ''].filter(Boolean);
    let n = went.length;
    while (n > 1 && say(n).join(' ').length > LIMITS.step) n--;
    return asMany(say(n), LIMITS.step);
  };
  const walkthrough = [
    { title: loss ? 'Start with the loss' : 'Start with profit', focus: ['profit'], text: `${start}. ${loss ? 'A loss is not the same as money leaving the bank' : 'Profit is not money in the bank'}: it counts sales not yet paid for, and spreads the cost of big purchases over many years.` },
    { title: burn ? 'What it used up' : 'What actually arrived', focus: ['ops'], text: asMany([`${arrived}.`, burn ? 'A business in that position pays for everything else from its savings or from outside.' : r.notes[0] || 'When the two stay close year after year, the profit can be trusted more.'], LIMITS.step) },
    r.capex
      ? { title: 'What it had to spend first', focus: ['capex', 'left'], text: short && burn ? `On top of the ${size(r.ops.value)} the business used up, ${m(r.capex.value)} went on equipment and building products. Together that is ${size(r.left)} that had to come from its savings or from outside.` : short ? `Before anything else, ${m(r.capex.value)} went on equipment and building products. That was ${size(r.left)} more than the business produced, so the gap had to come from its savings or from outside.` : `Before anything else, ${m(r.capex.value)} went on equipment and building products. That left ${m(r.left)}. This is the cash it is free to use, though loans and other promises still come out of it.` }
      : { title: 'What it had to spend first', focus: ['capex'], text: r.wrong.includes('capex') ? 'What it spent on equipment and building products has the wrong sign in the numbers table, so the cash left over cannot be worked out. That figure is the next thing to put right.' : 'What it spent on equipment and building products is not in the numbers yet, so the cash left over cannot be worked out. That figure is the next thing to find.' },
    { title: 'Where the rest went', focus: [...r.uses.map((x) => x.id), 'kept', ...extras.map((x) => x.id)].filter((id) => nodes.some((n) => n.id === id)).concat(r.uses.length || r.kept !== null || extras.length ? [] : ['ops']), text: went.length || tail ? restWords() : 'Nothing else is recorded for this year: no dividends, share buy-backs, purchases of other businesses or loan repayments are in the numbers table.' }
  ];
  const lessons = r.notes.slice(1);
  if (lessons.length) walkthrough.push({ title: 'What to take from it', focus: [nodes.some((n) => n.id === 'left') ? 'left' : 'ops'], text: lessons.join(' ') });
  // "Of this much profit, that much arrived" only reads right when less arrived than was earned.
  const opening = loss ? `In the ${when} the accounts show a loss of ${size(r.profit.value)}, ${burn ? `and the business used up ${size(r.ops.value)} of cash` : `yet ${m(r.ops.value)} arrived as cash`}.` : burn ? `In the ${when} it made a profit of ${m(r.profit.value)}, but the business used up ${size(r.ops.value)} of cash.` : r.ops.value <= r.profit.value ? `Of ${m(r.profit.value)} of profit in the ${when}, ${m(r.ops.value)} arrived as cash.` : `Profit in the ${when} was ${m(r.profit.value)}, and ${m(r.ops.value)} arrived as cash.`;
  const summary = asMany([opening, r.capex ? `After ${m(r.capex.value)} spent on the business, ${short ? `it was ${size(r.left)} short` : `${m(r.left)} was left`}.` : '', went.length ? `${cap(went[0])}.` : ''].filter(Boolean), LIMITS.summary);
  return { errors: [], period: r.period, missing: r.missing, wrong: r.wrong, notes: r.notes, map: finish({ id: 'cash', title: 'Profit to cash', question: 'How much of the profit turned into cash, and where did the cash go?', summary, columns: ['Profit', 'Cash that came in', 'Spent on the business', 'What was left', 'Where it went'], nodes: nodes.map((n) => ({ sub: '', value: '', source: [], ...n })), edges, walkthrough }) };
}

// ---- What today's price needs ------------------------------------------------------------

/** The assumptions as plain numbers, the way the sums take them. */
export const plainAssume = (assume) => Object.fromEntries(Object.entries(assume || {}).map(([k, v]) => [k, v && typeof v === 'object' ? v.value : v]));
/** The same for the three cases: only what each one changes, without who set it or why. */
export const plainCases = (cases) => Object.fromEntries(Object.entries(cases || {}).map(([k, c]) => [k, c && c.set ? c.set : c]));

const NUDGE_LABEL = {
  growth: (to, what) => (to < 0 ? `If ${what} shrank ${-to}% a year` : to === 0 ? `If ${what} did not grow` : `If ${what} grew ${to}% a year`),
  return: (to) => `If an owner needed ${to}% a year`,
  margin: (to) => `If it kept only ${to} of every 100`,
  tax: (to) => `If tax took ${to}% of its profit`,
  invest: (to) => `If it had to put in ${to} per 100`,
  after: (to) => `If growth afterwards was ${to}%`,
  years: (to) => `If faster growth lasted ${yearsWords(to)}`,
  earns: (to) => `If it earned only ${to} of every 100`
};
const noneWords = (r) => (r.none === 'high' ? `more than the sums can reach` : r.none === 'low' ? `almost none` : `cannot be worked out`);
const yearsWords = (n) => `${n} year${n === 1 ? '' : 's'}`;

/** One sentence that states every assumption, so no answer on the map stands without them. */
export function assumeWords(a) {
  const base = `An owner needs ${a.return}% a year. Faster growth lasts ${yearsWords(a.years)}, then ${a.after}% a year for ever.`;
  return a.method === 'lender'
    ? `${base} It earns ${a.earns} on every 100 of shareholders' funds.`
    : `${base} It keeps ${a.margin} of every 100 of sales as profit, pays ${a.tax}% tax on it, and puts in ${a.invest} for every 100 of new yearly sales.`;
}

/** The documents the price of the shares comes from. */
const priceSources = (figs) => [...new Set(['price', 'shares', 'market-value'].flatMap((id) => list(latest(series(figs, id))?.source)))];

/** "sales grow 9% a year", "profit shrinks 3% a year", "sales stay level": a rate of growth as a clause. The number is shown as it was set. */
export const growWords = (g, lender, show = (x) => `${x}%`) => {
  const [what, s] = lender ? ['profit', 's'] : ['sales', ''];
  return g > 0 ? `${what} grow${s} ${show(g)} a year` : g < 0 ? `${what} shrink${s} ${show(-g)} a year` : `${what} stay${s} level`;
};
/** The same looking back: "sales grew 9% a year". */
const grewWords = (g, lender) => { const what = lender ? 'profit' : 'sales'; return g > 0 ? `${what} grew ${g}% a year` : g < 0 ? `${what} shrank ${-g}% a year` : `${what} did not grow`; };
/** A rate of growth as a thing: "growth of 9% a year", "a fall of 3% a year", "no growth". Never a minus sign. */
export const growthNoun = (g) => (g > 0 ? `growth of ${g}% a year` : g < 0 ? `a fall of ${-g}% a year` : 'no growth');

/**
 * What the price needs, in words. Usually one rate of growth earns it. But the sum does not always
 * rise with growth, so the answer can also be "none", "no rate earns it", "only up to this rate" or
 * "only between these two". `chip` fits a box, `line` is a whole clause, and `plain` says whether it
 * is the usual single rate.
 */
export function needWords(n, lender, a) {
  const what = lender ? 'profit' : 'sales';
  const s = lender ? 's' : '';
  const long = `for ${yearsWords(a.years)}`;
  // The sums never stop at the last year of the answer: growth after it is assumed as well. Where the answer is that no growth is needed, that has to be said beside it.
  const then = `as long as ${lender ? 'it' : 'they'} then ${a.after > 0 ? `grow${s} ${a.after}% a year` : `hold${s} level`}`;
  if (n.none === 'always') return { chip: 'none at all', line: `today's price is earned at every rate tried, even ${what} shrinking a fifth a year ${long}, ${then}`, plain: false };
  if (n.none === 'never' && n.edge === 'high') return { chip: 'more than 60% a year', line: `even 60% growth a year ${long} would not earn today's price`, plain: false, top: true };
  // When the sum is highest at the slowest rate tried, it would be higher still below it. So the claim is kept to what was tried.
  if (n.none === 'never' && n.edge === 'low') return { chip: 'no growth rate earns it', line: `no rate the sums try earns today's price, from shrinking a fifth a year to growing 60%`, plain: false, never: true, low: true };
  if (n.none === 'never') return { chip: 'no growth rate earns it', line: `no rate of growth earns today's price`, plain: false, never: true };
  if (n.shape === 'rises') {
    if (n.value > 0) return { chip: `${pc(n.value)} a year`, line: `${what} must grow ${pc(n.value)} a year ${long}`, plain: true };
    return n.value < 0 ? { chip: `none: could shrink ${pc(-n.value)}`, line: `today's price needs no growth ${long}: ${what} could shrink ${pc(-n.value)} a year, ${then}`, plain: false, spare: true } : { chip: 'none', line: `today's price is earned if ${what} stay${s} level ${long}, ${then}`, plain: false, spare: true };
  }
  if (n.shape === 'falls') return n.atMost > 0
    ? { chip: `no faster than ${pc(n.atMost)}`, line: `today's price is earned only if ${what} grow${s} no faster than ${pc(n.atMost)} a year ${long}`, plain: false }
    : n.atMost === 0 ? { chip: 'only without growth', line: `today's price is earned only if ${what} ${lender ? 'does' : 'do'} not grow ${long}`, plain: false }
      : { chip: `only if it shrinks ${pc(-n.atMost)}`, line: `today's price is earned only if ${what} shrink${s} ${pc(-n.atMost)} a year or faster ${long}`, plain: false };
  if (n.shape === 'band') {
    if (n.value >= 0) return { chip: `${pc(n.value)} to ${pc(n.atMost)} a year`, line: `today's price is earned only if ${what} grow${s} between ${pc(n.value)} and ${pc(n.atMost)} a year ${long}, and no faster`, plain: false };
    if (n.atMost <= 0) return { chip: `shrinking ${pc(-n.atMost)} to ${pc(-n.value)}`, line: `today's price is earned only if ${what} shrink${s} between ${pc(-n.atMost)} and ${pc(-n.value)} a year ${long}`, plain: false };
    return { chip: `${pc(-n.value)} fall to ${pc(n.atMost)} growth`, line: `today's price is earned only if, ${long}, ${what} neither shrink${s} more than ${pc(-n.value)} a year nor grow${s} more than ${pc(n.atMost)}`, plain: false };
  }
  return { chip: 'cannot be worked out', line: `what the price needs cannot be worked out from these numbers`, plain: false };
}

export const dragWords = (d) => (!d ? '' : d.kind === 'costly' ? `Each 100 put into growing brings back about ${d.rate} a year after tax (100 of new yearly sales costs ${d.cost} to build and brings back ${d.back}). An owner needs ${d.return} on each 100, so growing faster makes the business worth less.`
  : `It earns ${d.earns} on each 100 of its funds, too little beside the ${d.return}% an owner needs for growing to add anything.`);

/** The record of past growth in whole sentences, naming the year it runs to. Each stretch says for itself whether it grew or fell. */
export const grewLine = (hist, lender, brief = false) => {
  if (!hist.length) return '';
  const [what, it] = lender ? ['Profit', 'it'] : ['Sales', 'they'];
  const one = hist.find((h) => h.years === 1);
  const longer = hist.filter((h) => h.years > 1);
  const rest = brief ? longer.slice(-1) : longer;
  const moved = (rate) => (rate < 0 ? `fell ${pc(-rate)}` : rate === 0 ? 'did not change' : `grew ${pc(rate)}`);
  const over = (h) => (h.rate === 0 ? `did not change over the ${h.years} years` : `${moved(h.rate)} a year over the ${h.years} years`);
  const to = periodName(hist[0].to, hist[0].span === 'twelve' ? 'twelve' : 'year');
  return one ? `${what} ${moved(one.rate)} in the ${to}.${rest.length ? ` Up to then ${it} ${joinAnd(rest.map(over))}.` : ''}` : `Up to the ${to}, ${what.toLowerCase()} ${joinAnd(rest.map(over))}.`;
};

/** How fast it has grown, from the numbers table: the only track record there is. */
function grewBox(board, lender, hist, col) {
  const what = lender ? 'profit' : 'sales';
  const s = series(board.figures, what);
  if (!hist.length) {
    const why = noGrowthWhy(s);
    return { id: 'did', kind: 'question', col, label: 'How fast it has grown', sub: why === 'loss' ? 'no growth to measure from a loss' : 'needs an earlier year', detail: why === 'one' ? `The numbers table has only one year of ${what}, so past growth cannot be worked out. Add the year before and draw the map again.`
      : why === 'loss' ? `${cap(what)} was a loss, or nothing, in a year the growth would be measured from or to. Growth from a loss has no meaning, so past growth cannot be worked out from the numbers table as it stands.`
        : `No two readings of ${what} in the numbers table are a whole number of years apart, up to five, so past growth cannot be worked out. Add the year before the latest one and draw the map again.` };
  }
  const one = hist.find((h) => h.years === 1);
  const long = [...hist].reverse().find((h) => h.years > 1);
  const to = MON(hist[0].to);
  const newest = latest(s);
  const twelve = latestTwelve(s);
  const stale = twelve && twelve.to !== hist[0].to ? ` In the twelve months to ${MON(twelve.to)}, ${what} ${twelve.rate < 0 ? `fell ${pc(-twelve.rate)}` : twelve.rate > 0 ? `grew ${pc(twelve.rate)}` : 'stayed level'} against the twelve months before them.`
    : newest.period !== hist[0].to ? ` The newest reading, for the ${periodName(newest.period, spanOf(s, newest.period) === 'twelve' ? 'twelve' : 'year')}, ${newest.value <= 0 || s.points.some((x) => monthsApart(x.period, newest.period) === 12) ? 'is not set against the year before it, because growth from or to a loss has no meaning' : 'has no reading a year before it to compare with'}.` : '';
  // "The latest year" is only said when it is. When a year or more has gone by since, the year is named.
  const gone = monthsApart(hist[0].to, newest.period) >= 12;
  // The readings the record rests on. An estimate among them makes the record an estimate too, and it is marked so.
  const used = [...new Set(hist.flatMap((h) => [h.from, h.to]))].map((p) => s.points.find((x) => x.period === p)).filter(Boolean);
  const basis = used.some((x) => x.basis === 'estimate') ? 'estimate' : 'reported';
  const rate = (h, tail) => (h.rate < 0 ? `fell ${pc(-h.rate)}${tail}` : `${pc(h.rate)}${tail}`);
  const latestYear = one ? [...(gone ? [] : [rate(one, ' in the latest year')]), rate(one, ' in the year')].find((t) => t.length <= LIMITS.value) || rate(one, '') : '';
  return { id: 'did', kind: 'evidence', col, label: 'How fast it has grown', value: one ? latestYear : rate(long, ' a year'), sub: one ? `to ${to}${long ? `; ${rate(long, ` a year over ${long.years} years`)}` : ''}` : `over the ${long.years} years to ${to}`, basis, source: [...new Set(used.flatMap((x) => list(x.source)))], detail: `${grewLine(hist, lender)} This is worked out from the numbers table${basis === 'estimate' ? ', and one of the figures it rests on is an estimate' : ''}.${stale} The past is not a promise, but it is the only track record there is.` };
}

export function priceMap(board) {
  const a = plainAssume(board.assume);
  const r = priceNeeds(board.figures, a);
  if (r.errors.length) return { errors: r.errors };
  const u = r.unit;
  const m = (v) => withUnit(v, u);
  const cur = u.split(/\s+/)[0];
  const lender = r.method === 'lender';
  const what = lender ? 'profit' : 'sales';
  const when = periodName(r.period, r.span === 'twelve' ? 'twelve' : 'year');
  const span = yearsWords(a.years);
  const nodes = [];
  const edges = [];
  const priceSrc = priceSources(board.figures);
  const quote = latest(series(board.figures, 'price'));
  const priceText = r.price !== null ? withUnit(r.price, cur, exact) : '';
  if (r.price !== null) {
    const count = r.counted ? [exact(r.shares), series(board.figures, 'shares').unit.replace(/\s*shares$/i, '')].filter(Boolean).join(' ') : '';
    nodes.push({ id: 'price', kind: 'price', col: 0, label: 'Share price', value: priceText, sub: MON(quote.period), basis: quote.basis === 'estimate' ? 'estimate' : 'reported', source: list(quote.source), detail: 'What one share cost on that day. Everything on this map starts here. It asks what the business must do for this price to be earned, not whether the price is right.' });
    nodes.push({ id: 'whole', kind: 'price', col: 1, label: 'All the shares together', value: m(r.marketValue), sub: r.counted ? '' : MON(r.priceDate), basis: r.priceBasis === 'estimate' ? 'estimate' : r.counted ? 'worked' : 'reported', source: priceSrc, detail: `${r.counted ? `The share price times the number of shares (${count}).` : 'What all the shares together cost on that day, as the source gives it. The number of shares is not in the numbers table, so it is not worked out from the share price.'} This is what the stock market says the whole company is worth to its shareholders today.` });
    edges.push({ from: 'price', to: 'whole', label: r.counted ? 'times every share' : '' });
  } else nodes.push({ id: 'whole', kind: 'price', col: 0, label: 'Price of the whole company', value: m(r.marketValue), sub: MON(r.priceDate), basis: r.priceBasis, source: priceSrc, detail: 'What all the shares together cost on that day. Everything on this map starts here. It asks what the business must do for this price to be earned, not whether the price is right.' });
  let top = 'whole';
  if (!lender) {
    // Cash can be more than the shares and the loans together. Then the business itself is priced at less than nothing, and the box says that in words.
    const under = r.target <= 0;
    nodes.push({ id: 'biz', kind: 'price', col: 1, label: 'The business itself', value: under ? 'less than nothing' : m(r.target), basis: r.targetBasis, source: r.sources, detail: `Whoever bought every share would also get its cash (${m(r.cash)})${r.debt > 0 ? ` and take on its loans (${m(r.debt)}). Take the cash off and add the loans` : '. It has no loans to take on. Take the cash off'}, and the business alone is priced at ${under ? `less than nothing: its cash is ${m(-r.target)} more than ${r.debt > 0 ? 'its shares and its loans together' : 'all its shares'} cost` : m(r.target)}.${datesApart(r)}` });
    edges.push({ from: 'whole', to: 'biz', label: r.debt > 0 ? 'less cash, plus loans' : 'less cash' });
    top = 'biz';
  }
  const g = r.needs.growth;
  const need = needWords(g, lender, a);
  const drag = dragWords(r.drag);
  const best = g.best ? growWords(g.best.growth, lender, pc) : '';
  const stuck = !!need.never || g.shape === 'falls' || g.shape === 'band'; // growing faster stops helping somewhere in the range
  // A lender's sums start from what its funds make at the assumed rate. When that is not the profit it reported, the map says so, and growth is not set against the record as if it were.
  const shifted = lender && r.start && Math.abs(r.start.profit - r.start.reported) > 0.005 * Math.abs(r.start.reported);
  const peak = g.best ? (need.low ? `The sum is higher the faster ${what} shrink${lender ? 's' : ''}, and even at a fall of a fifth a year ${lender ? 'what its shareholders can be paid' : 'the business'} comes to ${g.best.value > 0 ? m(g.best.value) : 'less than nothing'}, against the ${m(r.target)} it is priced at.`
    : `The sum is highest when ${best}, and even then ${lender ? 'what its shareholders can be paid' : 'the business'} comes to ${g.best.value > 0 ? m(g.best.value) : 'less than nothing'}, against the ${m(r.target)} it is priced at.`) : '';
  const growPlain = (need.plain ? `With the assumptions on this map, ${what} must grow this fast every year for ${span} for today's price to be earned. Slower, and an owner earns less than the ${a.return}% a year assumed. Faster, and more. This is what the price requires. It is not a forecast, and not what the shares are worth.`
    : need.spare ? `With the assumptions on this map, ${need.line}. An owner would still earn the ${a.return}% a year assumed. Check the assumptions before reading anything into that.`
    : g.none === 'always' ? `With the assumptions on this map, ${need.line}. Check the assumptions before reading anything into that.`
    : need.top ? `With the assumptions on this map, even 60% growth a year for ${span} would not earn today's price. Either the assumptions are too harsh for this business, or the price expects something the sums do not capture.`
    // Whole sentences only. The reason growing does not help is kept before where the sum peaks, so it is the last thing to give way.
    : need.never ? asMany([`With the assumptions on this map, ${need.line}.`, drag, peak].filter(Boolean), LIMITS.detail)
    : asMany([`With the assumptions on this map, ${need.line}.`, drag, 'Check the assumptions before reading anything into that.'].filter(Boolean), LIMITS.detail));
  // When the sums start from a profit it did not report, that is the first thing the box says after the answer, in whole sentences that fit.
  const growShifted = shifted ? asMany([`With the assumptions on this map, ${need.line}.`, `That is counted from ${m(r.start.profit)} a year: what its funds would make at the ${a.earns} on each 100 assumed. It reported ${m(r.start.reported)}, which is ${per(r.today.earns)} on each 100.`, stuck ? drag : '', need.plain ? 'This is what the price requires. It is not a forecast, and not what the shares are worth.' : 'Check the assumptions before reading anything into that.'].filter(Boolean), LIMITS.detail) : '';
  nodes.push({ id: 'grow', kind: 'needs', col: 2, label: `${lender ? 'Profit' : 'Sales'} growth it needs`, value: need.plain ? `${need.chip} for ${span}` : need.chip, sub: a.after > 0 ? `then ${a.after}% a year for ever` : 'then level for ever', basis: r.needBasis, source: r.sources, detail: growShifted || growPlain });
  edges.push({ from: top, to: 'grow', label: 'needs' });
  const hasYears = typeof a.growth === 'number' && r.needs.years.none !== 'worse';
  if (typeof a.growth === 'number') {
    const k = lender ? r.needs.earns : r.needs.margin;
    const held = grewWords(a.growth, lender);
    nodes.push({ id: 'keep', kind: 'needs', col: 2, label: lender ? 'Or what it must earn' : 'Or the profit it must keep', value: k.value !== undefined ? `${per(k.value)} of every 100` : noneWords(k), sub: `if ${held}`, basis: r.needBasis, source: r.sources, detail: `The same sum turned round. If ${held} for ${span}, this is ${lender ? "what it would have to earn on each 100 of shareholders' funds" : 'how much of each 100 of sales it would have to keep as profit from running the business'} for today's price to be earned.${lender ? ' Its profit is then counted from what its funds would make at that rate.' : ''}` });
    edges.push({ from: top, to: 'keep', label: 'or' });
    if (hasYears) {
      const y = r.needs.years;
      nodes.push({ id: 'long', kind: 'needs', col: 2, label: 'Or how long it must last', value: y.value !== undefined ? yearsWords(y.value) : y.none === 'already' ? 'no years needed' : 'more than 40 years', sub: `at ${a.growth}% a year`, basis: r.needBasis, source: r.sources, detail: y.none === 'already' ? `With the other assumptions as they are, today's price is earned even if the faster growth never comes and ${what} grow${lender ? 's' : ''} ${a.after}% a year from the start. Check the assumptions before reading anything into that.` : `If ${held} and the other assumptions stay as they are, this is how many years the faster growth must last before it slows to ${a.after}% a year.` });
      edges.push({ from: top, to: 'long', label: 'or' });
    }
  }
  const hist = r.today.growth;
  nodes.push(grewBox(board, lender, hist, 3));
  if (hist.length && need.plain && !shifted) {
    const longest = [...hist].reverse()[0]; // the longest stretch there is
    // The two are compared as they are shown. A gap too small to show is not called faster or slower.
    const same = pc(longest.rate) === pc(g.value);
    edges.push(same ? { from: 'did', to: 'grow', label: 'about the same' } : { from: 'did', to: 'grow', kind: longest.rate > g.value ? 'supports' : 'threatens', label: longest.rate > g.value ? 'has been faster' : 'has been slower' });
  } else edges.push({ from: 'did', to: 'grow', label: 'for comparison' });
  const now = lender ? r.today.earns : r.today.margin;
  const nowWords = now === null ? '' : now < 0 ? `It loses ${per(-now)} on every 100 of ${lender ? "shareholders' funds" : 'sales'} today` : `It ${lender ? 'earns' : 'keeps'} ${per(now)} of every 100 today`;
  if (now !== null) {
    // Profit from running the business may not be in the table for the very period the sums start from. Then the box says which period it is for.
    const kept = lender ? when : periodName(r.today.marginPeriod, r.today.marginSpan === 'twelve' ? 'twelve' : 'year');
    const older = !lender && r.today.marginPeriod !== r.period ? ` It is not in the numbers table for the ${when}, which is where the sums start.` : '';
    nodes.push({ id: 'keeps', kind: 'evidence', col: 3, label: lender ? 'What it earns today' : 'What it keeps today', value: now < 0 ? `a loss of ${per(-now)} per 100` : `${per(now)} of every 100`, basis: r.today.from.basis, source: r.today.from.source, detail: lender ? `Profit after tax for the ${when} on each 100 of shareholders' funds as they stood on ${MON(r.start.fundsDate)}. The sums assume ${a.earns}.` : `Profit from running the business, after wear and tear and before interest and tax, on each 100 of sales in the ${kept}.${older} The sums assume ${a.margin}.` });
    edges.push({ from: 'keeps', to: nodes.some((n) => n.id === 'keep') ? 'keep' : 'grow', label: "today's level" });
  }
  const profitYear = r.today.profitPeriod ? periodName(r.today.profitPeriod, r.today.profitSpan === 'twelve' ? 'twelve' : 'year') : '';
  if (r.today.multiple !== null) {
    const past = r.today.past;
    const peers = amongPeers(r.today.multiple, board.peers);
    const lead = `The price of all the shares divided by profit after tax for the ${profitYear}. A low number is not a bargain by itself: a business that grows slower or is riskier earns a lower one.`;
    // Rivals are named whole or not at all: a name with its figures cut off says nothing.
    let rivals = '';
    if (peers) {
      const each = peers.rows.map((x) => `${x.name} ${fmt(x.multiple)}${typeof x.growth === 'number' ? ` (growing ${x.growth}% a year)` : ''}`);
      let n = each.length;
      const say = (k) => ` Rivals: ${each.slice(0, k).join(', ')}${k < each.length ? `, and ${word(each.length - k)} more` : ''}.`;
      while (n > 1 && lead.length + say(n).length > LIMITS.detail) n--;
      rivals = say(n);
    }
    nodes.push({ id: 'mult', kind: 'evidence', col: 3, label: `Price for each 1 of yearly profit`, value: `${fmt(r.today.multiple)} times`, sub: past ? `its own past: ${signed(past.low)} to ${signed(past.high)}, middle ${signed(past.middle)}` : '', basis: r.today.multipleBasis, source: [...new Set([...priceSrc, ...list(latest(series(board.figures, 'profit'))?.source), ...list(board.peers).flatMap((x) => list(x.source))])], detail: `${lead}${rivals}` });
    edges.push({ from: 'mult', to: 'whole', label: 'another way to see it' });
  }
  const setBy = Object.entries(board.assume || {}).filter(([, v]) => v && v.by === 'investor').map(([k]) => k);
  nodes.push({ id: 'assume', kind: 'assumed', col: 4, label: 'The assumptions', sub: 'change one and the answer moves', basis: 'assumed', detail: `${assumeWords(a)} The sums start from the ${when}.${setBy.length ? ` You set ${setBy.map((k) => `"${k}"`).join(' and ')} yourself.` : ''} Open Numbers to see who set each one and why.` });
  edges.push({ from: 'assume', to: 'grow', label: 'decides' });
  // What a changed assumption does to the answer, in a few words and in a clause. The map's own answer is only called a rate when it is one.
  const then = (n, set) => {
    const all = { ...a, ...set };
    const w = needWords(n, lender, all);
    const none = w.spare || n.none === 'always';
    return { chip: w.plain ? `needs ${w.chip}` : none ? `no growth for ${yearsWords(all.years)}` : w.chip, line: w.plain && need.plain ? `the growth needed moves from ${pc(g.value)} to ${pc(n.value)} a year` : w.plain ? `${what} would have to grow ${pc(n.value)} a year for ${yearsWords(all.years)}` : w.line };
  };
  // What a lender makes follows what it earns on its funds. So a change in that moves the profit its growth is counted from too, and the answer means nothing without it.
  const nudge = (x) => { const t = then(x.need, { [x.key]: x.to }); return x.key === 'earns' ? { ...t, line: `${t.line}, counted from ${m((r.start.profit * x.to) / x.from)} of profit a year and not ${m(r.start.profit)}` } : t; };
  const beside = need.plain ? `not ${need.chip}` : `the map's answer: ${need.chip}`;
  // Nudges are set against a single rate. When the answer is not one (none needed, or no rate earns it), they would only confuse.
  const leans = need.plain ? r.sens.filter((x) => x.move !== 0) : [];
  const shown = leans.slice(0, 2);
  for (const x of shown) {
    const id = `if-${x.key}`;
    const to = nudge(x);
    nodes.push({ id, kind: 'assumed', col: 4, label: NUDGE_LABEL[x.key](x.to), value: to.chip, sub: beside, basis: r.needBasis, detail: `Everything else left as it is: if ${x.words} ${x.to} and not ${x.from} (${x.unit}), ${to.line}. Of all the assumptions, this is ${x === shown[0] ? 'the one' : 'the next one'} the answer leans on most.` });
    edges.push({ from: id, to: 'grow', kind: x.move > 0 ? 'threatens' : 'supports' });
  }
  // A what-if that changes the growth held fixed asks a different question: not how fast it must grow, but what it must then keep.
  const answer = (w, alt) => {
    if (!('growth' in w.set)) { const t = then(alt.needs.growth, w.set); return lender && 'earns' in w.set ? { ...t, line: `${t.line}, counted from the ${m(alt.start.profit)} of profit a year its funds make at that rate` } : t; }
    const k = lender ? alt.needs.earns : alt.needs.margin;
    const verb = lender ? 'earn' : 'keep';
    const had = lender ? alt.assume.earns : alt.assume.margin;
    const held = grewWords(w.set.growth, lender);
    return k.value !== undefined ? { chip: `${verb} ${per(k.value)} of 100`, line: `if ${held}, it would need to ${verb} ${per(k.value)} of every 100, against the ${had} assumed` }
      : k.none === 'low' ? { chip: 'almost any profit', line: `if ${held}, the price would be earned at almost any level of profit` }
        : { chip: 'no profit level earns it', line: `if ${held}, no level of profit the sums can reach would earn the price` };
  };
  const tried = list(board.whatifs).slice(-3).map((w) => ({ w, r: priceNeeds(board.figures, { ...a, ...w.set }) })).filter((x) => !x.r.errors.length);
  for (const { w, r: alt } of tried) {
    const closing = "The map's own answer is unchanged.";
    const who = w.by === 'investor' ? 'You asked' : 'Tried';
    const ans = answer(w, alt);
    const changed = Object.entries(w.set).filter(([k]) => k !== 'growth').map(([k, v]) => `${ASSUME[k].name[0].toLowerCase()}${ASSUME[k].name.slice(1)} ${v}`);
    // Growth is what this map works out, so a what-if on growth is answered the other way round, and the box says so.
    const rest = (n) => { const also = `${changed.slice(0, n).join('; ')}${n < changed.length ? `; and ${word(changed.length - n)} more` : ''}`; return `${'growth' in w.set ? `Growth is what this map works out, so the question is turned round: ${ans.line}.${also ? ` Also changed for this case: ${also}.` : ''}` : `Changed for this case only: ${also}. Then ${ans.line}.`} ${closing}`; };
    // The words of the question give way before the answer to it does.
    let n = changed.length;
    while (n > 1 && rest(n).length > LIMITS.detail - 90) n--;
    const told = rest(n);
    const said = `${who}: "${fit(w.said, Math.max(30, LIMITS.detail - told.length - who.length - 6))}". ${told}`;
    nodes.push({ id: w.id, kind: 'whatif', col: 4, label: w.label, value: ans.chip, sub: 'growth' in w.set ? `the sums assume ${lender ? a.earns : a.margin}` : beside, basis: alt.needBasis, detail: said });
    edges.push({ from: w.id, to: 'grow', label: 'what if' });
  }
  // The three cases have a map of their own. This one only points to it.
  const range = Object.keys(board.cases || {}).length ? valueCases(board.figures, a, plainCases(board.cases)) : null;
  const ranged = !!range && !range.errors.length;
  if (ranged) {
    const [low, , high] = range.cases;
    const scale = range.perShare ? '' : u.slice(cur.length).trim();
    const whose = `${range.perShare ? 'a share' : `${scale ? `${scale}, ` : ''}all the shares`}, careful to hopeful`;
    const span2 = `${curSign(cur)}${exact(low.shown, u)} to ${exact(high.shown, u)}`;
    // Both ends are shown whole. When they do not fit side by side, the lower one moves to the line beneath.
    const fits = span2.length <= LIMITS.value;
    nodes.push({ id: 'range', kind: 'worth', col: 0, label: 'Over three cases', value: high.nothing ? 'nothing in any case' : low.nothing ? `nothing to ${curSign(cur)}${exact(high.shown, u)}` : fits ? span2 : `up to ${curSign(cur)}${exact(high.shown, u)}`, sub: !high.nothing && !low.nothing && !fits ? `from ${curSign(cur)}${exact(low.shown, u)}, ${whose}` : whose, basis: range.basis, source: range.sources, see: { map: 'value' }, detail: `Three cases for how the business could do, careful to hopeful, each worked out on a map of its own. Today's price is ${PLACE[range.place]}. It is a range that follows from assumptions, not a forecast and not a target.` });
    edges.push({ from: 'range', to: nodes[0].id, label: 'set beside it' });
  }
  const lead = leans[0];
  const k = typeof a.growth === 'number' ? (lender ? r.needs.earns : r.needs.margin) : null;
  const grew = grewLine(hist, lender);
  const walkthrough = [
    { title: 'Start with the price', focus: ['price', 'whole', 'biz'], text: `${r.price !== null ? `One share costs ${priceText}. ` : ''}All the shares together cost ${m(r.marketValue)}.${lender ? '' : r.target <= 0 ? ' Its cash is more than that, so the business itself is priced at less than nothing.' : ` With its cash taken off${r.debt > 0 ? ' and its loans added' : ''}, the business itself is priced at ${m(r.target)}.`} This map does not say whether that is cheap or dear. It asks what the business has to do to earn it.` },
    { title: 'What the price needs', focus: ['grow', 'keep', 'long'], text: asMany([`Under the assumptions on the right, ${need.line}.`, shifted ? `That is counted from ${m(r.start.profit)}, the profit its funds would make at the rate assumed, not the ${m(r.start.reported)} it reported.` : '', stuck ? drag : '', k && k.value !== undefined ? `If ${grewWords(a.growth, lender)}${need.plain ? ' instead' : ''}, it would need to ${lender ? 'earn' : 'keep'} ${per(k.value)} of every 100${hasYears && r.needs.years.value !== undefined ? `, or keep growing for ${yearsWords(r.needs.years.value)}` : ''}.` : ''].filter(Boolean), LIMITS.step) },
    { title: 'Against what it has done', focus: ['did', 'keeps', 'mult'], text: asMany([grew || 'Past growth is not in the numbers yet.', nowWords ? `${nowWords}; the sums assume ${lender ? a.earns : a.margin}.` : '', r.today.multiple !== null ? `The shares cost ${fmt(r.today.multiple)} times its profit for the ${profitYear}.` : ''].filter(Boolean), LIMITS.step) },
    { title: 'What the answer rests on', focus: ['assume', ...shown.map((x) => `if-${x.key}`), ...tried.map((x) => x.w.id)], text: asMany([`Nothing here is a forecast. ${assumeWords(a)}`, lead ? `The one that matters most: if ${lead.words} ${lead.to} and not ${lead.from}, ${nudge(lead).line}.` : ''].filter(Boolean), LIMITS.step) },
    { title: 'What it does not say', focus: ['grow', 'range'], text: `This is one way the price could be earned, not the only one, and not a view on what the shares are worth. Whether the business can do this, for this long, is the judgement the other maps are there to inform.${ranged ? ' What a share comes to in three cases is on a map of its own.' : ''}` }
  ];
  const at = `At ${r.price !== null ? `${priceText} a share` : m(r.marketValue)}, and under the assumptions shown, `;
  // The last sentence is never the one to go: when the figures are long, the record of past growth gives way.
  const head = `${at}${need.line}.`;
  const closing = 'This is what the price requires, not a forecast.';
  const record = grewLine(hist, lender, true);
  // A lender whose sums start from a profit it did not report: the growth means nothing without that, so it is said before the record is.
  const from = shifted ? [`The sums start from ${m(r.start.profit)} of profit a year, not the ${m(r.start.reported)} it reported.`, `The sums start from ${m(r.start.profit)} a year, not the profit it reported.`] : [];
  const tries = shifted ? [`${head} ${from[0]} ${closing}`, `${head} ${from[1]} ${closing}`] : [record ? `${head} ${record} ${closing}` : ''];
  const summary = need.plain ? ([...tries, `${head} ${closing}`].find((t) => t && t.length <= LIMITS.summary) || `${head} ${closing}`)
    : [[head, 'Check the assumptions before reading anything into that.', from[0]], [head, 'Check the assumptions before reading anything into that.'], [head, 'Check the assumptions first.'], [head]].map((t) => t.filter(Boolean).join(' ')).find((t, i, all) => t.length <= LIMITS.summary || i === all.length - 1);
  return { errors: [], warnings: r.warnings, result: r, need, stuck, shifted, leans: leans.slice(0, 3).map((x) => ({ words: x.words, to: x.to, from: x.from, unit: x.unit, then: nudge(x) })), tried: tried.map((x) => ({ id: x.w.id, label: x.w.label, growth: x.r.needs.growth, words: answer(x.w, x.r) })), map: finish({ id: 'price', title: 'What the price needs', question: "What has to happen for today's share price to be earned?", summary, columns: ["Today's price", 'What that buys', 'What the price needs', 'What it has done', 'What the answer rests on'], nodes: nodes.map((n) => ({ sub: '', value: '', source: [], ...n })), edges: edges.map(({ label, ...e }) => (label ? { ...e, label } : e)), walkthrough }) };
}

// ---- What a share could be worth ------------------------------------------------------------

/** What today's price leaves in one case. Both are parts of what the case comes to, so they can be set side by side. */
export const roomWords = (c) => (c.nothing ? 'nothing is left for shareholders' : c.room > 0 ? `today's price leaves ${pc(c.room)} room for error` : c.room < -400 ? `today's price is about ${fmt(1 - c.room / 100)} times it` : c.room < 0 ? `today's price is ${pc(-c.room)} above it` : "the same as today's price");
/** Where today's price falls among the three cases. Said as a fact about the sums, never as a verdict on the shares. */
export const PLACE = {
  below: 'below what even the careful case comes to',
  careful: 'the same as what the careful case comes to',
  lower: 'between the careful case and the middle one',
  middle: 'the same as what the middle case comes to',
  upper: 'between the middle case and the hopeful one',
  hopeful: 'the same as what the hopeful case comes to',
  above: 'above what even the hopeful case comes to'
};
/** What one share (or the whole company) comes to in a case. */
export const comesTo = (r, v) => (v > 0 ? `about ${withUnit(v, r.perShare ? r.cur : r.unit, exact)}${r.perShare ? ' a share' : ''}` : 'nothing'); // already rounded to three digits, so shown as it stands

/** The cash and the loans are the newest there are. When those are from two different days, the map says so. */
const datesApart = (r) => (r.debt > 0 && r.cashDate && r.debtDate && r.cashDate.slice(0, 7) !== r.debtDate.slice(0, 7) ? ` The cash is as of ${MON(r.cashDate)}, the loans as of ${MON(r.debtDate)}.` : '');
/** Everything a case assumes, in words. */
const caseWords = (x, lender) => {
  const grow = growWords(x.growth, lender);
  const base = `${grow[0].toUpperCase()}${grow.slice(1)} for ${yearsWords(x.years)}, then grow${lender ? 's' : ''} ${x.after}% a year.`;
  return lender ? `${base} It earns ${x.earns} on every 100 of shareholders' funds.` : `${base} It keeps ${x.margin} of every 100 as profit, pays ${x.tax}% tax on that, and puts in ${x.invest} for every 100 of new yearly sales.`;
};
const youSaid = (said) => `You said: "${said}${/[.!?]$/.test(said) ? '' : '.'}"`;
/** Puts words of any length in front of a sentence that must be read in full. */
const before = (words, rest) => `${fit(words, LIMITS.detail - rest.length - 1)} ${rest}`;

export function valueMap(board) {
  const r = valueCases(board.figures, plainAssume(board.assume), plainCases(board.cases));
  if (r.errors.length) return { errors: r.errors };
  const lender = r.method === 'lender';
  const what = lender ? 'profit' : 'sales';
  const own = r.perShare ? r.cur : r.unit; // the unit a case comes out in
  const m = (v) => withUnit(v, r.unit);
  const each = (v) => comesTo(r, v);
  const chip = (v) => each(v).replace('about ', ''); // on a box there is only room for the figure; its "worked out" mark says the rest
  const cost = r.perShare ? withUnit(r.cost, r.cur, exact) : m(r.cost); // a share price is shown as it was put in
  const one = r.perShare ? 'a share' : 'the whole company';
  const [careful, middle, hopeful] = r.cases;
  const nodes = [];
  const edges = [];
  // What one point either way on the owner's return does. It is only called a great deal when it is.
  const turned = r.swing && r.swing.more && r.swing.less;
  const wide = turned && !middle.nothing && (r.swing.less.shown - r.swing.more.shown) / middle.shown >= 0.15;
  const swing = turned ? `${wide ? 'It matters a great deal' : 'It matters'}: if an owner needed ${r.swing.more.return}%, the middle case would come to ${r.swing.more.nothing ? 'nothing' : each(r.swing.more.shown)}, and at ${r.swing.less.return}%, to ${r.swing.less.nothing ? 'nothing' : each(r.swing.less.shown)}.` : '';
  nodes.push({ id: 'shared', kind: 'assumed', col: 0, label: 'The same in all three', value: `${r.assume.return}% a year`, sub: 'what an owner needs to earn', basis: 'assumed', detail: `What an owner needs to earn is about the owner, not the business, so every case asks for the same. ${swing} Anything a case does not change comes from the map "What the price needs". Change one of those and this map moves with it.`.replace(/ {2,}/g, ' ') });
  nodes.push(grewBox(board, lender, r.growth, 0));
  edges.push({ from: 'did', to: 'middle', label: 'to compare with' });
  // Why nothing is left in a case: the loans come to more than the business and its cash, or the business itself comes to nothing.
  const empty = (c) => (lender ? `In this case, what its shareholders can be paid over the years comes to nothing. That is what this case says, not a forecast.`
    : c.why === 'loans' ? (c.business > 0 ? `In this case the business comes to ${m(c.business)} today, and its loans (${m(r.debt)}) are more than that and its cash (${m(r.cash)}) together. Lenders are paid first, so there is nothing left for its shareholders. That is what this case says, not a forecast.`
      : `In this case the business itself comes to less than nothing today: what it must put in to grow is ${m(-c.business)} more than what it brings back. Its cash (${m(r.cash)}) does not cover that and its loans (${m(r.debt)}) as well, so there is nothing left for its shareholders. That is what this case says, not a forecast.`)
      : `In this case the business itself comes to less than nothing today: what it must put in to grow is more than what it brings back${r.cash > 0 ? `, by more than the ${m(r.cash)} of cash it holds` : ''}. So nothing is left for its shareholders. That is what this case says, not a forecast.`);
  for (const c of r.cases) {
    const mine = board.cases[c.key] || {};
    // A lender's case starts from what its funds make at the rate the case assumes. When that is not the profit it reported, the box says so.
    const shifted = lender && Math.abs(c.startProfit - r.reported) > 0.005 * Math.abs(r.reported);
    const start = shifted ? ` At that rate its funds make ${m(c.startProfit)} a year before any growth, against the ${m(r.reported)} it reported.` : '';
    nodes.push({ id: c.key, kind: 'case', col: 1, label: `The ${c.key} case`, value: growWords(c.set.growth, lender), sub: lender ? `earns ${c.all.earns} of every 100, for ${yearsWords(c.all.years)}` : `keeps ${c.all.margin} of every 100, for ${yearsWords(c.all.years)}`, basis: 'assumed', detail: before(mine.by === 'investor' ? youSaid(mine.said) : str(mine.why) || c.what, `${caseWords(c.all, lender)}${start}`) });
    edges.push({ from: 'shared', to: c.key, label: c === middle ? 'the same for each' : '' });
    const loans = r.debt > 0 ? `Take off its loans (${m(r.debt)}) and add its cash (${m(r.cash)})` : `It has no loans. Add its cash (${m(r.cash)})`;
    const parts = lender ? `In this case, what its shareholders can be paid over the years comes to ${m(c.business)} today` : `In this case the business comes to ${m(c.business)} today. ${loans}, and ${m(c.owners)} belongs to its shareholders`;
    const count = r.perShare ? [exact(r.shares), series(board.figures, 'shares').unit.replace(/\s*shares$/i, '')].filter(Boolean).join(' ') : '';
    nodes.push({ id: `${c.key}-worth`, kind: 'worth', col: 2, label: `In the ${c.key} case`, value: c.nothing ? 'nothing left' : chip(c.shown), sub: roomWords(c), basis: r.basis, source: r.sources, detail: c.nothing ? empty(c)
      : `${parts}${r.perShare ? `: ${each(c.shown)}, over ${count} shares` : ''}. It is an estimate that moves when the case moves. It is not a forecast, and not a price to aim for.` });
    edges.push({ from: c.key, to: `${c.key}-worth`, label: 'comes to' }, { from: `${c.key}-worth`, to: 'price', label: c.nothing ? 'nothing left' : c.room > 0 ? 'above the price' : c.room < 0 ? 'below the price' : 'the same' });
  }
  const quote = latest(series(board.figures, 'price'));
  const base = periodName(r.period, r.span === 'twelve' ? 'twelve' : 'year');
  // The share price is marked by what it is itself, as on the price map. The price of the whole company also rests on the share count.
  nodes.push({ id: 'price', kind: 'price', col: 3, label: r.perShare ? 'Share price' : 'Price of the whole company', value: cost, sub: MON(r.priceDate), basis: (r.perShare ? quote.basis : r.priceBasis) === 'estimate' ? 'estimate' : 'reported', source: r.perShare ? list(quote.source) : priceSources(board.figures), detail: `What ${one} cost on that day. It is ${PLACE[r.place]}. The sums start from the ${base}.${datesApart(r)} A price moves every day, so put in a newer one before leaning on the gaps shown here.` });
  const left = (c) => (c.nothing || c.room <= 0 ? 'none' : pc(c.room));
  nodes.push({ id: 'room', kind: 'room', col: 3, label: 'Room for error', value: `${left(middle)} in the middle case`, sub: `careful: ${left(careful)}; hopeful: ${left(hopeful)}`, basis: [r.basis, r.priceBasis].includes('estimate') ? 'estimate' : 'worked', source: r.sources, detail: `How far today's price sits below what a case comes to. It is often called a margin of safety. If a case comes to 100 and the price is 75, the case could be a quarter too kind and the price would still be covered. Careful case: ${roomWords(careful)}. Middle: ${roomWords(middle)}. Hopeful: ${roomWords(hopeful)}.` });
  edges.push({ from: 'price', to: 'room', label: 'leaves' });
  const rule = board.room && typeof board.room.value === 'number' ? board.room : null;
  const met = rule ? r.cases.filter((c) => !c.nothing && c.room >= rule.value).map((c) => c.key) : [];
  const metWords = met.length === 3 ? 'in all three cases' : met.length ? `in the ${joinAnd(met)} case${met.length > 1 ? 's' : ' only'}` : 'in none of the three cases';
  if (rule) {
    nodes.push({ id: 'rule', kind: 'rule', col: 3, label: 'The room you asked for', value: `${rule.value}% or more`, sub: `today's price leaves it ${metWords}`, basis: 'investor', detail: before(youSaid(rule.said), `Today's price leaves that much ${metWords}. This checks your own rule against the sums. It does not say what to do about it.`) });
    edges.push({ from: 'room', to: 'rule', label: 'against your own rule' });
  }
  const lean = r.sens[0] || null;
  // The change that moves the middle case most, said without a minus sign: growth is named as growth or as a fall.
  const leanIf = !lean ? '' : lean.key === 'growth' ? `if ${growWords(lean.to, lender)} (the middle case has ${growthNoun(lean.from)})` : `if ${lean.words} ${lean.to} and not ${lean.from} (${lean.unit})`;
  if (lean) {
    nodes.push({ id: 'lean', kind: 'assumed', col: 4, label: NUDGE_LABEL[lean.key](lean.to, what), value: lean.nothing ? 'nothing left' : chip(lean.shown), sub: `not ${chip(middle.shown)}, as in the middle case`, basis: r.basis, detail: `Everything else in the middle case left as it is: ${leanIf}, it comes to ${lean.nothing ? 'nothing' : each(lean.shown)} and not ${each(middle.shown)}. Of all the assumptions, nudged one modest step each, this is the one the answer leans on most.` });
    edges.push({ from: 'lean', to: 'middle-worth', label: 'moves it most' });
  }
  // How much of the middle case is earned in years nobody can see. For a business it is a share of what the
  // business itself comes to, so the cash it already holds is said separately and not counted as far away.
  const farOf = lender ? 'the middle case' : 'what the business itself comes to';
  const farWords = middle.far === null ? '' : middle.far > 100 ? 'more than all' : middle.far < 0 ? 'none' : `${middle.far} of every 100`;
  if (middle.far !== null) {
    const split = (v) => withUnit(r.perShare ? v / r.shares : v, own);
    const net = r.cash - r.debt;
    // The first years can take money in and give none back. Then they are said to take away, never shown as a minus figure "earned".
    const early = middle.near >= 0 ? `${split(middle.near)} is earned in the first ${yearsWords(middle.all.years)}` : `the first ${yearsWords(middle.all.years)} take ${split(-middle.near)} away`;
    const late = middle.later >= 0 ? `${split(middle.later)} ${middle.near >= 0 ? 'after them' : 'is earned after them'}` : `the years after them take ${split(-middle.later)} away`;
    const pieces = lender || middle.nothing ? '' : ` Of ${each(middle.shown)}: ${split(Math.abs(net))} is ${net >= 0 ? (r.debt > 0 ? 'the cash it holds today less its loans' : 'the cash it holds today') : 'taken off for its loans less its cash'}, ${early}, and ${late}.`;
    const lead = middle.far > 100 ? `More than all of ${farOf} is earned after the first ${yearsWords(middle.all.years)}: until then it puts in more than it earns.` : middle.far < 0 ? `None of ${farOf} is earned after the first ${yearsWords(middle.all.years)}: the later years take money away.` : `This much of ${farOf} is earned after the first ${yearsWords(middle.all.years)}.`;
    const guess = `Nobody can see that far, and it rests on one guess: that it then grows ${middle.all.after}% a year for ever, ${lender ? 'earning' : 'keeping and putting in'} the same as before.`;
    nodes.push({ id: 'far', kind: 'assumed', col: 4, label: 'How much is far away', value: middle.far > 100 ? 'more than all of it' : middle.far < 0 ? 'none of it' : `${middle.far} of every 100`, sub: `of ${farOf}, after year ${middle.all.years}`, basis: r.basis, detail: asMany([lead, guess, pieces.trim()].filter(Boolean), LIMITS.detail) });
    edges.push({ from: 'far', to: 'middle-worth', label: middle.far >= 50 ? 'mostly later years' : middle.far > 0 ? 'partly later years' : 'none from later years' });
  }
  const worths = r.cases.map((c) => `${c.key}-worth`);
  const walkthrough = [
    { title: 'Three ways it could go', focus: ['careful', 'middle', 'hopeful', 'shared'], text: `Nobody knows how a business will do, so this map tries three answers. In the careful case ${growWords(careful.set.growth, lender)}, in the middle one ${growWords(middle.set.growth, lender)}, in the hopeful one ${growWords(hopeful.set.growth, lender)}. Open a box to read why. What an owner needs to earn, ${r.assume.return}% a year, is the same in all three.` },
    { title: 'What each one comes to', focus: worths, text: `The careful case comes to ${each(careful.shown)}, the middle one to ${each(middle.shown)}, and the hopeful one to ${each(hopeful.shown)}. It is the same company on the same day. Only the guesses differ.` },
    { title: "Against today's price", focus: ['price', 'room'], text: `${r.perShare ? 'One share costs' : 'All the shares together cost'} ${cost} (${MON(r.priceDate)}). That is ${PLACE[r.place]}. Room for error is how far the price sits below what a case comes to: ${left(careful)} in the careful case, ${left(middle)} in the middle one, ${left(hopeful)} in the hopeful one.` },
    ...(rule ? [{ title: 'The room you asked for', focus: ['rule'], text: `You asked for at least ${rule.value}%. Today's price leaves that ${metWords}. This is your own rule, checked against the sums. It is not advice on what to do.` }] : []),
    // The owner's return is the one thing the range leaves out, so its sentence is short and is never the one dropped for room.
    { title: 'What the answer leans on', focus: ['lean', 'far', 'shared'], text: asMany([swing ? 'One point on what an owner needs to earn moves every case: open the first box to see how far.' : '', middle.far !== null ? `In the middle case ${farWords} of ${farOf} is earned after year ${middle.all.years}, which nobody can see.` : '', lean ? `One change moves it most: ${leanIf}, it comes to ${lean.nothing ? 'nothing' : each(lean.shown)} and not ${each(middle.shown)}.` : ''].filter(Boolean), LIMITS.step) },
    { title: 'How to read it', focus: worths, text: 'The width of the range is the point: it shows how much depends on things nobody knows yet. None of the three is a forecast or a price to aim for, and a share can cost more or less than all of them for years.' }
  ].filter((s) => s.text);
  // The last sentence must never be lost, so when the figures are long the one before it gives way.
  const range = `Over three cases ${one} comes to ${careful.nothing ? 'anything from nothing' : withUnit(careful.shown, own, exact)} to ${withUnit(hopeful.shown, own, exact)}, against ${cost} today.`;
  const closing = ['This follows from the assumptions shown. It is not a forecast or a target.', 'It is not a forecast or a target.'];
  const whole = (end) => `${range} The price is ${PLACE[r.place]}. ${end}`;
  const none = lender ? 'In all three cases there is nothing for its shareholders.'
    : r.cases.every((c) => c.why === 'loans' && c.business > 0) ? 'In all three cases its loans come to more than the business and its cash do, so nothing is left for shareholders.'
      : r.cases.every((c) => c.business <= 0) ? 'In all three cases the business itself comes to less than nothing under these assumptions, so nothing is left for shareholders.'
        : 'In all three cases nothing is left for shareholders. Open each one to see why.';
  const summary = hopeful.nothing ? `${none} This follows from the assumptions shown. It is not a forecast.`
    : closing.map(whole).find((t) => t.length <= LIMITS.summary) || `${range} ${closing[1]}`;
  return { errors: [], warnings: r.warnings, result: r, met: rule ? metWords : '', leanIf, farWords, map: finish({ id: 'value', title: 'What it could be worth', question: `What would ${one} be worth if the business does poorly, fairly or well?`, summary, columns: ['What goes in', 'Three ways it could go', 'What each comes to', "Against today's price", 'What the answer leans on'], nodes: nodes.map((n) => ({ sub: '', value: '', source: [], ...n })), edges: edges.map(({ label, ...e }) => (label ? { ...e, label } : e)), walkthrough }) };
}

// ---- Debt --------------------------------------------------------------------------------

const COVER = { unknown: 'needs more than its cash; the rest is not known yet', cash: 'covered by cash on hand', business: 'needs the business to keep producing cash', lines: 'needs its unused bank lines', new: 'needs new borrowing' };

/**
 * A name for each repayment that stays the same when the list changes: its month, not its place in the
 * list. When two fall due in one month, each is named by what it is, so taking one off never hands its
 * name, and whatever points at it, to the other.
 */
export const dueIds = (rows) => {
  const inMonth = new Map();
  for (const x of rows) inMonth.set(x.by, (inMonth.get(x.by) || 0) + 1);
  const seen = new Set();
  return rows.map((x) => {
    const what = inMonth.get(x.by) > 1 ? str(x.what).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) : '';
    const id = `due-${x.by}${what ? `-${what}` : ''}`;
    let out = id;
    for (let n = 2; seen.has(out); n++) out = `${id}-${n}`;
    seen.add(out);
    return out;
  });
};

export function debtMap(board) {
  const r = debtCover(board.debt, board.figures);
  if (r.errors.length) return { errors: r.errors };
  const m = (v) => withUnit(v, r.unit);
  const src = list(board.debt.source);
  const year = r.yearlyPeriod ? periodName(r.yearlyPeriod, 'year') : '';
  const ids = dueIds(r.rows);
  const months = (n) => `${n} month${n === 1 ? '' : 's'}`;
  // What it owes with no single date to repay by is named beside the loans, so the map never makes it look as if it owes less than it does.
  const beside = r.other ? ` Beside these it owes ${m(r.other.amount)} of ${r.other.what.toLowerCase()}, which has no single date to repay by and is not set against its cash here.` : '';
  const nodes = [{ id: 'owed', kind: 'cost', col: 0, label: 'Loans to repay', value: m(r.total), sub: `as of ${MON(r.asOf)}${r.other ? `; plus ${m(r.other.amount)} ${r.other.what.toLowerCase()}` : ''}`, basis: 'reported', source: src, detail: `Everything on this map that the company has borrowed and must pay back, as its balance sheet stood in ${MON(r.asOf)}.${beside}${str(board.debt.note) ? ` ${str(board.debt.note)}` : ''}` }];
  const edges = [];
  const pays = { cash: { id: 'cash', kind: 'cash', col: 2, label: 'Cash on hand', value: m(r.cash), sub: `as of ${MON(r.cashAt)}`, basis: r.cashBasis, source: list(r.cashSource), detail: 'Cash and investments it could turn into cash. This is the surest way to repay a loan: it is already there.' } };
  // Nothing is said to have been taken off that was not: a missing figure is named, and so is what the sum leaves out.
  const turned = r.wrong.includes('interest-paid') ? ' The interest it paid is in the numbers table with the wrong sign, so it is not taken off either.' : '';
  const less = r.capexMissing ? `What it spent on equipment and building products that year is ${r.wrong.includes('capex') ? 'in the numbers table with the wrong sign' : 'not in the numbers table'}, so nothing has been taken off for it: the true figure is lower.${turned}` : `That is after what it spent on equipment and building products${r.interest !== null ? ' and the interest it paid' : ''}.${turned}`;
  const notOff = r.interest !== null || turned ? 'Dividends are not taken off.' : 'Dividends are not taken off, and nor is interest unless the accounts already count it in that cash.';
  if (r.yearly !== null && !r.burning) pays.business = { id: 'business', kind: 'cash', col: 2, label: 'Cash the business produces', value: `${m(r.yearly)} a year`, sub: `at the rate of the ${year}`, basis: 'assumed', source: r.sources, detail: `What the business produced in cash in the ${year}. ${less} The map assumes it keeps that up, which is an assumption, not a fact. ${notOff}` };
  if (r.burning) pays.business = { id: 'business', kind: 'risk', col: 2, label: 'Cash the business uses up', value: `${m(-r.yearly)} a year`, sub: `at the rate of the ${year}`, basis: 'assumed', source: r.sources, detail: `In the ${year} the business spent ${m(-r.yearly)} more than it brought in${r.capexMissing ? ', before anything it spent on equipment and building products, which is not in the numbers table' : `, counting what it spent on equipment and building products${r.interest !== null ? ' and the interest it paid' : ''}`}. If that goes on, the cash on hand shrinks before each repayment falls due, and the map counts it that way. That is an assumption, not a fact.` };
  // Without it, a loan the cash does not cover may be covered all the same. That is a gap in the numbers, and the map shows it as one.
  if (r.rows.some((x) => x.cover === 'unknown')) pays.business = { id: 'business', kind: 'question', col: 2, label: 'Cash the business produces', value: '', sub: 'not in the numbers yet', detail: 'How much cash running the business brings in each year is not in the numbers table. So nobody can say from this map whether it could pay what the cash on hand does not. Add "cash-ops" for the latest year, and what it spent on equipment, and draw the map again.' };
  if (r.lines > 0) pays.lines = { id: 'lines', kind: 'asset', col: 2, label: 'Bank lines not yet used', value: m(r.lines), basis: 'reported', source: src, detail: 'Loans its banks have agreed to but it has not drawn. They help, but they usually come with conditions, and using them only swaps one loan for another.' };
  const used = new Set();
  r.rows.forEach((x, i) => {
    const id = ids[i];
    // What the business would have used up by then can never be more than the cash there is to use.
    const gone = Math.min(r.cash, Math.abs(x.made));
    const how = x.cover === 'cash' ? (r.burning ? `The cash on hand covers it, even after the ${m(Math.abs(x.made))} the business would use up on the way there.` : 'The cash on hand covers it.')
      : x.cover === 'business' ? `The cash on hand does not cover it alone. It also needs about ${m(Math.max(0, x.owedByThen - r.cash))} of the cash the business is assumed to produce in the ${months(x.months)} before then.`
      : x.cover === 'lines' ? (r.burning ? (gone >= r.cash ? `By then the business would have used up all ${m(r.cash)} of the cash on hand. It needs the bank lines.` : `By then the business would have used up ${m(gone)} of the cash on hand, and what is left does not cover it. It needs the bank lines too.`) : r.yearly === null ? 'The cash on hand does not cover it, so it needs the bank lines too. How much cash the business produces is not in the numbers table.' : 'Cash on hand and the cash the business is assumed to produce do not cover it. It needs the bank lines too.')
      : x.cover === 'unknown' ? `The cash on hand${r.lines > 0 ? ' and the unused bank lines do' : ' does'} not cover it. Whether the business produces enough to pay the rest is not known: that figure is not in the numbers table.`
      : 'Nothing on this map covers it. It needs new borrowing, a sale of something it owns, or new shares.';
    nodes.push({ id, kind: x.cover === 'cash' ? 'cost' : x.cover === 'unknown' ? 'question' : 'risk', col: 1, label: x.what || `Due by ${MON(x.by)}`, value: m(x.amount), sub: `by ${MON(x.by)}: ${COVER[x.cover]}`, basis: 'reported', source: src, detail: `${m(x.amount)} must be repaid by ${MON(x.by)}. Counting everything due before it, that makes ${m(x.owedByThen)} by then. ${how}` });
    edges.push({ from: 'owed', to: id, kind: 'money', weight: clampW((x.amount / r.total) * 100), label: `by ${MON(x.by)}` });
    // Every source the repayment draws on is linked to it. Cash is used first, so it pays towards a loan the business or the bank lines finish paying.
    const payers = x.cover === 'cash' ? ['cash'] : x.cover === 'business' ? ['cash', 'business'] : x.cover === 'lines' ? [...(x.onHand > 0 ? ['cash'] : []), ...(x.made > 0 ? ['business'] : []), 'lines'] : [];
    if (x.cover === 'unknown') { used.add('business'); edges.push({ from: 'business', to: id, label: 'not known' }); }
    for (const via of payers) if (pays[via] && (via !== 'cash' || r.cash > 0)) { used.add(via); edges.push({ from: via, to: id, kind: 'supports', label: 'pays' }); }
  });
  if (r.burning) { used.add('business'); edges.push({ from: 'business', to: 'cash', kind: 'threatens', label: 'uses it up' }); }
  // What pays nothing on this map stands in reserve. Cash that a business would have used up before the date is not in reserve: it is gone.
  for (const k of Object.keys(pays)) if (!used.has(k) && !(k === 'cash' && r.burning)) edges.push({ from: k, to: ids.at(-1), kind: 'supports', label: 'in reserve' });
  nodes.push(...Object.values(pays));
  if (r.rows.some((x) => x.cover === 'new')) {
    nodes.push({ id: 'gap', kind: 'risk', col: 2, label: 'Needs money from outside', sub: 'new loans, a sale, or new shares', detail: 'At least one repayment is larger than everything the map can see to pay it with. That is common and often fine, since companies routinely replace old loans with new ones. But it depends on lenders being willing when the day comes.' });
    for (const [i, x] of r.rows.entries()) if (x.cover === 'new') edges.push({ from: 'gap', to: ids[i], kind: 'threatens', label: 'the shortfall' });
  }
  const first = r.rows[0];
  const pinch = r.pinch;
  const blind = r.capexMissing ? ' (before equipment spending, which is not in the numbers table)' : '';
  const spare = r.yearly === null ? (r.rows.some((x) => x.cover === 'unknown') ? '. What the business itself brings in each year is not in the numbers table' : '') : r.burning ? `, but the business used up ${m(-r.yearly)} in the ${year}${blind}` : `, and the business produced ${m(r.yearly)} of spare cash in the ${year}${blind}`;
  const walkthrough = [
    { title: 'What it owes', focus: ['owed'], text: `It has ${m(r.total)} of loans to repay, as its balance sheet stood in ${MON(r.asOf)}.${r.other ? ` It also owes ${m(r.other.amount)} of ${r.other.what.toLowerCase()}, which has no single date to repay by.` : ''}` },
    { title: 'When it falls due', focus: ids, text: `The first ${m(first.amount)} is due by ${MON(first.by)}.${r.rows.length > 1 ? ` The last on this map is due by ${MON(r.rows.at(-1).by)}.` : ''} A loan matters most when it falls due: that is the day the money has to be found.` },
    { title: 'What it can pay with', focus: Object.keys(pays), text: `It has ${m(r.cash)} of cash on hand${spare}${r.lines > 0 ? `, with ${m(r.lines)} of bank lines it has not used` : ''}.${r.yearly !== null ? ` That the business ${r.burning ? 'goes on using cash up' : 'keeps producing cash'} at that rate is an assumption.` : ''}` },
    { title: pinch ? 'Where it gets tight' : 'Is anything tight?', focus: [pinch ? ids[r.rows.indexOf(pinch)] : 'cash'], text: pinch ? `The repayment due by ${MON(pinch.by)} is the first one the cash on hand does not cover: it ${COVER[pinch.cover]}.` : r.burning ? 'Not on these dates. The cash on hand covers every repayment on this map even after what the business would use up on the way, if it goes on at the same rate.' : 'No. The cash on hand covers every repayment on this map, without counting on anything the business has yet to earn.' }
  ];
  const against = `${m(r.total)} of loans against ${m(r.cash)} of cash on hand`;
  const using = r.burning ? `, which the business is using up at ${m(-r.yearly)} a year` : '';
  const verdict = pinch ? [`The first repayment that cash alone does not cover is due by ${MON(pinch.by)}: it ${COVER[pinch.cover]}.`, `Cash alone does not cover what is due by ${MON(pinch.by)}: it ${COVER[pinch.cover]}.`] : ['Cash on hand covers every repayment shown.'];
  const ways = verdict.flatMap((v) => [`${against}${using}${using && r.capexMissing ? ', before equipment spending' : ''}. ${v}`, `${against}${using}. ${v}`]);
  // When the figures are long, what is said about them gets shorter. The verdict is never the part that goes.
  const summary = [...ways, `${against}. ${verdict.at(-1)}`].find((t) => t.length <= LIMITS.summary) || verdict[0];
  return { errors: [], result: r, map: finish({ id: 'debt', title: 'Debt', question: 'What does it owe, when is it due, and what can it pay with?', summary, columns: ['What it owes', 'When it falls due', 'What it can pay with'], nodes: nodes.map((n) => ({ sub: '', value: '', source: [], ...n })), edges, walkthrough }) };
}

// ---- What management promised ----------------------------------------------------------------

const SHOWN = 6; // promises on the map; the rest are listed under the record box
const PROMISE_EDGE = { kept: 'supports', missed: 'threatens', dropped: 'threatens' };

/** Which promises go on the map when there are more than fit: what has come due most recently first, then what comes due next. */
function chosen(rows) {
  if (rows.length <= SHOWN) return rows;
  const come = rows.filter((r) => !['waiting', 'due'].includes(r.state)).sort((a, b) => b.due.localeCompare(a.due));
  const next = rows.filter((r) => ['waiting', 'due'].includes(r.state));
  const keep = new Set([...come.slice(0, SHOWN - Math.min(2, next.length)), ...next, ...come].slice(0, SHOWN));
  return rows.filter((r) => keep.has(r));
}

/** The count as the map's top line. All of it when it fits. When it does not, the shorter wording, and what is still to come gives way before "too few to judge" does. */
const countWords = (t, few) => {
  const fewWords = few ? 'That is too few to judge anyone by.' : '';
  const all = [t.words, fewWords].filter(Boolean).join(' ');
  return all.length <= LIMITS.summary ? all : asMany([t.lead.length + fewWords.length + 1 <= LIMITS.summary ? t.lead : t.tight, fewWords, t.rest].filter(Boolean), LIMITS.summary);
};

export function promisesMap(board, today = new Date()) {
  const rows = promiseRows(board, today);
  if (!rows.length) return { errors: ['No promises have been recorded yet. Give what management said it would do, for when, and what happened, with: promises -'] };
  const t = tally(rows);
  const show = chosen(rows);
  const drawn = new Set(show.map((r) => r.id));
  const nodes = [];
  const edges = [];
  for (const r of show) {
    const now = `${r.id}-now`;
    nodes.push({ id: r.id, kind: 'promise', col: 0, label: r.label, value: `by ${MON(r.by)}`, sub: `said in ${MON(monthOf(r.said))}${r.who ? ` by ${r.who}` : ''}`, basis: 'reported', source: r.saidIn, see: { promise: r.id }, detail: `${/[.!?]$/.test(r.what) ? r.what : `${r.what}.`} ${r.when}.` });
    // A figure in the box always says where it stands: from a document, or the assistant's own working.
    nodes.push({ id: now, kind: r.kind, col: 1, label: r.name, value: r.value, sub: r.result, basis: r.source.length ? r.basis : r.value ? 'estimate' : '', source: r.source, see: { promise: r.id }, detail: r.text });
    edges.push({ from: r.id, to: now, kind: PROMISE_EDGE[r.state] || 'flow' }, { from: now, to: 'record' });
  }
  const more = rows.length - show.length;
  const few = t.settled > 0 && t.few;
  // A promise taken off the record is said to have been, in a box of its own: a record that only ever loses its misses would flatter. The reason is quoted, not vouched for.
  const taken = removedPromises(board);
  if (taken.length) {
    const one = taken.length === 1;
    const lead = `Taken off by hand, so ${one ? 'it is' : 'they are'} not counted in the record.`;
    const each = Math.max(60, Math.floor((LIMITS.detail - lead.length) / Math.min(taken.length, 4)) - 60);
    const why = taken.map((x) => `"${x.label}"${x.stood ? ` stood as "${PROMISE_STATES[x.stood].name.toLowerCase()}"` : ''}. The reason given: "${fit(x.why, each)}"`);
    nodes.push({ id: 'taken', kind: 'note', col: 2, label: 'Taken off the record', sub: `${count(taken.length, 'promise')}: open this to see why`, detail: `${lead} ${someOf(why, LIMITS.detail - lead.length - 1, (n) => `${cap(count(n, 'more was', 'more were'))} taken off as well.`)}` });
    edges.push({ from: 'taken', to: 'record', label: 'not counted' });
  }
  const takenOff = taken.length ? `${cap(count(taken.length, 'promise was', 'promises were'))} taken off the record and ${taken.length === 1 ? 'is' : 'are'} not counted: the box beside this one says why.` : '';
  const unknown = t.open ? 'A promise that has reached its date with nothing recorded is not counted as kept or as not kept.' : '';
  nodes.push({ id: 'record', kind: 'record', col: 2, label: 'The record so far', value: t.settled ? `${t.kept} of ${t.settled} kept on time` : t.come ? 'nothing settled yet' : 'nothing due yet', sub: few ? 'too few to judge anyone by' : t.open ? `${t.open} ${t.settled ? 'more ' : ''}with no word yet` : t.waiting && t.come ? `${t.waiting} more not due yet` : '', basis: 'worked', see: { promises: true }, detail: asMany([`${t.words}${few ? ' That is too few to judge anyone by.' : ''}`, takenOff, unknown, more ? `The map shows ${show.length} of the ${rows.length} recorded; all of them are listed here.` : '', 'This counts what was said against what was done, by the date first given. It says nothing about whether the plan was a good one.'].filter(Boolean), LIMITS.detail) });
  // What slipped and what is still to come are read from every promise recorded, not only the six that fit on the map.
  // Those on the map are named first, newest first, so the boxes that light up are the ones the words are about.
  const off = rows.filter((r) => ['late', 'moved', 'missed', 'dropped'].includes(r.state)).sort((a, b) => (drawn.has(b.id) - drawn.has(a.id)) || b.due.localeCompare(a.due));
  // A date that passed with no word found has not slipped, as far as anyone can tell from here. It is a question still open, and has a step of its own.
  const quiet = rows.filter((r) => r.state === 'silent').sort((a, b) => (drawn.has(b.id) - drawn.has(a.id)) || b.due.localeCompare(a.due));
  const wait = rows.filter((r) => r.state === 'waiting');
  const fresh = rows.filter((r) => r.state === 'due');
  const on = (xs) => xs.filter((r) => drawn.has(r.id)).flatMap((r) => [r.id, `${r.id}-now`]);
  const hidden = off.filter((r) => !drawn.has(r.id)).length;
  // Every slipped promise is named if there is room. If not, the step says how many more there are. Either way it says when some are not on the map.
  const offMap = hidden ? `${cap(count(hidden, 'of these is', 'of these are'))} not drawn on the map: open the record box to see ${hidden === 1 ? 'it' : 'them'}.` : '';
  const listed = someOf(off.map(inShort), LIMITS.step - 25 - (offMap ? offMap.length + 1 : 0), (n) => `${cap(count(n, 'more is', 'more are'))} listed in the record box.`);
  const slipped = `${off.length > 1 ? `${cap(word(off.length))} have slipped. ` : ''}${listed}${offMap ? ` ${offMap}` : ''}`;
  const walkthrough = [
    { title: 'What was promised', focus: show.map((r) => r.id), text: `Management said it would do ${rows.length === 1 ? 'one thing, by a date' : `these ${word(rows.length)} things${more ? `, of which the map shows ${word(show.length)}` : ''}, each by a date`}. A promise with a date can be checked. A hope without one cannot, so those are left out.` },
    { title: 'What happened', focus: show.map((r) => `${r.id}-now`), text: asMany([t.lead.length + 100 <= LIMITS.step ? t.lead : t.tight, 'Each is judged by the date it was first given, even if the date was moved later.', t.rest].filter(Boolean), LIMITS.step) },
    ...(off.length ? [{ title: 'The ones that slipped', focus: on(off).length ? on(off) : ['record'], text: slipped }] : []),
    ...(quiet.length ? [{ title: 'No word found', focus: on(quiet).length ? on(quiet) : ['record'], text: `${quiet.length === 1 ? 'The date of one promise' : `The dates of ${word(quiet.length)} promises`} passed, and nothing on this board says what happened. ${someOf(quiet.map((r) => `"${r.label}" (${MON(r.due)}).`), LIMITS.step - 190, (n) => `${cap(count(n, 'more is', 'more are'))} in the record box.`)} That counts neither as kept nor as not kept. It is something to look for.` }] : []),
    ...(off.length || quiet.length ? [] : [{ title: 'What is still to come', focus: on([...fresh, ...wait]).length ? on([...fresh, ...wait]) : ['record'], text: fresh.length || wait.length ? asMany(['Nothing recorded has slipped so far.', fresh.length ? `Just fallen due, with no word yet: ${someOf(fresh.map((r) => `"${r.label}" (${MON(r.due)}).`), 200, (n) => `And ${count(n, 'more')}.`)}` : '', wait.length ? `Next to come: ${wait.slice(0, 3).map((r) => `"${r.label}", by ${MON(r.due)}`).join('; ')}.` : ''].filter(Boolean), LIMITS.step) : 'Nothing recorded has slipped so far, and nothing recorded is still to come. The next thing to look for is what they promise next.' }]),
    { title: 'What it tells you', focus: ['record', 'taken'], text: `This is a record of whether they did what they said, by the date they first gave. It is not a prediction of what they will do next. A kept promise is not proof that the plan was good, and a late one can have a fair reason: open the box to read it.${taken.length ? ` ${cap(count(taken.length, 'promise was', 'promises were'))} taken off the record: open that box to see why.` : ''}` }
  ];
  return { errors: [], rows, tally: t, map: finish({ id: 'promises', title: 'Promises kept', question: 'Does management do what it says it will, when it says it will?', summary: countWords(t, few), columns: ['What was promised', 'What happened', 'The record'], nodes: nodes.map((n) => ({ sub: '', value: '', source: [], ...n })), edges, walkthrough }) };
}

// ---- What is outside its control ----------------------------------------------------------------

const MAX_BOXES = 16;

export function forcesMap(board, today = new Date()) {
  const rows = forceRows(board, today);
  if (!rows.length) return { errors: ['No outside forces have been recorded yet. Give what is happening outside the company, and the boxes and links it touches, with: forces -'] };
  const nodes = [];
  const edges = [];
  const places = new Map();
  // A force whose every box or link has since been taken off the board still shows, with a note saying so.
  const adrift = rows.filter((f) => f.touches.every((t) => t.gone));
  const cut = MAX_BOXES - 1 - rows.length - adrift.length;
  // Each force's first place goes in before anyone's second, so no force is left hanging when there are too many.
  const live = rows.map((f) => f.touches.filter((t) => !t.gone)); // a place that has gone does not use up a force's turn
  const turns = Array.from({ length: Math.max(...live.map((ts) => ts.length), 0) }, (_, i) => rows.map((f, k) => ({ f, t: live[k][i] })).filter((x) => x.t)).flat();
  const drawn = []; // every push that is on the map: one force on one place
  const unseen = new Set(); // places there was no room for
  for (const { f, t } of turns) {
    const id = placeId(t);
    if (!places.has(id)) {
      if (places.size >= cut) { unseen.add(id); continue; }
      const m = board.maps.find((x) => x.id === t.map);
      const n = t.node ? m.nodes.find((x) => x.id === t.node) : null;
      const e = t.edge ? m.edges.find((x) => `${x.from}>${x.to}` === t.edge) : null; // found the way the record finds it, by its two ends
      const called = (x) => m.nodes.find((b) => b.id === x).label;
      const link = e && `${called(e.from)} → ${called(e.to)}`;
      const unsure = (n || e).basis === 'unverified'; // a box or link that is itself not confirmed stays marked so here
      places.set(id, { id, kind: 'place', col: 1, label: n ? n.label : link.length <= LIMITS.label ? link : called(e.from), value: n ? n.value : '', sub: n ? `on the ${m.title} map` : link.length <= LIMITS.label ? `a link on the ${m.title} map` : fit(`its link to ${called(e.to)}, on the ${m.title} map`, LIMITS.sub), basis: unsure ? 'unverified' : n && n.value ? n.basis : '', source: list((n || e).source), see: { map: t.map, ...(t.node ? { node: t.node } : { edge: t.edge }) }, detail: `${n ? n.detail : `${t.label}${e.label ? ` (${e.label})` : ''}.${e.detail ? ` ${e.detail}` : ''} This is a link between two boxes on the ${m.title} map.`}` });
    }
    drawn.push({ f, t });
    edges.push({ from: f.id, to: id, kind: EFFECTS[t.effect].edge, label: t.effect === 'either' ? 'either way' : t.effect, detail: t.how, source: f.source, basis: f.basis === 'unverified' ? 'unverified' : '' });
  }
  for (const f of rows) {
    // Its level, when it has one, carries its own date, and says so when it is only an estimate.
    const level = f.level ? ` ${f.level.text}${f.level.basis === 'estimate' ? ', an estimate' : ''}.` : '';
    nodes.push({ id: f.id, kind: 'force', col: 0, label: f.label, value: f.level ? f.level.value : '', sub: cap([f.kind === 'other' ? '' : f.kindName.split(' (')[0], f.since ? `since ${f.since}` : ''].filter(Boolean).join(', ')), basis: f.basis === 'unverified' ? 'unverified' : f.level && f.level.basis === 'estimate' ? 'estimate' : f.basis, source: [...new Set([...f.source, ...(f.level ? f.level.source : [])])], see: { force: f.id }, detail: `${f.now}${level}` });
  }
  nodes.push(...places.values());
  for (const f of adrift) {
    const id = `${f.id}-gone`;
    nodes.push({ id, kind: 'question', col: 1, label: 'Where it landed is gone', sub: 'no longer on the board', see: { force: f.id }, detail: `"${f.label}" pointed at ${joinAnd(f.touches.map((t) => `"${t.label}" on the ${t.mapTitle} map`))}. ${f.touches.length === 1 ? 'That is' : 'Those are'} no longer on the board, so it touches nothing now. It needs pointing at the right box or link.` });
    edges.push({ from: f.id, to: id, label: 'pointed at' });
  }
  const all = rows.flatMap((f) => f.touches.filter((t) => !t.gone).map((t) => ({ f, t })));
  const by = (effect) => all.filter((x) => x.t.effect === effect);
  const [hurts, helps, either] = ['hurts', 'helps', 'either'].map(by);
  // What is counted is pushes: one force on one place. Two forces can push on the same place, and one
  // place can be pushed two ways, so the number of places is said separately and never mixed with it.
  const landed = new Set(all.map((x) => placeId(x.t))).size;
  const kinds = [[hurts, 'hurts', 'hurt'], [helps, 'helps', 'help'], [either, 'could go either way', 'could go either way']].filter(([xs]) => xs.length);
  const how = all.length === 1 ? `it ${kinds[0][1]}` : kinds.length === 1 ? `${all.length === 2 ? 'both' : `all ${word(all.length)}`} ${kinds[0][2]}` : joinAnd(kinds.map(([xs, one, many]) => `${word(xs.length)} ${xs.length === 1 ? one : many}`));
  const where = `${rows.length === 1 ? 'makes' : 'make'} ${count(all.length, 'push', 'pushes')} on ${count(landed, 'place')}`;
  const ways = `${where}: ${how}`;
  const unsure = rows.filter((f) => f.basis === 'unverified');
  const doubt = unsure.length ? (rows.length === 1 ? 'It is not confirmed.' : `${cap(word(unsure.length))} of ${rows.length === unsure.length ? 'them' : 'these'} ${unsure.length === 1 ? 'is' : 'are'} not confirmed.`) : '';
  const lost = adrift.length ? `${cap(joinAnd(adrift.map((f) => `"${f.label}"`)))} no longer ${adrift.length === 1 ? 'points' : 'point'} at anything on the board.` : '';
  const short = [[hurts, 'hurt', 'hurts'], [helps, 'help', 'helps'], [either, 'either way', 'either way']].filter(([xs]) => xs.length).map(([xs, many, one]) => `${xs.length} ${xs.length === 1 ? one : many}`);
  if (all.length) {
    nodes.push({ id: 'sum', kind: 'record', col: 2, label: 'Pushes from outside', value: short.slice(0, 2).join(', '), sub: [short[2] ? `and ${short[2]}` : '', `on ${count(landed, 'place')}`].filter(Boolean).join(', '), basis: 'worked', see: { forces: true }, detail: asMany([`${rows.length === 1 ? 'This is one thing' : `These are ${word(rows.length)} things`} the company does not decide. ${rows.length === 1 ? 'It' : 'Between them they'} ${ways}.`, doubt, lost, 'The company cannot choose what happens outside. It can choose how much it depends on it, and that is what to look for on the other maps.', unseen.size ? `There was no room for ${count(unseen.size, 'more place')}: open a force to see everything it touches.` : ''].filter(Boolean), LIMITS.detail) });
    for (const id of places.keys()) edges.push({ from: id, to: 'sum' });
  } else nodes.push({ id: 'sum', kind: 'record', col: 2, label: 'Pushes from outside', value: 'none on the board now', basis: 'worked', see: { forces: true }, detail: `${lost} Until ${adrift.length === 1 ? 'it is' : 'they are'} pointed at the right box or link, this map can show nothing landing anywhere.` });
  for (const f of adrift) edges.push({ from: `${f.id}-gone`, to: 'sum' });
  const tell = (xs) => someOf(xs.map(({ f, t }) => `${f.label} (${t.label}): ${t.how}${/[.!?]$/.test(t.how) ? '' : '.'}`), LIMITS.step, (n) => `${cap(count(n, 'more is', 'more are'))} listed under the forces themselves.`);
  const focus = (xs) => [...new Set(xs.flatMap(({ f, t }) => [f.id, placeId(t)]))];
  const named = rows.length > 4 ? `${rows.slice(0, 4).map((f) => f.label).join(', ')} and ${count(rows.length - 4, 'more')}`.replace(/ mores$/, ' more') : joinAnd(rows.map((f) => f.label));
  const walkthrough = [
    { title: 'What it does not decide', focus: rows.map((f) => f.id), text: asMany([`${cap(named)}: ${rows.length === 1 ? 'this happens' : 'these happen'} outside the company. It can prepare for ${rows.length === 1 ? 'it' : 'them'}, but it cannot stop ${rows.length === 1 ? 'it' : 'them'}.`, doubt].filter(Boolean), LIMITS.step) },
    ...(all.length ? [{ title: 'Where they land', focus: [...places.keys()], text: asMany([`${adrift.length ? 'Each of the others' : rows.length === 1 ? 'It' : 'Each one'} touches a real box or link on another map. ${rows.length === 1 ? 'It' : 'Between them they'} ${ways}.`, lost, 'Open a box here to jump to where it sits.'].filter(Boolean), LIMITS.step) }] : []),
    ...(hurts.length ? [{ title: 'What hurts', focus: focus(hurts), text: tell(hurts) }] : []),
    ...(helps.length ? [{ title: 'What helps', focus: focus(helps), text: tell(helps) }] : []),
    ...(either.length ? [{ title: 'What could go either way', focus: focus(either), text: tell(either) }] : []),
    ...(adrift.length ? [{ title: 'What points at nothing now', focus: adrift.flatMap((f) => [f.id, `${f.id}-gone`]), text: `${lost} The box or link was changed or taken off its map. Until it is pointed at the right one, nothing can be said about where it lands.` }] : []),
    ...(all.length ? [] : [{ title: 'What happens next', focus: ['sum'], text: 'Your assistant needs to say where this lands now, or take it off the board if it no longer matters. Until then no box on the other maps carries a label for it.' }]),
    { title: 'What to take from it', focus: ['sum'], text: 'A good business can have a bad year because of something here, and a poor one can have a good year. When results change, look here first to see how much of it was the company and how much was luck.' }
  ];
  const said = `${cap(count(rows.length, 'thing'))} outside its control ${all.length ? `${where} on this board: ${how}` : `no longer point${rows.length === 1 ? 's' : ''} at anything on this board`}.`;
  // When there are more places than the map has room for, the summary says how many it shows.
  const room = unseen.size ? `The map has room for ${word(places.size)} of those places; open a force to see the rest.` : '';
  const first = hurts[0] || all[0];
  return { errors: [], rows, map: finish({ id: 'forces', title: 'Outside forces', question: 'What outside its control helps or hurts it, and where?', summary: asMany([said, room, doubt, first ? `${first.f.label}: ${first.t.how}` : ''].filter(Boolean), LIMITS.summary), columns: ['Outside its control', 'Where it lands', 'What it adds up to'], nodes: nodes.map((n) => ({ sub: '', value: '', source: [], ...n })), edges: edges.map(({ label, ...e }) => (label ? { ...e, label } : e)), walkthrough }) };
}

export const TOOL_DRAW = { cash: cashMap, price: priceMap, value: valueMap, debt: debtMap, promises: promisesMap, forces: forcesMap };
