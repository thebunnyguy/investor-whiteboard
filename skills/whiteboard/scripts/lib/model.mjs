// What a board is, and the rules a map must pass before it is drawn. The server and the
// command-line tool both use this file, so a map is checked the same way wherever it enters.

export const VERSION = '0.4.1';

/** The six maps every company explanation must have, in the order they are drawn. */
export const BASE_MAPS = [
  { id: 'business', title: 'Business', needs: ['company', 'product', 'customer'] },
  { id: 'money', title: 'Money flow', needs: ['revenue', 'cost', 'profit'] },
  { id: 'supply', title: 'Supply chain', needs: [['supplier', 'input'], ['company', 'process', 'asset']] },
  { id: 'technology', title: 'Technology', needs: ['tech'] },
  { id: 'competition', title: 'Competition', needs: ['company', 'competitor'] },
  { id: 'thesis', title: 'Thesis', needs: ['claim', 'pillar', 'risk', 'signal'] }
];

/** Every kind of box, with the plain name the page shows and the marker colour it is drawn in. */
/**
 * A lookup table with nothing in it but what is written here. A plain object also answers to "constructor"
 * and "toString", which is how a made-up kind, effect or assumption could pass for one of these.
 */
export const table = (o) => Object.assign(Object.create(null), o);

export const NODE_KINDS = table({
  company: { name: 'The company', ink: 'solid' },
  product: { name: 'What it sells', ink: 'ink' },
  process: { name: 'What it does', ink: 'ink' },
  channel: { name: 'How it reaches buyers', ink: 'ink' },
  asset: { name: 'What it owns', ink: 'ink' },
  customer: { name: 'Who buys', ink: 'blue' },
  supplier: { name: 'Who supplies it', ink: 'blue' },
  input: { name: 'What it needs', ink: 'blue' },
  partner: { name: 'Who it works with', ink: 'blue' },
  tech: { name: 'Technology', ink: 'blue' },
  revenue: { name: 'Money coming in', ink: 'green' },
  profit: { name: 'What is left', ink: 'green' },
  cash: { name: 'Where the money goes', ink: 'green' },
  strength: { name: 'What protects it', ink: 'green' },
  evidence: { name: 'Evidence', ink: 'green' },
  cost: { name: 'Money going out', ink: 'red' },
  competitor: { name: 'Rival', ink: 'red' },
  substitute: { name: 'Another way to do the job', ink: 'red' },
  entrant: { name: 'New challenger', ink: 'red' },
  risk: { name: 'What could go wrong', ink: 'red' },
  claim: { name: 'The idea', ink: 'solid' },
  pillar: { name: 'What must be true', ink: 'ink' },
  signal: { name: 'What to watch', ink: 'mark' },
  question: { name: 'Not known yet', ink: 'mark' },
  note: { name: 'Note', ink: 'ink' },
  // The investor's own view, in their words. Only the "view" commands create or change one.
  yours: { name: 'Your view', ink: 'violet' },
  // Boxes only the whiteboard itself draws, on the maps it works out itself. "key" is what the Key
  // calls a colour when several kinds share one name.
  price: { name: 'Price today', ink: 'solid' },
  needs: { name: 'What the price needs', ink: 'mark' },
  assumed: { name: 'Assumption', ink: 'blue' },
  whatif: { name: 'What if', ink: 'ink' },
  case: { name: 'One way it could go', ink: 'blue' },
  worth: { name: 'What it could be worth', ink: 'mark' },
  room: { name: 'Room for error', ink: 'ink' },
  rule: { name: 'Your own rule', ink: 'violet' },
  promise: { name: 'What was promised', ink: 'ink' },
  kept: { name: 'What happened', ink: 'green', key: 'Kept on time' },
  slipped: { name: 'What happened', ink: 'mark', key: 'Late, or pushed back' },
  broken: { name: 'What happened', ink: 'red', key: 'Not kept, or dropped' },
  notdue: { name: 'What happened', ink: 'ink', key: 'Not due yet, or just fallen due' },
  record: { name: 'Taken together', ink: 'solid' },
  force: { name: 'Outside its control', ink: 'blue' },
  place: { name: 'Where it lands', ink: 'ink' }
});
/** Kinds and bases that only a map the whiteboard draws itself may use. */
export const TOOL_KINDS = ['price', 'needs', 'assumed', 'whatif', 'case', 'worth', 'room', 'rule', 'promise', 'kept', 'slipped', 'broken', 'notdue', 'record', 'force', 'place'];
export const TOOL_BASES = ['worked', 'assumed'];
/** The maps the whiteboard draws itself. The assistant supplies what they are drawn from, never these boxes. */
export const TOOL_MAPS = table({ cash: 'Profit to cash', price: 'What the price needs', value: 'What it could be worth', debt: 'Debt', promises: 'Promises kept', forces: 'Outside forces' });
/** What each of those maps is drawn from, how to get it drawn, how to change what it shows, and where a new document's news about it goes. */
const NUMBERS = { from: 'the numbers table', bring: 'Give the new figures under "numbers"' };
export const TOOL_FROM = table({
  cash: { ...NUMBERS, draw: 'put the figures in with "numbers -", then run "cash"', change: 'change the numbers ("numbers -")' },
  price: { ...NUMBERS, draw: 'put the figures in with "numbers -", then send the assumptions with "price -"', change: 'change the numbers ("numbers -") or the assumptions ("price -")' },
  value: { ...NUMBERS, draw: 'set the assumptions with "price -", then send the three cases with "value -"', change: 'change the numbers ("numbers -"), the assumptions ("price -") or the cases ("value -")' },
  debt: { ...NUMBERS, draw: 'send what must be repaid and when with "debt -"', change: 'change the numbers ("numbers -") or the repayments ("debt -")' },
  promises: { from: 'the promises recorded', bring: 'Give what happened under "promises"', draw: 'send what was promised, for when, and what happened with "promises -"', change: 'record what happened, or a new date, with "promises -"' },
  forces: { from: 'the outside forces recorded', bring: 'Give what has changed under "forces"', draw: 'send what is happening outside the company, and what it touches, with "forces -"', change: 'change what is recorded with "forces -"' }
});

