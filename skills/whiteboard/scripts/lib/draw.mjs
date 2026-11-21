// The maps the whiteboard draws itself. The assistant supplies numbers and assumptions; the
// boxes, the figures in them and the words that tie them together are worked out here, so a
// sum on the board can always be traced back to the numbers table and never to a guess.
//
// Each function returns an ordinary map, in the same shape the assistant writes one, and it
// goes through the same checks before it is drawn.
import { LIMITS, list, str } from './model.mjs';
import { ASSUME, amongPeers, cashBridge, debtCover, fmt, latest, pc, per, periodName, priceNeeds, series, withUnit } from './sums.mjs';

/** Keeps a sentence inside the board's limits by ending it early, never by failing. */
const fit = (text, max) => { const t = str(text).replace(/\s+/g, ' '); if (t.length <= max) return t; const cut = t.slice(0, max - 1); return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 40))}…`; };
const clampW = (w) => Math.max(1, Math.min(100, Math.round(w * 10) / 10));
const MON = (p) => periodName(p, 'point');

/** Tidies a map before it is checked: every text inside its limit, empty columns closed up. */
function finish(map) {
  const used = [...new Set(map.nodes.map((n) => n.col))].sort((a, b) => a - b);
  const names = used.map((c) => map.columns[c]);
  for (const n of map.nodes) {
    n.col = used.indexOf(n.col);
    n.label = fit(n.label, LIMITS.label); n.sub = fit(n.sub, LIMITS.sub); n.detail = fit(n.detail, LIMITS.detail); n.value = fit(n.value, LIMITS.value);
  }
  for (const e of map.edges) if (e.label) e.label = fit(e.label, LIMITS.edgeLabel);
  const ids = new Set(map.nodes.map((n) => n.id));
  map.walkthrough = map.walkthrough.map((s) => ({ title: fit(s.title, LIMITS.stepTitle), text: fit(s.text, LIMITS.step), focus: s.focus.filter((f) => ids.has(f)) })).filter((s) => s.focus.length);
  return { ...map, columns: names, summary: fit(map.summary, LIMITS.summary), layout: 'columns' };
}

// ---- Profit to cash ----------------------------------------------------------------------

const USE_LABELS = { acquisitions: 'Bought other businesses', dividends: 'Paid out as dividends', buybacks: 'Bought back its own shares', 'debt-repaid': 'Repaid loans', 'debt-raised': 'New loans taken', 'shares-issued': 'Sold new shares' };
const USE_DETAILS = {
  acquisitions: 'Cash paid to buy other companies or parts of them. Whether it was money well spent shows up later, in what those businesses earn.',
  dividends: 'Cash handed to shareholders. It leaves the business for good.',
  buybacks: 'Cash used to buy the company\'s own shares back from shareholders, which leaves fewer shares to split future profit between.',
  'debt-repaid': 'Cash used to pay lenders back. It lowers the interest bill and the risk, and leaves less for everything else.',
  'debt-raised': 'Money borrowed during the year. It has to be paid back, with interest, out of future cash.',
  'shares-issued': 'Money raised by selling new shares. It does not have to be paid back, but every existing shareholder now owns a slightly smaller part.'
};

export function cashMap(board, period) {
  const r = cashBridge(board.figures, period);
  if (r.errors.length) return { errors: r.errors };
  const u = r.unit;
  const m = (v) => withUnit(v, u);
  const when = periodName(r.period, 'year');
  const ofSales = (v) => (r.sales && r.sales.value > 0 ? `${per((v / r.sales.value) * 100)} of every 100 of sales` : '');
  const basisOf = (x) => (x.basis === 'estimate' ? 'estimate' : 'reported');
  const flows = r.ops.value > 0; // shares of the cash produced only mean something when there was some
  const share = (v) => (flows && v > 0 ? { kind: 'money', weight: clampW((v / r.ops.value) * 100) } : { kind: 'flow' });
  const nodes = [];
  const edges = [];
  nodes.push({ id: 'profit', kind: 'profit', col: 0, label: 'Profit after tax', value: m(r.profit.value), sub: ofSales(r.profit.value), basis: basisOf(r.profit), source: r.profit.source, detail: `What the accounts say was earned in the ${when}. Profit is an accountant's measure, not money in the bank: it counts sales that have not been paid for yet, and spreads the cost of big purchases over many years.` });
  nodes.push({ id: 'ops', kind: 'cash', col: 1, label: 'Cash the business produced', value: m(r.ops.value), sub: ofSales(r.ops.value), basis: basisOf(r.ops), source: r.ops.source, detail: `The cash that actually arrived from customers in the ${when}, less what was paid to staff, suppliers and in tax. This, not profit, is what pays for everything else. It was ${m(Math.abs(r.gap))} ${r.gap >= 0 ? 'more' : 'less'} than profit.` });
  const gapLabel = `${m(Math.abs(r.gap))} ${r.gap >= 0 ? 'more' : 'less'} as cash`;
  edges.push({ from: 'profit', to: 'ops', kind: 'flow', label: r.gap === 0 ? 'all of it arrived as cash' : gapLabel.length <= LIMITS.edgeLabel ? gapLabel : r.gap >= 0 ? 'more arrived as cash' : 'less arrived as cash' });
  let from = 'ops';
  if (r.capex) {
    nodes.push({ id: 'capex', kind: 'cost', col: 2, label: 'Equipment and building products', value: m(r.capex.value), sub: flows ? `${per((r.capex.value / r.ops.value) * 100)} of every 100 of that cash` : '', basis: basisOf(r.capex), source: r.capex.source, detail: `What it spent on things that last longer than a year: equipment, buildings, and the cost of building its own products where the accounts treat that as something owned and not as a running cost.${r.capex.note ? ` ${r.capex.note}` : ''}` });
    nodes.push({ id: 'left', kind: 'profit', col: 3, label: 'Cash left over', value: m(r.left), sub: ofSales(r.left), basis: 'worked', source: [...new Set([...r.ops.source, ...r.capex.source])], detail: 'The cash the business produced, less what it spent on equipment and building products. Some call this free cash flow. It is not all free: loans and other promises still have to be met out of it.' });
    edges.push({ from: 'ops', to: 'capex', label: 'spent first', ...share(r.capex.value) });
    edges.push({ from: 'ops', to: 'left', label: r.left > 0 ? 'left over' : 'nothing left', ...share(r.left) });
    from = 'left';
  } else {
    nodes.push({ id: 'capex', kind: 'question', col: 2, label: 'Spent on the business', sub: 'not in the numbers yet', detail: 'What it spent on equipment and building products in this year has not been found yet, so the cash left over cannot be worked out. Until it is, this map stops here.' });
    edges.push({ from: 'ops', to: 'capex', label: 'not known' });
  }
  for (const x of r.uses) {
    nodes.push({ id: x.id, kind: 'cash', col: 4, label: USE_LABELS[x.id], value: m(x.value), sub: flows ? `${per((x.value / r.ops.value) * 100)} of every 100 of cash produced` : '', basis: basisOf(x), source: x.source, detail: `${USE_DETAILS[x.id]}${x.note ? ` ${x.note}` : ''}` });
    edges.push({ from, to: x.id, ...share(x.value) });
  }
  const extras = r.raised.map((x) => ({ ...x, label: USE_LABELS[x.id], detail: USE_DETAILS[x.id], kind: 'revenue', basis: basisOf(x) }));
  if (r.kept !== null) {
    const fits = r.moved === null ? '' : Math.abs(r.unexplained) <= Math.max(1, Math.abs(r.ops.value) * 0.03) ? ` The cash on hand ${r.moved >= 0 ? 'rose' : 'fell'} by ${m(Math.abs(r.moved))} over the year, which matches.` : ` The cash on hand actually ${r.moved >= 0 ? 'rose' : 'fell'} by ${m(Math.abs(r.moved))}. The difference of ${m(Math.abs(r.unexplained))} is other items not shown here, such as interest, investments bought or sold, and currency moves.`;
    const src = [...new Set(r.sources)];
    if (r.kept >= 0) {
      nodes.push({ id: 'kept', kind: 'cash', col: 4, label: 'Added to its savings', value: m(r.kept), basis: 'worked', source: src, detail: `What remains after everything else on this map. It is worked out by taking the other boxes away from the cash left over.${fits}` });
      edges.push({ from, to: 'kept', ...share(r.kept) });
    } else extras.push({ id: 'kept', label: 'Taken from its savings', value: -r.kept, kind: 'cash', basis: 'worked', source: src, detail: `The business paid out more than it had left over, so the rest came from cash it already held. It is worked out by taking the other boxes away from the cash left over.${fits}` });
  }
  // Money that came from outside the year's trading helps pay for the biggest thing the cash went on.
  const biggest = [...r.uses].sort((a, b) => b.value - a.value)[0];
  for (const x of extras) {
    nodes.push({ id: x.id, kind: x.kind, col: 3, label: x.label, value: m(x.value), basis: x.basis, source: x.source, detail: x.detail });
    edges.push({ from: x.id, to: biggest ? biggest.id : nodes.some((n) => n.id === 'left') ? 'left' : 'ops', label: biggest ? 'helped pay for' : 'filled the gap', ...share(x.value) });
  }
  const went = [...r.uses.map((x) => `${m(x.value)} ${({ acquisitions: 'bought other businesses', dividends: 'went out as dividends', buybacks: 'bought back shares', 'debt-repaid': 'repaid loans' })[x.id]}`)];
  const tail = r.kept === null ? '' : r.kept >= 0 ? `${m(r.kept)} was added to its savings` : `${m(-r.kept)} came out of its savings`;
  const walkthrough = [
    { title: 'Start with profit', focus: ['profit'], text: `The accounts show a profit of ${m(r.profit.value)} for the ${when}. Profit is not money in the bank: it counts sales not yet paid for, and spreads the cost of big purchases over many years.` },
    { title: 'What actually arrived', focus: ['ops'], text: `The cash that came in from running the business was ${m(r.ops.value)}, ${r.gap === 0 ? 'the same as' : `${m(Math.abs(r.gap))} ${r.gap > 0 ? 'more' : 'less'} than`} profit. ${r.notes[0] || 'When the two stay close year after year, the profit can be trusted more.'}` },
    r.capex
      ? { title: 'What it had to spend first', focus: ['capex', 'left'], text: `Before anything else, ${m(r.capex.value)} went on equipment and building products. That left ${m(r.left)}. This is the cash it is free to use, though loans and other promises still come out of it.` }
      : { title: 'What it had to spend first', focus: ['capex'], text: 'What it spent on equipment and building products is not in the numbers yet, so the cash left over cannot be worked out. That figure is the next thing to find.' },
    { title: 'Where the rest went', focus: [...r.uses.map((x) => x.id), 'kept', ...extras.map((x) => x.id)].filter((id) => nodes.some((n) => n.id === id)).concat(r.uses.length || r.kept !== null || extras.length ? [] : ['ops']), text: went.length || tail ? `${[...went, tail].filter(Boolean).join('; ')}.${extras.filter((x) => x.id !== 'kept').length ? ` It also took in ${extras.filter((x) => x.id !== 'kept').map((x) => `${m(x.value)} from ${x.id === 'debt-raised' ? 'new loans' : 'selling new shares'}`).join(' and ')}.` : ''}` : 'Nothing else is recorded for this year: no dividends, share buy-backs, purchases of other businesses or loan repayments are in the numbers table.' }
  ];
  if (r.notes.length > 1) walkthrough.push({ title: 'What to take from it', focus: [nodes.some((n) => n.id === 'left') ? 'left' : 'ops'], text: r.notes.slice(1).join(' ') });
  const summary = `Of ${m(r.profit.value)} of profit in the ${when}, ${m(r.ops.value)} arrived as cash.${r.capex ? ` After ${m(r.capex.value)} spent on the business, ${m(r.left)} was left.` : ''}${went.length ? ` ${went[0][0].toUpperCase()}${went[0].slice(1)}.` : ''}`;
  return { errors: [], period: r.period, missing: r.missing, notes: r.notes, map: finish({ id: 'cash', title: 'Profit to cash', question: 'How much of the profit turned into cash, and where did the cash go?', summary, columns: ['Profit', 'Cash that came in', 'Spent on the business', 'What was left', 'Where it went'], nodes: nodes.map((n) => ({ sub: '', value: '', source: [], ...n })), edges, walkthrough }) };
}