export const EDGE_KINDS = table({
  flow: 'Goods, services or work moving from one to the other',
  money: 'Money moving from one to the other',
  depends: 'One needs the other to work',
  competes: 'They fight for the same buyers',
  supports: 'One makes the other more likely',
  threatens: 'One puts the other at risk'
});

export const BASIS = table({ reported: 'Reported', estimate: 'Estimate', view: 'Opinion', unverified: 'Not confirmed', investor: 'Your view', worked: 'Worked out', assumed: 'Assumption' });

/** What kind of document a source is. Money figures need one of the first four. "official" is for what happens outside the company: a central bank's decision, a tax notice, a regulator's order. */
export const SOURCE_TYPES = table({ filing: 'Official filing', company: 'Company document', exchange: 'Stock exchange', data: 'Data site', official: 'Government or regulator', news: 'News', other: 'Other' });
export const STRONG_SOURCES = ['filing', 'company', 'exchange', 'data'];
export const MONEY_KINDS = ['revenue', 'cost', 'profit', 'cash'];
export const VIEW_STANDINGS = table({ untested: 'Not tested yet', supported: 'The evidence supports it', mixed: 'The evidence is mixed', contradicted: 'The evidence goes against it' });

// Sites whose kind is known. Used to fill in a missing "type" and to warn when the stated one looks wrong.
const HOSTS = [
  [/(^|\.)(sec\.gov|sebi\.gov\.in)$/, 'filing'],
  [/(^|\.)(bseindia\.com|nseindia\.com|londonstockexchange\.com|hkexnews\.hk|asx\.com\.au|jpx\.co\.jp|euronext\.com)$/, 'exchange'],
  [/(^|\.)screener\.in$/, 'data'],
  [/(^|\.)(rbi\.org\.in|gov|gov\.[a-z]{2}|europa\.eu|bankofengland\.co\.uk)$/, 'official'],
  [/(^|\.)(reuters\.com|bloomberg\.com|ft\.com|wsj\.com|cnbc\.com|indiatimes\.com|livemint\.com|moneycontrol\.com|business-standard\.com|thehindubusinessline\.com|financialexpress\.com|businesstoday\.in|ndtvprofit\.com|forbes\.com|fortune\.com|marketwatch\.com|barrons\.com|seekingalpha\.com|fool\.com|yahoo\.com|investing\.com)$/, 'news']
];
export function hostType(url) {
  try { const h = new URL(url).hostname.toLowerCase(); for (const [re, t] of HOSTS) if (re.test(h)) return t; } catch { /* not a web address */ }
  return '';
}

export const LIMITS = { label: 38, sub: 72, detail: 440, value: 28, edgeLabel: 32, summary: 240, question: 120, step: 340, stepTitle: 60, column: 30, ask: 600, noteText: 700, noteExample: 420, notePoint: 170, said: 440, changeNote: 200, headline: 260 };