// ---- What today's price needs ------------------------------------------------------------

/** The assumptions as plain numbers, the way the sums take them. */
export const plainAssume = (assume) => Object.fromEntries(Object.entries(assume || {}).map(([k, v]) => [k, v && typeof v === 'object' ? v.value : v]));

const NUDGE_LABEL = {
  return: (to) => `If an owner needed ${to}% a year`,
  margin: (to) => `If it kept only ${to} of every 100`,
  invest: (to) => `If it had to put in ${to} per 100`,
  after: (to) => `If growth afterwards was ${to}%`,
  years: (to) => `If faster growth lasted ${to} years`,
  earns: (to) => `If it earned only ${to} of every 100`
};
const noneWords = (r) => (r.none === 'high' ? `more than the sums can reach` : r.none === 'low' ? `none at all` : `cannot be worked out`);

/** One sentence that states every assumption, so no answer on the map stands without them. */
export function assumeWords(a) {
  const base = `An owner needs ${a.return}% a year. Faster growth lasts ${a.years} years, then ${a.after}% a year.`;
  return a.method === 'lender'
    ? `${base} It earns ${a.earns} on every 100 of shareholders' funds.`
    : `${base} It keeps ${a.margin} of every 100 of sales as profit, pays ${a.tax}% tax on it, and puts in ${a.invest} for every 100 of new yearly sales.`;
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
  const when = periodName(r.period, 'year');
  const nodes = [];
  const edges = [];
  const priceSrc = [...new Set([...list(latest(series(board.figures, 'price'))?.source), ...list(latest(series(board.figures, 'shares'))?.source), ...list(latest(series(board.figures, 'market-value'))?.source)])];
  if (r.price !== null) {
    nodes.push({ id: 'price', kind: 'price', col: 0, label: 'Share price', value: withUnit(r.price, cur), sub: MON(r.priceDate), basis: 'reported', source: list(latest(series(board.figures, 'price')).source), detail: 'What one share cost on that day. Everything on this map starts here. It asks what the business must do for this price to be earned, not whether the price is right.' });
    nodes.push({ id: 'whole', kind: 'price', col: 1, label: 'All the shares together', value: m(r.marketValue), basis: series(board.figures, 'market-value') ? 'reported' : 'worked', source: priceSrc, detail: `The share price times the number of shares${r.shares !== null ? ` (${fmt(r.shares)} ${series(board.figures, 'shares').unit.replace(/\s*shares$/i, '')})` : ''}. This is what the stock market says the whole company is worth to its shareholders today.` });
    edges.push({ from: 'price', to: 'whole', label: 'times every share' });
  } else nodes.push({ id: 'whole', kind: 'price', col: 0, label: 'Price of the whole company', value: m(r.marketValue), sub: MON(r.priceDate), basis: 'reported', source: priceSrc, detail: 'What all the shares together cost on that day. Everything on this map starts here. It asks what the business must do for this price to be earned, not whether the price is right.' });
  let top = 'whole';
  if (!lender) {
    nodes.push({ id: 'biz', kind: 'price', col: 1, label: 'The business itself', value: m(r.target), basis: 'worked', source: r.sources, detail: `Whoever bought every share would also get its cash (${m(r.cash)}) and take on its loans (${m(r.debt)}). Take the cash off and add the loans, and the business alone is priced at ${m(r.target)}.` });
    edges.push({ from: 'whole', to: 'biz', label: 'less cash, plus loans' });
    top = 'biz';
  }
  const g = r.needs.growth;
  const gText = g.value !== undefined ? `${pc(g.value)} a year` : '';
  nodes.push({ id: 'grow', kind: 'needs', col: 2, label: `${lender ? 'Profit' : 'Sales'} growth it needs`, value: g.value !== undefined ? `${gText} for ${a.years} years` : g.none === 'low' ? 'none' : 'more than 60% a year', basis: 'worked', source: r.sources,
    detail: g.value !== undefined ? `With the assumptions on this map, ${what} must grow this fast every year for ${a.years} years for today's price to be earned. Slower, and an owner earns less than the ${a.return}% a year assumed. Faster, and more. This is what the price requires. It is not a forecast, and not what the shares are worth.`
      : g.none === 'low' ? `With the assumptions on this map, today's price is earned even if ${what} shrank by a fifth every year. Check the assumptions before reading anything into that.` : `With the assumptions on this map, even 60% growth a year for ${a.years} years would not earn today's price. Either the assumptions are too harsh for this business, or the price expects something the sums do not capture.` });
  edges.push({ from: top, to: 'grow', label: 'needs' });
  if (typeof a.growth === 'number') {
    const k = lender ? r.needs.earns : r.needs.margin;
    nodes.push({ id: 'keep', kind: 'needs', col: 2, label: lender ? 'Or what it must earn' : 'Or the profit it must keep', value: k.value !== undefined ? `${per(k.value)} of every 100` : noneWords(k), sub: `if ${what} grew ${pc(a.growth)} a year`, basis: 'worked', source: r.sources, detail: `The same sum turned round. Hold growth at ${pc(a.growth)} a year for ${a.years} years, and this is ${lender ? "what it would have to earn on each 100 of shareholders' funds" : 'how much of each 100 of sales it would have to keep as profit from running the business'} for today's price to be earned.` });
    const y = r.needs.years;
    nodes.push({ id: 'long', kind: 'needs', col: 2, label: 'Or how long it must last', value: y.value !== undefined ? `${y.value} year${y.value === 1 ? '' : 's'}` : 'more than 40 years', sub: `at ${pc(a.growth)} a year`, basis: 'worked', source: r.sources, detail: `Hold growth at ${pc(a.growth)} a year and the other assumptions as they are, and this is how many years the faster growth must last before it slows to ${a.after}% a year.` });
    edges.push({ from: top, to: 'keep', label: 'or' }, { from: top, to: 'long', label: 'or' });
  }
  const hist = r.today.growth;
  const baseSrc = list(latest(series(board.figures, lender ? 'profit' : 'sales')).source);
  if (hist.length) {
    const one = hist.find((h) => h.years === 1);
    const long = [...hist].reverse().find((h) => h.years > 1);
    const best = long || one;
    nodes.push({ id: 'did', kind: 'evidence', col: 3, label: 'How fast it has grown', value: one ? `${pc(one.rate)} last year` : `${pc(best.rate)} a year`, sub: long ? `${pc(long.rate)} a year over ${long.years} years` : '', basis: 'reported', source: baseSrc, detail: `Growth in ${what} up to the ${when}, worked out from the numbers table: ${hist.map((h) => `${pc(h.rate)} a year over ${h.years === 1 ? 'the last year' : `${h.years} years`}`).join(', ')}. The past is not a promise, but it is the only track record there is.` });
    if (g.value !== undefined) edges.push({ from: 'did', to: 'grow', kind: best.rate >= g.value ? 'supports' : 'threatens', label: best.rate >= g.value ? 'has been faster' : 'has been slower' });
    else edges.push({ from: 'did', to: 'grow', label: 'for comparison' });
  } else {
    nodes.push({ id: 'did', kind: 'question', col: 3, label: 'How fast it has grown', sub: 'needs an earlier year', detail: `The numbers table has only one year of ${what}, so past growth cannot be worked out. Add the year before and draw the map again.` });
    edges.push({ from: 'did', to: 'grow', label: 'for comparison' });
  }
  const now = lender ? r.today.earns : r.today.margin;
  if (now !== null) {
    nodes.push({ id: 'keeps', kind: 'evidence', col: 3, label: lender ? 'What it earns today' : 'What it keeps today', value: `${per(now)} of every 100`, basis: r.today.from.basis, source: r.today.from.source, detail: lender ? `Profit after tax for the ${when} on each 100 of shareholders' funds. The sums assume ${a.earns}.` : `Profit from running the business, after wear and tear and before interest and tax, on each 100 of sales in the ${when}. The sums assume ${a.margin}.` });
    edges.push({ from: 'keeps', to: nodes.some((n) => n.id === 'keep') ? 'keep' : 'grow', label: "today's level" });
  }
  if (r.today.multiple !== null) {
    const past = r.today.past;
    const peers = amongPeers(r.today.multiple, board.peers);
    nodes.push({ id: 'mult', kind: 'evidence', col: 3, label: `Price for each 1 of yearly profit`, value: `${fmt(r.today.multiple)} times`, sub: past ? `its own past: ${fmt(past.low)} to ${fmt(past.high)}, middle ${fmt(past.middle)}` : '', basis: 'worked', source: [...new Set([...priceSrc, ...list(latest(series(board.figures, 'profit'))?.source), ...list(board.peers).flatMap((x) => list(x.source))])],
      detail: `The price of all the shares divided by profit after tax for the ${periodName(r.today.profitPeriod, 'year')}. A low number is not a bargain by itself: a business that grows slower or is riskier earns a lower one.${peers ? ` Rivals: ${peers.rows.map((x) => `${x.name} ${fmt(x.multiple)}${typeof x.growth === 'number' ? ` (growing ${pc(x.growth)} a year)` : ''}`).join(', ')}.` : ''}` });
    edges.push({ from: 'mult', to: 'whole', label: 'another way to see it' });
  }
  const setBy = Object.entries(board.assume || {}).filter(([, v]) => v && v.by === 'investor').map(([k]) => k);
  nodes.push({ id: 'assume', kind: 'assumed', col: 4, label: 'The assumptions', sub: 'change one and the answer moves', basis: 'assumed', detail: `${assumeWords(a)}${setBy.length ? ` You set ${setBy.map((k) => `"${k}"`).join(' and ')} yourself.` : ''} Open Numbers to see who set each one and why.` });
  edges.push({ from: 'assume', to: 'grow', label: 'decides' });
  const shown = r.sens.filter((s) => s.move !== 0).slice(0, 2);
  for (const s of shown) {
    const id = `if-${s.key}`;
    nodes.push({ id, kind: 'assumed', col: 4, label: NUDGE_LABEL[s.key](s.to), value: s.growth !== null ? `needs ${pc(s.growth)} a year` : 'no answer in range', sub: gText ? `not ${gText}` : '', basis: 'worked', detail: `Everything else left as it is: if ${s.words} ${s.to} and not ${s.from} (${s.unit}), the growth needed moves ${s.growth !== null ? `from ${gText} to ${pc(s.growth)} a year` : 'beyond what the sums can reach'}. Of all the assumptions, this is ${s === shown[0] ? 'the one' : 'the next one'} the answer leans on most.` });
    edges.push({ from: id, to: 'grow', kind: s.move > 0 ? 'threatens' : 'supports' });
  }
  const tried = list(board.whatifs).slice(-3).map((w) => ({ w, r: priceNeeds(board.figures, { ...a, ...w.set }) })).filter((x) => !x.r.errors.length);
  for (const { w, r: alt } of tried) {
    const ag = alt.needs.growth;
    nodes.push({ id: w.id, kind: 'whatif', col: 4, label: w.label, value: ag.value !== undefined ? `needs ${pc(ag.value)} a year` : ag.none === 'low' ? 'needs no growth' : 'no answer in range', sub: gText ? `not ${gText}` : '', basis: 'worked', detail: `${w.by === 'investor' ? 'You asked' : 'Tried'}: "${w.said}". Changed for this case only: ${Object.entries(w.set).map(([k, v]) => `${ASSUME[k].name.toLowerCase()} ${v}`).join('; ')}. The map's own answer is unchanged.` });
    edges.push({ from: w.id, to: 'grow', label: 'what if' });
  }
  const lead = r.sens.find((s) => s.move !== 0);
  const walkthrough = [
    { title: 'Start with the price', focus: ['price', 'whole', 'biz'], text: `${r.price !== null ? `One share costs ${withUnit(r.price, cur)}. ` : ''}All the shares together cost ${m(r.marketValue)}.${lender ? '' : ` With its cash taken off and its loans added, the business itself is priced at ${m(r.target)}.`} This map does not say whether that is cheap or dear. It asks what the business has to do to earn it.` },
    { title: 'What the price needs', focus: ['grow', 'keep', 'long'], text: `${g.value !== undefined ? `Under the assumptions on the right, ${what} must grow ${gText} for ${a.years} years.` : g.none === 'low' ? `Under the assumptions on the right, the price is earned without any growth at all.` : `Under the assumptions on the right, no growth the sums can reach earns this price.`}${typeof a.growth === 'number' && (lender ? r.needs.earns : r.needs.margin).value !== undefined ? ` Hold growth at ${pc(a.growth)} instead, and it would need to ${lender ? 'earn' : 'keep'} ${fmt((lender ? r.needs.earns : r.needs.margin).value)} of every 100${r.needs.years.value !== undefined ? `, or keep growing for ${r.needs.years.value} years` : ''}.` : ''}` },
    { title: 'Against what it has done', focus: ['did', 'keeps', 'mult'], text: `${hist.length ? `${what[0].toUpperCase()}${what.slice(1)} grew ${hist.map((h) => `${pc(h.rate)} ${h.years === 1 ? 'last year' : `a year over ${h.years} years`}`).join(' and ')}.` : `Past growth is not in the numbers yet.`}${now !== null ? ` It ${lender ? 'earns' : 'keeps'} ${fmt(now)} of every 100 today; the sums assume ${lender ? a.earns : a.margin}.` : ''}${r.today.multiple !== null ? ` The shares cost ${fmt(r.today.multiple)} times last year's profit.` : ''}` },
    { title: 'What the answer rests on', focus: ['assume', ...shown.map((s) => `if-${s.key}`), ...tried.map((x) => x.w.id)], text: `Nothing here is a forecast. ${assumeWords(a)}${lead && lead.growth !== null && g.value !== undefined ? ` The one that matters most: if ${lead.words} ${lead.to} and not ${lead.from}, the growth needed moves from ${pc(g.value)} to ${pc(lead.growth)}.` : ''}` },
    { title: 'What it does not say', focus: ['grow'], text: 'This is one way the price could be earned, not the only one, and not a view on what the shares are worth. Whether the business can do this, for this long, is the judgement the other maps are there to inform.' }
  ];
  const summary = g.value !== undefined ? `At ${r.price !== null ? `${withUnit(r.price, cur)} a share` : m(r.marketValue)}, and under the assumptions shown, ${what} must grow ${gText} for ${a.years} years.${hist.length ? ` It grew ${pc(hist[0].rate)} last year.` : ''} This is what the price requires, not a forecast.` : `Under the assumptions shown, ${g.none === 'low' ? 'today\'s price is earned without any growth' : 'no growth the sums can reach earns today\'s price'}. Check the assumptions before reading anything into that.`;
  return { errors: [], warnings: r.warnings, result: r, tried: tried.map((x) => ({ id: x.w.id, label: x.w.label, growth: x.r.needs.growth })), map: finish({ id: 'price', title: 'What the price needs', question: "What has to happen for today's share price to be earned?", summary, columns: ["Today's price", 'What that buys', 'What the price needs', 'What it has done', 'What the answer rests on'], nodes: nodes.map((n) => ({ sub: '', value: '', source: [], ...n })), edges, walkthrough }) };
}

// ---- Debt --------------------------------------------------------------------------------

const COVER = { cash: 'covered by cash on hand', business: 'needs the business to keep producing cash', lines: 'needs its unused bank lines', new: 'needs new borrowing' };

export function debtMap(board) {
  const r = debtCover(board.debt, board.figures);
  if (r.errors.length) return { errors: r.errors };
  const m = (v) => withUnit(v, r.unit);
  const src = list(board.debt.source);
  const nodes = [{ id: 'owed', kind: 'cost', col: 0, label: 'Loans to repay', value: m(r.total), sub: `as of ${MON(r.asOf)}`, basis: 'reported', source: src, detail: `Everything on this map that the company has borrowed and must pay back, as its balance sheet stood in ${MON(r.asOf)}.${str(board.debt.note) ? ` ${str(board.debt.note)}` : ''}` }];
  const edges = [];
  const pays = { cash: { id: 'cash', kind: 'cash', col: 2, label: 'Cash on hand', value: m(r.cash), sub: `as of ${MON(r.cashAt)}`, basis: 'reported', source: list(latest(series(board.figures, 'cash')).source), detail: 'Cash and investments it could turn into cash. This is the surest way to repay a loan: it is already there.' } };
  if (r.yearly !== null) pays.business = { id: 'business', kind: 'cash', col: 2, label: 'Cash the business produces', value: `${m(r.yearly)} a year`, sub: `at the rate of the ${periodName(r.yearlyPeriod, 'year')}`, basis: 'assumed', source: r.sources, detail: `What the business produced in cash last year, less what it spent on equipment and building products. The map assumes it keeps that up. That is an assumption, not a fact: a bad year would produce less.` };
  if (r.lines > 0) pays.lines = { id: 'lines', kind: 'asset', col: 2, label: 'Bank lines not yet used', value: m(r.lines), basis: 'reported', source: src, detail: 'Loans its banks have agreed to but it has not drawn. They help, but they usually come with conditions, and using them only swaps one loan for another.' };
  const used = new Set();
  r.rows.forEach((x, i) => {
    const id = `due${i + 1}`;
    nodes.push({ id, kind: x.cover === 'cash' ? 'cost' : 'risk', col: 1, label: x.what || `Due by ${MON(x.by)}`, value: m(x.amount), sub: `by ${MON(x.by)}: ${COVER[x.cover]}`, basis: 'reported', source: src, detail: `${m(x.amount)} must be repaid by ${MON(x.by)}. Counting everything due before it, that makes ${m(x.owedByThen)} by then. ${x.cover === 'cash' ? 'The cash on hand covers it.' : x.cover === 'business' ? `The cash on hand does not cover it alone. It also needs about ${m(Math.max(0, x.owedByThen - r.cash))} of the cash the business is assumed to produce in the ${x.months} months before then.` : x.cover === 'lines' ? 'Cash on hand and the cash the business is assumed to produce do not cover it. It needs the bank lines too.' : 'Nothing on this map covers it. It needs new borrowing, a sale of something it owns, or new shares.'}` });
    edges.push({ from: 'owed', to: id, kind: 'money', weight: clampW((x.amount / r.total) * 100), label: `by ${MON(x.by)}` });
    const via = x.cover === 'new' ? null : pays[x.cover] ? x.cover : 'cash';
    if (via) { used.add(via); edges.push({ from: via, to: id, kind: 'supports', label: 'pays' }); }
  });
  for (const k of Object.keys(pays)) if (!used.has(k)) edges.push({ from: k, to: `due${r.rows.length}`, kind: 'supports', label: 'in reserve' });
  nodes.push(...Object.values(pays));
  if (r.rows.some((x) => x.cover === 'new')) {
    nodes.push({ id: 'gap', kind: 'risk', col: 2, label: 'Needs money from outside', sub: 'new loans, a sale, or new shares', detail: 'At least one repayment is larger than everything the map can see to pay it with. That is common and often fine, since companies routinely replace old loans with new ones. But it depends on lenders being willing when the day comes.' });
    for (const [i, x] of r.rows.entries()) if (x.cover === 'new') edges.push({ from: 'gap', to: `due${i + 1}`, kind: 'threatens', label: 'the shortfall' });
  }
  const first = r.rows[0];
  const pinch = r.pinch;
  const walkthrough = [
    { title: 'What it owes', focus: ['owed'], text: `It has ${m(r.total)} of loans to repay, as its balance sheet stood in ${MON(r.asOf)}.` },
    { title: 'When it falls due', focus: r.rows.map((_, i) => `due${i + 1}`), text: `The first ${m(first.amount)} is due by ${MON(first.by)}.${r.rows.length > 1 ? ` The last on this map is due by ${MON(r.rows.at(-1).by)}.` : ''} A loan matters most when it falls due: that is the day the money has to be found.` },
    { title: 'What it can pay with', focus: Object.keys(pays), text: `It has ${m(r.cash)} of cash on hand${r.yearly !== null ? `, and the business produced ${m(r.yearly)} of spare cash last year` : ''}${r.lines > 0 ? `, with ${m(r.lines)} of bank lines it has not used` : ''}.${r.yearly !== null ? ' That the business keeps producing cash at that rate is an assumption.' : ''}` },
    { title: pinch ? 'Where it gets tight' : 'Is anything tight?', focus: [pinch ? `due${r.rows.indexOf(pinch) + 1}` : 'cash'], text: pinch ? `The repayment due by ${MON(pinch.by)} is the first one the cash on hand does not cover: it ${COVER[pinch.cover]}.` : 'No. The cash on hand covers every repayment on this map, without counting on anything the business has yet to earn.' }
  ];
  const summary = `${m(r.total)} of loans against ${m(r.cash)} of cash on hand. ${pinch ? `The first repayment that cash alone does not cover is due by ${MON(pinch.by)}: it ${COVER[pinch.cover]}.` : 'Cash on hand covers every repayment shown.'}`;
  return { errors: [], result: r, map: finish({ id: 'debt', title: 'Debt', question: 'What does it owe, when is it due, and what can it pay with?', summary, columns: ['What it owes', 'When it falls due', 'What it can pay with'], nodes: nodes.map((n) => ({ sub: '', value: '', source: [], ...n })), edges, walkthrough }) };
}

export const TOOL_DRAW = { cash: cashMap, price: priceMap, debt: debtMap };