// Words an everyday investor shouldn't have to look up. Allowed when the same text explains them.
const JARGON = ['EBITDA', 'EBIT', 'CAGR', 'TAM', 'capex', 'opex', 'ROCE', 'ROE', 'ROIC', 'FCF', 'ARPU', 'P/E', 'moat', 'operating leverage', 'working capital', 'headwind', 'tailwind', 'synergy', 'synergies', 'vertical integration', 'backward integration', 'forward integration', 'gross margin', 'basis points', 'bps', 'YoY', 'QoQ', 'top line', 'bottom line', 'OEM', 'B2B', 'B2C', 'SKU', 'monetise', 'monetize'];
const EXPLAINS = /\(|\bmeans\b|\bthat is\b|\bwhich is\b|\bie\b|\bi\.e\./i;

export const str = (v) => (typeof v === 'string' ? v.trim() : '');
/** A short name for a map, a box or a series. Words every object answers to ("constructor", "valueOf") are not names: they break whatever looks things up by name. */
export const isId = (v) => typeof v === 'string' && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(v) && !(v in Object.prototype);
export const list = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
// `wb show` prints every field, with "" or null where nothing was given. Those count as not given,
// so a map printed by `show` can be edited and sent straight back.
export const given = (v) => v !== undefined && v !== null && v !== '';

/** A date on this computer's calendar, as YYYY-MM-DD. The clock in London is hours behind India's: a date taken from it is still yesterday's at two in the morning. */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function slug(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'board';
}

export function newBoard({ name, ticker, exchange, line, agent, sample } = {}) {
  const now = new Date().toISOString();
  return {
    id: `${slug(name)}-${localDay()}-${Math.random().toString(36).slice(2, 6)}`,
    company: { name: str(name), ticker: str(ticker), exchange: str(exchange), line: str(line) },
    agent: agent || null,
    status: '',
    startedAt: now,
    updatedAt: now,
    done: false,
    /** True for the made-up company that shows how the board works. It is never saved or remembered. */
    sample: !!sample,
    /** True when the board was finished without any source to check its figures against. The page says so. */
    unchecked: false,
    maps: [],
    sources: [],
    followUps: [],
    /** The investor's own views on this company, in their words. Research never rewrites these. */
    views: [],
    /** Questions typed on the board, and what was answered. */
    chat: [],
    /** One entry each time new disclosures were reconciled with the board. */
    reports: [],
    /** The numbers table: every figure the board's own sums use, as a number with its unit, period and source. */
    figures: [],
    /** Lines being watched: a measure, a level, and what crossing it would mean. Each says who set it. */
    lines: [],
    /** What the sums on the price map assume, each with who set it and why. */
    assume: {},
    /** "What if" cases tried against the price map. The baseline is never changed by one. */
    whatifs: [],
    /** Rivals to set the company's price beside. */
    peers: [],
    /** The three cases the value range is worked out from (careful, middle, hopeful), each with who set it and why. */
    cases: {},
    /** How much room for error the investor asks for, in their words. Only they set it. */
    room: null,
    /** What must be repaid and when, for the debt map. */
    debt: null,
    /** What management said it would do, for when, and what happened. What was first promised is never rewritten. */
    promises: [],
    /** What is happening outside the company's control, and the boxes and links it touches. */
    forces: [],
    /** Pages watched for new documents while the board is open, and what has turned up. */
    watch: { pages: [], news: [] }
  };
}

export function jargonIn(text) {
  if (!text || EXPLAINS.test(text)) return [];
  return JARGON.filter((w) => new RegExp(`(^|[^A-Za-z])${w.replace(/[/.]/g, '\\$&')}([^A-Za-z]|$)`, /^[A-Z/]+$/.test(w) ? '' : 'i').test(text));
}

/**
 * Checks the sources a map brings. `existing` is what the board already holds: a source id can
 * never be pointed at a different document, because every earlier citation would silently follow it.
 */
export function checkSources(sources, existing = []) {
  const errors = [];
  const warnings = [];
  const seen = new Set();
  for (const [i, s] of list(sources).entries()) {
    const at = `sources[${i}]${s && s.id ? ` "${s.id}"` : ''}`;
    if (!s || typeof s !== 'object') { errors.push(`${at}: must be an object with id and title.`); continue; }
    if (!isId(s.id)) errors.push(`${at}: "id" must be short lowercase letters, digits, - or _ (got ${JSON.stringify(s.id)}).`);
    else if (seen.has(s.id)) errors.push(`${at}: id "${s.id}" is used twice in this file.`);
    seen.add(s.id);
    if (!str(s.title)) errors.push(`${at}: "title" is missing. Say what the document is, for example "Annual report 2025-26".`);
    if (given(s.url) && !/^https?:\/\/\S+$/i.test(str(s.url))) errors.push(`${at}: "url" must start with http:// or https://.`);
    const guess = hostType(str(s.url));
    if (given(s.type) && !SOURCE_TYPES[s.type]) errors.push(`${at}: "type" must be one of: ${Object.keys(SOURCE_TYPES).join(', ')}.`);
    else if (!given(s.type) && !guess) errors.push(`${at}: "type" is missing. Say what kind of document it is: filing (lodged with a regulator), company (its own report, results or presentation), exchange, data (a data site such as Screener), official (a government or central bank notice), news or other.`);
    else if (given(s.type) && guess && guess !== s.type && !(guess === 'exchange' && s.type === 'filing') && !(['filing', 'official'].includes(guess) && ['filing', 'official'].includes(s.type))) warnings.push(`${at}: marked "${s.type}", but ${new URL(str(s.url)).hostname} is usually ${SOURCE_TYPES[guess].toLowerCase()}. If it is a copy of the original document, prefer the regulator's or the company's own copy.`);
    if (!str(s.date)) warnings.push(`${at}: no "date". Give the date of the document, so the board can say how old its facts are.`);
    else if (!/^\d{4}(-\d{2}(-\d{2})?)?$/.test(str(s.date))) warnings.push(`${at}: write "date" as YYYY-MM-DD (or just the year).`);
    const old = list(existing).find((x) => x.id === s.id);
    if (old && ((str(s.url) && old.url && str(s.url) !== old.url) || (str(s.title) && old.title && str(s.title) !== old.title))) errors.push(`${at}: this id already means "${old.title}" on the board. Give the new document its own id, so earlier figures keep pointing at the document they came from.`);
  }
  return { errors, warnings };
}

/**
 * Checks one map. `ctx` is what the board already holds: its sources, and the ids of the
 * investor's own views that sit on this map (links may point at them). A plain Set of source
 * ids is also accepted. Errors stop the map being drawn; warnings don't.
 */
export function checkMap(map, ctx = {}) {
  const have = ctx instanceof Set ? [...ctx].map((id) => ({ id })) : list(ctx.sources);
  const viewIds = new Set(ctx instanceof Set ? [] : list(ctx.views));
  const byTool = !(ctx instanceof Set) && !!ctx.tool; // drawn by the whiteboard's own sums, not written by the assistant
  const errors = [];
  const warnings = [];
  if (!map || typeof map !== 'object' || Array.isArray(map)) return { errors: ['The map must be a JSON object.'], warnings };
  if (!isId(map.id)) errors.push(`"id" must be short lowercase letters, digits, - or _ (got ${JSON.stringify(map.id)}). The six base maps are: ${BASE_MAPS.map((m) => m.id).join(', ')}.`);
  const base = BASE_MAPS.find((m) => m.id === map.id);
  if (!str(map.title) && !base) errors.push('"title" is missing.');
  if (!str(map.question)) errors.push('"question" is missing: the one plain question this map answers, for example "What does it sell, and to whom?".');
  else if (str(map.question).length > LIMITS.question) errors.push(`"question" is ${str(map.question).length} characters; keep it to ${LIMITS.question} or fewer.`);
  if (!str(map.summary)) errors.push('"summary" is missing: one or two plain sentences giving the answer.');
  else if (str(map.summary).length > LIMITS.summary) errors.push(`"summary" is ${str(map.summary).length} characters; keep it to ${LIMITS.summary} or fewer.`);

  const layout = given(map.layout) ? map.layout : 'columns';
  if (layout !== 'columns' && layout !== 'hub') errors.push(`"layout" must be "columns" or "hub" (got ${JSON.stringify(map.layout)}).`);

  const src = checkSources(map.sources, have);
  errors.push(...src.errors);
  warnings.push(...src.warnings);
  const typeOf = new Map(have.map((s) => [s.id, s.type || '']));
  for (const s of list(map.sources)) if (s && isId(s.id)) typeOf.set(s.id, given(s.type) ? s.type : hostType(str(s.url)));
  const sources = new Set(typeOf.keys());

  // Boxes that are the investor's own views belong to the board, not to this file. If the file
  // carries them (a map printed by `show`), they are set aside and the board's own copy is used.
  for (const n of list(map.nodes)) if (n && n.kind === 'yours' && !viewIds.has(n.id)) errors.push(`nodes "${n.id}": a "yours" box is the investor's own view, and only they can state one. Add it with: view add "<their words>" --label "<short name>".`);
  const nodes = list(map.nodes).filter((n) => !(n && (n.kind === 'yours' || viewIds.has(n.id))));
  const ids = new Set();
  if (nodes.length < 3) errors.push(`A map needs at least 3 boxes; this one has ${nodes.length}.`);
  if (nodes.length > 16) errors.push(`${nodes.length} boxes is too many to read. Keep a map to 12 or fewer (16 at most) and move the rest into the "detail" of the box they belong to, or into another map.`);
  else if (nodes.length > 12) warnings.push(`${nodes.length} boxes. 12 or fewer reads better.`);
  let centers = 0;
  const kinds = new Set();
  for (const [i, n] of nodes.entries()) {
    const at = `nodes[${i}]${n && n.id ? ` "${n.id}"` : ''}`;
    if (!n || typeof n !== 'object') { errors.push(`${at}: must be an object.`); continue; }
    if (!isId(n.id)) errors.push(`${at}: "id" must be short lowercase letters, digits, - or _.`);
    else if (ids.has(n.id)) errors.push(`${at}: id is used twice in this map.`);
    ids.add(n.id);
    const label = str(n.label);
    if (!label) errors.push(`${at}: "label" is missing.`);
    else if (label.length > LIMITS.label) errors.push(`${at}: label is ${label.length} characters; keep it to ${LIMITS.label} or fewer. Put the rest in "sub" or "detail".`);
    if (!NODE_KINDS[n.kind] || (TOOL_KINDS.includes(n.kind) && !byTool)) errors.push(`${at}: "kind" must be one of: ${Object.keys(NODE_KINDS).filter((k) => k !== 'yours' && !TOOL_KINDS.includes(k)).join(', ')} (got ${JSON.stringify(n.kind)}).`);
    else kinds.add(n.kind);
    if (str(n.sub).length > LIMITS.sub) errors.push(`${at}: "sub" is ${str(n.sub).length} characters; keep it to ${LIMITS.sub} or fewer.`);
    const detail = str(n.detail);
    if (detail.length < 20) errors.push(`${at}: "detail" is missing or too short. Write one to three plain sentences: what this is and why it matters.`);
    else if (detail.length > LIMITS.detail) errors.push(`${at}: "detail" is ${detail.length} characters; keep it to ${LIMITS.detail} or fewer.`);
    if (str(n.value).length > LIMITS.value) errors.push(`${at}: "value" is ${str(n.value).length} characters; keep it to ${LIMITS.value} or fewer, for example "62% of sales".`);
    if (given(n.basis) && (!BASIS[n.basis] || ([...TOOL_BASES, 'investor'].includes(n.basis) && !byTool))) errors.push(`${at}: "basis" must be reported, estimate, view or unverified.`);
    if (given(n.fact) && !isId(n.fact)) errors.push(`${at}: "fact" must be a short lowercase key, the same on every box that shows this figure.`);
    const cited = list(n.source);
    for (const s of cited) if (!sources.has(s)) errors.push(`${at}: source "${s}" isn't defined. Add it to this file's "sources", or cite one an earlier map defined.`);
    if (str(n.value) && !cited.length && !['estimate', 'view', 'unverified', 'investor', ...TOOL_BASES].includes(n.basis)) errors.push(`${at}: has a figure ("${str(n.value)}") with no "source". Cite where it comes from, or set "basis" to "estimate" if it is your own working.`);
    if (n.basis === 'reported' && !cited.length) errors.push(`${at}: "basis" is reported but there is no "source".`);
    // Money figures must rest on the company's own numbers, not on a news story about them.
    const moneyBox = MONEY_KINDS.includes(n.kind) || (map.id === 'money' && n.kind === 'company');
    if (moneyBox && str(n.value) && cited.length && (!given(n.basis) || n.basis === 'reported') && cited.every((s) => ['official', 'news', 'other'].includes(typeOf.get(s)))) errors.push(`${at}: the money figure "${str(n.value)}" rests only on ${cited.map((s) => SOURCE_TYPES[typeOf.get(s)].toLowerCase()).join(' and ')}. Cite the company's own filing or results (for an Indian company, its Screener page also counts). If that truly can't be found, set "basis" to "estimate" and say so in "detail".`);
    if (layout === 'columns' && !(Number.isInteger(n.col) && n.col >= 0 && n.col <= 7)) errors.push(`${at}: "col" must be a whole number from 0 (leftmost) to 7. It says which column the box sits in.`);
    if (layout === 'hub' && n.center) centers++;
    for (const [field, text] of [['label', label], ['sub', str(n.sub)], ['detail', detail]]) {
      for (const w of jargonIn(text)) warnings.push(`${at}: "${w}" in ${field}. Say it in everyday words, or explain it in the same sentence.`);
    }
  }
  if (layout === 'hub' && centers !== 1) errors.push(`A hub map needs exactly one box with "center": true (the company). This one has ${centers}.`);
  if (layout === 'columns') {
    const cols = [...new Set(nodes.filter((n) => n && Number.isInteger(n.col)).map((n) => n.col))].sort((a, b) => a - b);
    if (cols.length < 2) errors.push('A columns map needs boxes in at least 2 columns, so the flow reads left to right.');
    const names = list(map.columns);
    if (!names.length) warnings.push('"columns" is missing. Name each column (for example ["Inputs", "Suppliers", "The company", "Buyers"]) so the stages are labelled on the board.');
    else {
      if (cols.length && names.length <= cols[cols.length - 1]) errors.push(`"columns" names ${names.length} columns but a box uses col ${cols[cols.length - 1]}. Give one name per column, counting from 0.`);
      for (const [i, c] of names.entries()) if (str(c).length > LIMITS.column) errors.push(`columns[${i}] is ${str(c).length} characters; keep it to ${LIMITS.column} or fewer.`);
    }
  }

  const ends = new Set([...ids, ...viewIds]); // a link or a step may point at the investor's own view
  const edges = list(map.edges);
  if (!edges.length) errors.push('"edges" is empty. A map is boxes joined by links; add the links.');
  if (edges.length > 32) errors.push(`${edges.length} links is too many to follow. Keep it to about 20.`);
  const linked = new Set();
  const pairs = new Set();
  for (const [i, e] of edges.entries()) {
    const at = `edges[${i}]`;
    if (!e || typeof e !== 'object') { errors.push(`${at}: must be an object.`); continue; }
    if (!ends.has(e.from)) errors.push(`${at}: "from" is ${JSON.stringify(e.from)}, which is not a box in this map.`);
    if (!ends.has(e.to)) errors.push(`${at}: "to" is ${JSON.stringify(e.to)}, which is not a box in this map.`);
    if (e.from === e.to) errors.push(`${at}: joins "${e.from}" to itself.`);
    const key = `${e.from}>${e.to}`;
    if (pairs.has(key)) errors.push(`${at}: "${e.from}" to "${e.to}" is linked twice. Keep one link and put both points in its label or detail.`);
    pairs.add(key);
    linked.add(e.from); linked.add(e.to);
    if (given(e.kind) && !EDGE_KINDS[e.kind]) errors.push(`${at}: "kind" must be one of: ${Object.keys(EDGE_KINDS).join(', ')}.`);
    if (str(e.label).length > LIMITS.edgeLabel) errors.push(`${at}: label is ${str(e.label).length} characters; keep it to ${LIMITS.edgeLabel} or fewer. A verb phrase works best: "sells to", "pays", "depends on".`);
    if (given(e.weight) && !(typeof e.weight === 'number' && e.weight > 0 && e.weight <= 100)) errors.push(`${at}: "weight" must be a number from 1 to 100 (a share of the whole, used for line thickness).`);
    if (given(e.basis) && !['reported', 'unverified'].includes(e.basis)) errors.push(`${at}: "basis" on a link is "reported" (a source confirms it) or "unverified" (widely said, but you could not confirm it).`);
    if (e.basis === 'reported' && !list(e.source).length) errors.push(`${at}: "basis" is reported but there is no "source".`);
    for (const s of list(e.source)) if (!sources.has(s)) errors.push(`${at}: source "${s}" isn't defined.`);
    for (const w of jargonIn(str(e.label))) warnings.push(`${at}: "${w}" in label. Say it in everyday words.`);
  }
  for (const id of ids) if (!linked.has(id)) warnings.push(`Box "${id}" isn't linked to anything. Link it or remove it.`);

  const steps = list(map.walkthrough);
  if (steps.length < 4 || steps.length > 7) errors.push(`"walkthrough" needs 4 to 7 steps that take the reader through the map in order; this has ${steps.length}.`);
  for (const [i, st] of steps.entries()) {
    const at = `walkthrough[${i}]`;
    if (!st || typeof st !== 'object') { errors.push(`${at}: must be an object.`); continue; }
    const text = str(st.text);
    if (text.length < 20) errors.push(`${at}: "text" is missing or too short. One or two plain sentences saying what happens at this step.`);
    else if (text.length > LIMITS.step) errors.push(`${at}: "text" is ${text.length} characters; keep it to ${LIMITS.step} or fewer.`);
    if (str(st.title).length > LIMITS.stepTitle) errors.push(`${at}: "title" is ${str(st.title).length} characters; keep it to ${LIMITS.stepTitle} or fewer.`);
    const focus = list(st.focus);
    if (!focus.length) errors.push(`${at}: "focus" is missing. List the ids of the boxes this step is about.`);
    for (const f of focus) if (!ends.has(f)) errors.push(`${at}: focus "${f}" is not a box in this map.`);
    for (const w of jargonIn(text)) warnings.push(`${at}: "${w}". Say it in everyday words, or explain it in the same sentence.`);
  }

  if (base && !errors.length) {
    for (const need of base.needs) {
      const any = [].concat(need);
      if (any.some((k) => kinds.has(k))) continue;
      errors.push(any.length === 1 ? `The ${base.title} map needs at least one "${any[0]}" box (${NODE_KINDS[any[0]].name.toLowerCase()}).` : `The ${base.title} map needs at least one box of kind ${any.join(' or ')}.`);
    }
    if (base.id === 'competition' && layout !== 'hub') warnings.push('The Competition map reads best as "layout": "hub", with the company in the middle.');
    if (base.id === 'money' && !edges.some((e) => typeof e.weight === 'number')) warnings.push('Give the Money flow links a "weight" (share of sales, 1 to 100) so the thick lines show where most of the money goes.');
  }
  return { errors, warnings };
}

// ---- The investor's own views -------------------------------------------------------

/** The views the investor still holds that sit on one map. */
export const heldViews = (board, mapId) => list(board.views).filter((v) => !v.withdrawn && (mapId === undefined || v.map === mapId));

/** The box drawn for one of the investor's views. Its words come from the view itself, never from a map file. */
export function viewNode(v) {
  return { id: v.id, label: v.label, kind: 'yours', sub: '', detail: v.said, value: '', basis: 'investor', source: [], col: Number.isInteger(v.col) ? v.col : 0, group: 'Your view', center: false, fact: '', was: null, view: v.id };
}

// ---- What changed between two versions of a map ---------------------------------------

const NODE_FIELDS = ['label', 'kind', 'sub', 'detail', 'value', 'basis', 'col', 'group', 'center'];
const EDGE_FIELDS = ['label', 'kind', 'weight', 'detail', 'basis'];
const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

export function diffMaps(before, after) {
  const d = { nodes: { added: [], removed: [], changed: [] }, edges: { added: [], removed: [], changed: [] }, text: [], empty: true };
  for (const [what, fields] of [['nodes', NODE_FIELDS], ['edges', EDGE_FIELDS]]) {
    const b = new Map(list(before?.[what]).map((x) => [x.id, x]));
    const a = new Map(list(after?.[what]).map((x) => [x.id, x]));
    for (const [id, x] of a) {
      const o = b.get(id);
      if (!o) { d[what].added.push(id); continue; }
      const moved = fields.filter((f) => !same(o[f], x[f]));
      if (!same(list(o.source), list(x.source))) moved.push('source');
      if (moved.length) d[what].changed.push({ id, fields: moved, was: o.value, now: x.value });
    }
    for (const [id, o] of b) if (!a.has(id)) d[what].removed.push({ id, label: o.label || id });
  }
  for (const f of ['question', 'summary', 'layout', 'columns', 'walkthrough']) if (!same(before?.[f], after?.[f])) d.text.push(f);
  d.empty = !d.text.length && ['nodes', 'edges'].every((w) => !d[w].added.length && !d[w].removed.length && !d[w].changed.length);
  return d;
}

/** A stored map as the assistant would write it: no layout, notes or view boxes. Used to edit or restore one. */
export function toAgentMap(m) {
  return {
    id: m.id, title: m.title, question: m.question, summary: m.summary, layout: m.layout, columns: m.columns, tool: m.tool || '',
    nodes: m.nodes.filter((n) => n.kind !== 'yours').map(({ was, view, ...n }) => n),
    edges: m.edges.map(({ id, ...e }) => e),
    walkthrough: m.walkthrough
  };
}

/**
 * Puts a checked map on the board, replacing one with the same id. What the board itself owns is
 * carried over: the investor's own views, where each box sits, the answers pinned to the map, and
 * what a figure said before it changed. `opts.exactEdges` is set when the edges are already final
 * (an edit or a restore), so links to a view that were removed on purpose stay removed.
 */
export function putMap(board, map, opts = {}) {
  const base = BASE_MAPS.find((m) => m.id === map.id);
  const prev = board.maps.find((m) => m.id === map.id) || null;
  const now = new Date().toISOString();
  const views = heldViews(board, map.id);
  const viewIds = new Set(views.map((v) => v.id));
  const prevNode = new Map(list(prev?.nodes).map((n) => [n.id, n]));
  const tool = str(opts.tool ?? map.tool);
  const nodes = list(map.nodes).filter((n) => n.kind !== 'yours' && !viewIds.has(n.id)).map((n) => {
    const source = list(n.source);
    const value = str(n.value);
    const old = prevNode.get(n.id);
    const was = old && str(old.value) && str(old.value) !== value ? { value: old.value, source: old.source, basis: old.basis, at: prev.drawnAt } : old && old.was && str(old.value) === value ? old.was : null;
    return { id: n.id, label: str(n.label), kind: n.kind, sub: str(n.sub), detail: str(n.detail), value, basis: given(n.basis) ? n.basis : source.length ? 'reported' : '', source, col: n.col, group: str(n.group), center: !!n.center, fact: str(n.fact), was, ...(tool && n.see ? { see: n.see } : {}) };
  });
  for (const v of views) nodes.push(viewNode(v));
  const ids = new Set(nodes.map((n) => n.id));
  const edges = list(map.edges).filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => ({ id: `${e.from}>${e.to}`, from: e.from, to: e.to, label: str(e.label), kind: given(e.kind) ? e.kind : 'flow', weight: typeof e.weight === 'number' ? e.weight : null, detail: str(e.detail), source: list(e.source), basis: given(e.basis) ? e.basis : list(e.source).length ? 'reported' : '' }));
  if (!opts.exactEdges) for (const e of list(prev?.edges)) if ((viewIds.has(e.from) || viewIds.has(e.to)) && ids.has(e.from) && ids.has(e.to) && !edges.some((x) => x.id === e.id)) edges.push(e);
  // Where each box sat is kept, unless it would now be in the wrong place: a box that moved to
  // another column or group looks for a new spot, and when the columns themselves change (one
  // added, one removed, a different arrangement) the whole map is laid out afresh.
  const keep = opts.pos || prev?.pos || {};
  const pos = {};
  const colsOf = (ns) => JSON.stringify([...new Set(list(ns).map((n) => n.col ?? ''))].sort());
  const reshaped = !opts.pos && prev && ((map.layout === 'hub' ? 'hub' : 'columns') !== prev.layout || colsOf(nodes) !== colsOf(prev.nodes));
  for (const n of reshaped ? [] : nodes) {
    const old = prevNode.get(n.id);
    if (keep[n.id] && (opts.pos || !old || (old.col === n.col && (old.group || '') === (n.group || '')))) pos[n.id] = keep[n.id];
  }
  const clean = {
    id: map.id,
    title: str(map.title) || (base ? base.title : map.id),
    question: str(map.question),
    summary: str(map.summary),
    layout: map.layout === 'hub' ? 'hub' : 'columns',
    columns: list(map.columns).map(str),
    nodes,
    edges,
    walkthrough: list(map.walkthrough).map((s) => ({ title: str(s.title), text: str(s.text), focus: list(s.focus).filter((f) => ids.has(f)) })).filter((s) => s.focus.length),
    /** Set when the whiteboard drew this map itself. Only the whiteboard may redraw it. A box on it may carry "see": where on the board it points. */
    tool,
    notes: list(prev?.notes).map((n) => ({ ...n, about: n.about && ((n.about.node && ids.has(n.about.node)) || (n.about.edge && edges.some((e) => e.id === n.about.edge))) ? n.about : null })),
    pos,
    changed: null,
    drawnAt: now
  };
  const diff = prev ? diffMaps(prev, clean) : null;
  // What the last change touched, so the page can point at it.
  if (diff && !diff.empty) clean.changed = { at: now, nodes: Object.fromEntries([...diff.nodes.added.map((id) => [id, 'new']), ...diff.nodes.changed.map((c) => [c.id, 'changed'])]), edges: Object.fromEntries([...diff.edges.added.map((id) => [id, 'new']), ...diff.edges.changed.map((c) => [c.id, 'changed'])]), removed: [...diff.nodes.removed.map((r) => r.label)] };
  else if (prev && prev.changed) clean.changed = prev.changed;
  putSources(board, map.sources, now);
  const at = board.maps.findIndex((m) => m.id === clean.id);
  if (at >= 0) board.maps[at] = clean; else board.maps.push(clean);
  // Base maps keep their set order on the board, whatever order they arrive in. Extra maps follow.
  const order = (m) => { const i = BASE_MAPS.findIndex((b) => b.id === m.id); return i < 0 ? 100 : i; };
  board.maps = board.maps.map((m, i) => [m, i]).sort((a, b) => order(a[0]) - order(b[0]) || a[1] - b[1]).map(([m]) => m);
  board.updatedAt = now;
  return { map: clean, replaced: !!prev, before: prev, diff };
}

/** Adds documents to the board's list of sources, or refreshes ones already there. */
export function putSources(board, sources, now = new Date().toISOString()) {
  for (const s of list(sources)) {
    const at = board.sources.findIndex((x) => x.id === s.id);
    const src = { id: s.id, title: str(s.title), url: str(s.url), publisher: str(s.publisher), date: str(s.date), type: given(s.type) ? s.type : hostType(str(s.url)), addedAt: at >= 0 && board.sources[at].addedAt ? board.sources[at].addedAt : now.slice(0, 10) };
    if (at >= 0) board.sources[at] = src; else board.sources.push(src);
  }
}

/** Brings a board saved by an older version up to date, so every field the page and the checks expect is there. */
export function upgradeBoard(board) {
  if (!board) return board;
  for (const k of ['views', 'chat', 'reports', 'followUps', 'sources', 'maps', 'figures', 'lines', 'whatifs', 'peers', 'promises', 'forces']) if (!Array.isArray(board[k])) board[k] = [];
  for (const k of ['assume', 'cases']) if (!board[k] || typeof board[k] !== 'object') board[k] = {};
  for (const k of ['debt', 'room']) if (board[k] === undefined) board[k] = null;
  // An entry that is not one at all (a damaged file) is left out, so the rest of the board still opens.
  const whole = (xs) => list(xs).filter((x) => x && typeof x === 'object');
  for (const k of ['views', 'chat', 'reports', 'sources', 'maps', 'figures', 'lines', 'whatifs', 'peers', 'promises', 'forces']) board[k] = whole(board[k]);
  for (const f of board.figures) f.points = whole(f.points).filter((p) => typeof p.period === 'string' && typeof p.value === 'number');
  board.figures = board.figures.filter((f) => f.points.length);
  for (const p of board.promises) for (const k of ['moved', 'log', 'source']) p[k] = list(p[k]);
  for (const f of board.forces) { f.touches = whole(f.touches); for (const k of ['log', 'source']) f[k] = list(f[k]); }
  for (const m of board.maps) { m.nodes = whole(m.nodes); m.edges = whole(m.edges); m.columns = list(m.columns); m.walkthrough = whole(m.walkthrough); for (const n of m.nodes) n.source = list(n.source); }
  if (!board.watch || typeof board.watch !== 'object') board.watch = { pages: [], news: [] };
  for (const k of ['pages', 'news']) if (!Array.isArray(board.watch[k])) board.watch[k] = [];
  for (const l of board.lines) if (!Array.isArray(l.log)) l.log = [];
  // An older board never said what kind of document each source is. Only a sure answer is filled in
  // (a regulator, an exchange, Screener); a guess of "news" from the site alone could be wrong.
  for (const s of board.sources) { if (s.type === undefined) { const t = hostType(s.url || ''); s.type = t === 'news' ? '' : t; } }
  for (const m of board.maps) {
    if (!Array.isArray(m.notes)) m.notes = [];
    if (!m.pos || typeof m.pos !== 'object') m.pos = {};
    if (m.changed === undefined) m.changed = null;
    if (m.tool === undefined) m.tool = '';
    for (const n of m.nodes) { if (n.fact === undefined) n.fact = ''; if (n.was === undefined) n.was = null; }
    for (const e of m.edges) if (e.basis === undefined) e.basis = list(e.source).length ? 'reported' : '';
  }
  return board;
}

/** What still stands between this board and "done". Empty when it is complete. */
export function missingForDone(board) {
  const out = [];
  if (!board.company.name) out.push('The board has no company. Start with: new "<company name>".');
  for (const b of BASE_MAPS) if (!board.maps.some((m) => m.id === b.id)) out.push(`The ${b.title} map ("${b.id}") hasn't been drawn.`);
  if (!board.company.line) out.push('The company has no one-line description. Set it with: new ... --line "<what it does in plain words>".');
  if (!board.sources.length && !board.unchecked) out.push('No sources are recorded. Add "sources" to the maps and cite them on the boxes with figures. If you truly cannot look anything up, finish with: done --unchecked (the board will then say its figures were not checked).');
  return out;
}
