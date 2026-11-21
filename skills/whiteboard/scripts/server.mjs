#!/usr/bin/env node
// The whiteboard's small local server. It holds the board being drawn, serves the page, and
// pushes every change to open pages as it happens. It listens on this computer only.
//
// Two kinds of caller, kept apart:
//   - the command-line tool (the assistant) draws, edits, answers and reconciles. It proves itself
//     with a token kept in the whiteboard's own folder.
//   - the page (the investor) can ask a question, move a box, put an earlier version back, and
//     clear an answer. It can never write a map.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_MAPS, BASIS, EDGE_KINDS, LIMITS, NODE_KINDS, SOURCE_TYPES, TOOL_MAPS, VERSION, VIEW_STANDINGS, checkMap, checkSources, heldViews, isId, list, missingForDone, newBoard, putMap, putSources, str, toAgentMap, upgradeBoard } from './lib/model.mjs';
import { applyPatch, briefReport, checkAnswer, describeChange, factLedger, lineMoved, planReconcile, pushVersion, putNote, runChecks, staleText, undoTarget } from './lib/change.mjs';
import { TOOL_DRAW, plainAssume } from './lib/draw.mjs';
import { ASSUME, KNOWN, checkNumbers, lineWords, mergeNumbers, pc, periodName, priceNeeds, series, withUnit } from './lib/sums.mjs';
import { MAX_PAGES, checkPage, safeUrl } from './lib/watch.mjs';
import { PATHS, addAsked, addHistory, companyKey, ensureHome, listBoards, loadBoard, loadVersions, mergeViews, readViews, saveBoard, saveVersions, saveViews, writeJson } from './lib/store.mjs';

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const FILES = {
  '/': ['board.html', 'text/html; charset=utf-8'],
  '/board.css': ['board.css', 'text/css; charset=utf-8'],
  '/board.js': ['board.js', 'text/javascript; charset=utf-8'],
  '/layout.js': ['layout.js', 'text/javascript; charset=utf-8'],
  '/favicon.svg': ['favicon.svg', 'image/svg+xml']
};
const FIRST_PORT = Number(process.env.WHITEBOARD_PORT) || 4517;
const TOKEN = crypto.randomBytes(24).toString('hex'); // the command-line tool's
const PAGE = crypto.randomBytes(18).toString('hex'); // the page's: enough to ask, never enough to draw
const AGENT_NAMES = { claude: 'Claude Code', codex: 'Codex' };
const HOLD_MS = 25_000; // how long one "is there a question?" call is held open

// The board on the wall. It starts as clean white space every time the server starts.
let board = null;
let versions = []; // every earlier state of every map on this board
let checks = null;
let agent = null; // which assistant last spoke to the server
let seq = 0;
const clients = new Set();
let port = FIRST_PORT;

// An assistant that is waiting for questions holds a request open here.
const waiters = new Set();
let listener = null; // the id of the waiting session; a new one takes over from the old
let lastWaitAt = 0;
let wasListening = false;

const history = () => versions.slice(-60).map(({ map, ...v }) => v);
const working = () => !!board && board.chat.some((c) => c.state === 'working' && Date.now() - Date.parse(c.startedAt) < 15 * 60_000);
const listening = () => waiters.size > 0 || Date.now() - lastWaitAt < 12_000 || working();
// The page is told which pages are watched, not the long list of links already seen on each.
const publicWatch = () => ({ pages: board.watch.pages.map(({ seen, ...p }) => p), news: board.watch.news });
const shown = () => (board ? { ...board, watch: publicWatch() } : null);
/** The numbers table and the assumptions, already put into words, so the page never has to do arithmetic or format a figure. */
const sumsView = () => (board ? {
  numbers: board.figures.map((f) => ({ id: f.id, name: f.name, unit: f.unit, every: f.every, rows: [...f.points].sort((a, b) => b.period.localeCompare(a.period)).slice(0, 8).map((p) => ({ when: periodName(p.period, f.every), value: withUnit(p.value, f.unit), source: p.source, basis: p.basis, note: p.note, was: p.was ? withUnit(p.was.value, f.unit) : '' })) })),
  assume: Object.keys(ASSUME).filter((k) => board.assume[k]).map((k) => ({ key: k, name: ASSUME[k].name, value: k === 'method' ? (board.assume[k].value === 'lender' ? 'As a lender: from what its shareholders can be paid' : 'As a business: from the cash it produces') : `${board.assume[k].value}${ASSUME[k].unit === '%' ? '%' : ` ${ASSUME[k].unit}`}`, by: board.assume[k].by, why: board.assume[k].why, said: board.assume[k].said })),
  whatifs: board.whatifs.map((w) => ({ id: w.id, label: w.label, said: w.said, by: w.by, set: Object.entries(w.set).map(([k, v]) => `${ASSUME[k].name}: ${v}`).join('; ') }))
} : null);
const snapshot = () => ({ version: VERSION, seq, board: shown(), agent, agentName: AGENT_NAMES[agent] || null, checks, history: history(), listening: listening(), sumsView: sumsView() });

function send(event, data) {
  seq += 1;
  const frame = `id: ${seq}\nevent: ${event}\ndata: ${JSON.stringify({ seq, ...data })}\n\n`;
  for (const res of clients) res.write(frame);
}

function persist() {
  if (!board || !board.company.name || board.sample) return;
  saveBoard(board);
  saveVersions(board.id, versions);
}

function tellListening() {
  const now = listening();
  if (now !== wasListening) { wasListening = now; send('listening', { listening: now }); }
}

const noBoard = { ok: false, errors: ['There is no board yet. Start one with: new "<company name>".'] };
const fail = (errors, warnings) => ({ ok: false, errors: [].concat(errors), warnings });

/**
 * Puts a map on the board and keeps the state it replaces. Every change to a map comes through
 * here, so nothing can alter a map without leaving the earlier version behind.
 */
function commit(agentMap, { action, note, exactEdges, pos, ref, batch, verb, tool }) {
  const { map, replaced, before, diff } = putMap(board, agentMap, { exactEdges, pos, tool });
  const changed = !replaced || !diff.empty;
  const summary = !replaced ? `${map.title} map drawn.` : changed ? describeChange(diff, map, verb).line : '';
  if (changed) pushVersion(versions, { mapId: map.id, action, note, summary, by: agent, map, ref, batch });
  return { map, replaced, before, diff, changed, summary };
}

/** After any change: check the evidence again, save, and tell the pages. */
function publish(r, extra = {}) {
  checks = runChecks(board);
  persist();
  send('map', { map: r.map, replaced: r.replaced, sources: board.sources, order: board.maps.map((m) => m.id), summary: r.summary, note: str(extra.note), action: extra.action || '', checks, history: history(), views: board.views });
}

/** What the checks found that is wrong rather than merely worth knowing. Handed back to the assistant with every change. */
const checkLine = () => (checks ? checks.issues.filter((i) => ['conflict', 'sum', 'gap'].includes(i.level)).map((i) => i.text) : []);

// ---- The whiteboard's own sums ---------------------------------------------------------

/** Everything the page needs to show the numbers table and what rests on it. */
const sums = () => ({ figures: board.figures, lines: board.lines, assume: board.assume, whatifs: board.whatifs, peers: board.peers, debt: board.debt, sources: board.sources, checks, sumsView: sumsView() });

/** Draws (or draws again) one of the maps the whiteboard works out itself from the numbers table. */
function drawTool(kind, note) {
  const built = TOOL_DRAW[kind](board);
  if (built.errors.length) return { ok: false, errors: built.errors };
  const { errors, warnings } = checkMap(built.map, { sources: board.sources, views: heldViews(board, kind).map((v) => v.id), tool: true });
  if (errors.length) return { ok: false, errors: errors.map((e) => `The ${TOOL_MAPS[kind]} map could not be drawn from these numbers: ${e}`) };
  const r = commit(built.map, { action: 'sums', note, tool: kind });
  if (r.changed) publish(r, { note, action: 'sums' });
  return { ok: true, built, warnings: [...list(built.warnings), ...warnings.filter((w) => !/12 or fewer reads better/.test(w))], summary: r.summary, changed: r.changed, replaced: r.replaced };
}

/** The whiteboard's own maps follow the numbers. When the table or an assumption changes, each one on the board is worked out again. */
function refreshTools(note) {
  const out = [];
  for (const kind of Object.keys(TOOL_MAPS)) {
    if (!board.maps.some((m) => m.id === kind && m.tool)) continue;
    const r = drawTool(kind, note);
    if (!r.ok) out.push(`The ${TOOL_MAPS[kind]} map could not be worked out again, so it still shows the earlier figures: ${r.errors[0]}`);
    else if (r.changed) out.push(r.summary);
  }
  return out;
}

/** Runs the checks and records every line that moved from one state to another, so a crossing is never lost between looks. */
function recheck() {
  checks = runChecks(board);
  const now = new Date().toISOString();
  const moved = [];
  for (const l of checks.lines) {
    const line = board.lines.find((x) => x.id === l.id);
    if (line.state && line.state !== l.state) { moved.push({ ...l, was: line.state, now: l.state }); line.log.push({ at: now, what: 'moved', from: line.state, to: l.state, text: l.text }); }
    line.state = l.state;
  }
  return moved;
}

/** What the price map says, in a few lines for the assistant to pass on in plain words. */
function priceLines(built) {
  const r = built.result;
  const m = (v) => withUnit(v, r.unit);
  const what = r.method === 'lender' ? 'profit' : 'sales';
  const g = r.needs.growth;
  const out = [`Priced at ${r.price !== null ? `${withUnit(r.price, r.unit.split(/\s+/)[0])} a share, ` : ''}${m(r.marketValue)} for all the shares (${periodName(r.priceDate, 'point')})${r.method === 'business' ? `; the business itself ${m(r.target)} once cash is taken off and loans added` : ''}.`];
  out.push(g.value !== undefined ? `Under the assumptions set, that price needs ${what} to grow ${pc(g.value)} a year for ${r.assume.years} years.` : g.none === 'low' ? 'Under the assumptions set, that price is earned without any growth. Check the assumptions.' : 'Under the assumptions set, no growth up to 60% a year earns that price. Check the assumptions.');
  for (const k of ['margin', 'earns']) if (r.needs[k]) out.push(r.needs[k].value !== undefined ? `Or, holding growth at ${pc(r.assume.growth)}: ${k === 'margin' ? 'keep' : 'earn'} ${r.needs[k].value} of every 100${r.needs.years.value !== undefined ? `, or keep growing for ${r.needs.years.value} years` : ''}.` : `Holding growth at ${pc(r.assume.growth)}, no level of profit the sums can reach earns the price.`);
  if (r.today.growth.length) out.push(`It has grown ${r.today.growth.map((h) => `${pc(h.rate)} a year over ${h.years === 1 ? 'the last year' : `${h.years} years`}`).join(', ')}.${r.today.margin !== null ? ` It keeps ${r.today.margin} of every 100 today.` : ''}`);
  for (const s of r.sens.filter((x) => x.move !== 0).slice(0, 3)) out.push(`  If ${s.words} ${s.to} and not ${s.from} (${s.unit}): ${s.growth !== null ? `${pc(s.growth)} a year` : 'no answer in range'}.`);
  for (const t of list(built.tried)) out.push(`  What if "${t.label}": ${t.growth.value !== undefined ? `${pc(t.growth.value)} a year` : 'no answer in range'}.`);
  out.push('Say this as what the price requires under these assumptions. Never as what the shares are worth, a target, or a reason to buy or sell.');
  return out;
}

function redrawForViews(mapId, note) {
  const stored = board.maps.find((m) => m.id === mapId);
  if (!stored) { checks = runChecks(board); persist(); send('views', { views: board.views, checks }); return null; }
  const r = commit(toAgentMap(stored), { action: 'view', note, exactEdges: true });
  publish(r, { note, action: 'view' });
  return r;
}

function saveViewsNow() {
  if (!board.sample) saveViews(companyKey(board.company), board.views);
}

function putBack(target, action, note) {
  const r = commit(toAgentMap(target.map), { action, note, exactEdges: true, pos: target.map.pos, ref: target.ref, verb: 'put back' });
  if (!r.changed) return { ok: true, nothing: true, summary: `The ${r.map.title} map is already as it was then.` };
  // Answers pinned since then stay; the map content is what goes back.
  publish(r, { note, action });
  return { ok: true, summary: `${r.map.title} map put back to how it was ${describeWhen(target)}. The version it replaces is kept too.`, mapId: r.map.id };
}
const describeWhen = (v) => `after change ${v.n}${v.summary ? ` ("${v.summary.split('. ')[0].replace(/\.$/, '')}")` : ''}`;

const COMMANDS = {
  hello({ agent: who }) {
    if (who && who !== agent) { agent = who; send('agent', { agent, agentName: AGENT_NAMES[agent] || null }); }
    return { ok: true };
  },
  new({ name, ticker, exchange, line, sample }) {
    if (!String(name || '').trim()) return fail('Give the company name: new "<company name>" --line "<what it does in plain words>".');
    persist();
    board = newBoard({ name, ticker, exchange, line, agent, sample });
    versions = [];
    // What the investor has already said about this company comes with it.
    if (!sample) board.views = readViews(companyKey(board.company));
    checks = runChecks(board);
    persist();
    send('board', snapshot());
    return { ok: true, boardId: board.id, views: heldViews(board) };
  },
  say({ text }) {
    if (!board) return noBoard;
    board.status = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    send('status', { status: board.status });
    return { ok: true };
  },
  map({ map, note }) {
    if (!board) return noBoard;
    if (map && TOOL_MAPS[map.id]) return fail(`The ${TOOL_MAPS[map.id]} map is worked out by the whiteboard itself, from the numbers table. Don't write it: put the figures in with "numbers -", then run "${map.id}".`);
    if (map && typeof map === 'object') delete map.tool;
    const views = heldViews(board, map?.id).map((v) => v.id);
    const { errors, warnings } = checkMap(map, { sources: board.sources, views });
    if (errors.length) return fail(errors, warnings);
    if (list(map.nodes).some((n) => n && (n.kind === 'yours' || views.includes(n.id)))) warnings.push('The investor\'s own view on this map was left exactly as they stated it. Nothing in this file changes it.');
    const prev = board.maps.find((m) => m.id === map.id);
    const stale = prev ? staleText(prev, map) : { errors: [], warnings: [] };
    if (stale.errors.length) return fail(stale.errors, warnings);
    warnings.push(...stale.warnings);
    const r = commit(map, { action: prev ? 'redraw' : 'draw', note });
    if (r.changed) publish(r, { note, action: r.replaced ? 'redraw' : 'draw' });
    const left = BASE_MAPS.filter((b) => !board.maps.some((m) => m.id === b.id)).map((b) => b.id);
    return { ok: true, warnings, drawn: board.maps.map((m) => m.id), left, summary: r.summary, replaced: r.replaced, nothing: !r.changed, problems: checkLine() };
  },
  edit({ patch, note }) {
    if (!board) return noBoard;
    const stored = board.maps.find((m) => m.id === patch?.map);
    if (!stored) return fail(`"map" must name a map on the board (${board.maps.map((m) => m.id).join(', ') || 'none drawn yet'}). Got ${JSON.stringify(patch?.map)}.`);
    if (stored.tool) return fail(`The ${stored.title} map is worked out by the whiteboard itself, from the numbers table. To change it, change the numbers ("numbers -") or the assumptions ("price -"), and it works itself out again.`);
    const views = heldViews(board, stored.id).map((v) => v.id);
    const { map, errors: pe } = applyPatch(stored, patch, new Set(views));
    if (pe.length) return fail(pe);
    const { errors, warnings } = checkMap(map, { sources: board.sources, views });
    if (errors.length) return fail(errors, warnings);
    const stale = staleText(stored, map);
    if (stale.errors.length) return fail(stale.errors, warnings);
    warnings.push(...stale.warnings);
    const why = str(note) || str(patch.note);
    const r = commit(map, { action: 'edit', note: why, exactEdges: true });
    if (!r.changed) return { ok: true, nothing: true, warnings, summary: `Nothing in the ${stored.title} map changed.` };
    publish(r, { note: why, action: 'edit' });
    return { ok: true, warnings, summary: r.summary, problems: checkLine() };
  },
  undo({ map: mapId }) {
    if (!board) return noBoard;
    const t = undoTarget(versions, mapId);
    if (t.error) return fail(t.error);
    if (t.target.map.tool) return fail(`The ${t.target.title} map is worked out from the numbers table, so it cannot be put back by hand. Change the numbers or the assumptions and it works itself out again.`);
    return putBack(t.target, 'undo', `Undid change ${t.cur.n}`);
  },
  restore({ n }) {
    if (!board) return noBoard;
    const target = versions.find((v) => v.n === Number(n));
    if (!target) return fail(`There is no version ${n}. See them with: history.`);
    if (target.map.tool) return fail(`The ${target.title} map is worked out from the numbers table, so an earlier version cannot be put back by hand. Change the numbers or the assumptions and it works itself out again.`);
    return putBack(target, 'restore', `Put back version ${target.n}`);
  },
  history({ map: mapId }) {
    if (!board) return noBoard;
    return { ok: true, versions: history().filter((v) => !mapId || v.mapId === mapId) };
  },
  check() {
    if (!board) return noBoard;
    checks = runChecks(board);
    return { ok: true, checks };
  },
  facts() {
    if (!board) return noBoard;
    return { ok: true, company: board.company, rows: factLedger(board), sources: board.sources, views: heldViews(board), asOf: runChecks(board).asOf, figures: board.figures, lines: runChecks(board).lines };
  },
  reconcile({ doc }) {
    if (!board) return noBoard;
    const plan = planReconcile(board, doc);
    if (plan.errors.length) return fail(plan.errors, plan.warnings);
    const warnings = [...new Set(plan.warnings)];
    const done = [];
    for (const p of plan.plans) {
      const r = commit(p.map, { action: 'reconcile', note: plan.report.headline, exactEdges: true, batch: plan.report.id });
      if (r.changed) done.push(r);
    }
    const now = new Date().toISOString();
    for (const v of plan.report.views) {
      const view = board.views.find((x) => x.id === v.id);
      view.standing = v.standing; view.note = v.note; view.noteAt = now;
      view.log.push({ at: now, what: 'evidence', standing: v.standing, note: v.note, source: plan.report.source.id });
    }
    saveViewsNow();
    plan.report.maps = done.map((r) => r.map.id);
    board.reports.unshift(plan.report);
    board.reports = board.reports.slice(0, 12);
    for (const r of done) publish(r, { note: plan.report.headline, action: 'reconcile' });
    // New readings go into the numbers table, and the whiteboard's own maps follow them.
    let redrawn = [];
    if (plan.figures) {
      putSources(board, [doc.disclosure]);
      board.figures = plan.figures;
      redrawn = refreshTools(plan.report.headline);
    }
    recheck();
    persist();
    send('report', { report: plan.report, reports: board.reports, views: board.views, checks, sources: board.sources, ...sums() });
    return { ok: true, warnings, lines: [...briefReport(plan.report), ...redrawn], problems: checkLine() };
  },

  // ---- The numbers table, and what the whiteboard works out from it ----
  numbers({ input }) {
    if (!board) return noBoard;
    if (input === undefined || input === null) return { ok: true, figures: board.figures, known: KNOWN, sources: board.sources };
    const { errors, warnings } = checkNumbers(input, board);
    if (errors.length) return fail(errors, warnings);
    putSources(board, input.sources);
    const { figures, changes } = mergeNumbers(board.figures, input);
    board.figures = figures;
    board.updatedAt = new Date().toISOString();
    const redrawn = refreshTools('The numbers changed');
    const moved = recheck();
    persist();
    send('sums', sums());
    return { ok: true, warnings, added: changes.filter((c) => c.was === null).length, restated: changes.filter((c) => c.was !== null), redrawn, moved: moved.map(lineMoved), problems: checkLine() };
  },
  lines() {
    if (!board) return noBoard;
    return { ok: true, lines: runChecks(board).lines, all: board.lines };
  },
  lineSet({ id, measure, when, level, runs, box, means, theirs }) {
    if (!board) return noBoard;
    const old = id ? board.lines.find((l) => l.id === id && !l.off) : null;
    if (id && !old) return fail(`There is no line "${id}". See them with: line.`);
    const mine = str(theirs);
    // A line the investor set is theirs: it changes only in their words.
    if (old && old.by === 'investor' && !mine) return fail(`Line ${old.id} is the investor's own ("${old.said}"). Only they change it: pass --theirs "<their new words>". To watch something else as well, add another line.`);
    const next = { measure: old ? old.measure : str(measure), when: when || old?.when, level: level ?? old?.level, runs: runs ?? old?.runs ?? 1, means: means !== undefined ? str(means) : old?.means || '' };
    const errors = [];
    const s = series(board.figures, next.measure);
    if (!s) errors.push(`There is no series "${next.measure}" in the numbers table. Put its readings in first with: numbers -  (then: line add ${next.measure || '<series id>'} --below <level>).`);
    if (!['below', 'above'].includes(next.when)) errors.push('Say which side of the line matters: --below <level> or --above <level>.');
    if (typeof next.level !== 'number' || !Number.isFinite(next.level)) errors.push('The level must be a plain number, in the unit of the series.');
    if (!Number.isInteger(next.runs) || next.runs < 1 || next.runs > 8) errors.push('--for must be a whole number of readings in a row, from 1 to 8.');
    if (mine && (mine.length < 10 || mine.length > LIMITS.said)) errors.push(`--theirs takes the investor's own words, 10 to ${LIMITS.said} characters.`);
    if (!mine && !(old && old.by === 'investor') && (next.means.length < 10 || next.means.length > 200)) errors.push('--means is needed: one plain sentence (10 to 200 characters) on what crossing this line would mean for the idea. It is a test you are suggesting, not the investor\'s rule.');
    let at = old ? { map: old.map, node: old.node } : { map: null, node: null };
    if (box !== undefined && str(box)) {
      const m = board.maps.find((x) => !x.tool && x.nodes.some((n) => n.id === box && n.kind === 'signal'));
      if (!m) errors.push(`There is no "what to watch" box "${box}" on the board. Add it with an edit first, or leave --box out and the line is kept without one.`);
      else if (board.lines.some((l) => !l.off && l.node === box && l.map === m.id && l.id !== id)) errors.push(`The box "${box}" already has a line. Change that one with: line change <id>.`);
      else at = { map: m.id, node: box };
    }
    if (errors.length) return fail(errors);
    const now = new Date().toISOString();
    let line = old;
    if (!line) {
      let k = board.lines.length + 1;
      while (board.lines.some((l) => l.id === `l${k}`)) k++;
      line = { id: `l${k}`, by: mine ? 'investor' : 'assistant', said: '', off: false, state: null, at: now, log: [] };
      board.lines.push(line);
    }
    Object.assign(line, next, at);
    if (mine) { line.by = 'investor'; line.said = mine; }
    line.log.push({ at: now, what: old ? 'changed' : 'set', rule: lineWords(line, s), by: mine ? 'investor' : 'assistant' });
    line.state = null; // a line that was just set or changed has not "moved"
    recheck();
    persist();
    send('sums', sums());
    return { ok: true, line, now: checks.lines.find((l) => l.id === line.id) };
  },
  lineDrop({ id, because }) {
    if (!board) return noBoard;
    const line = board.lines.find((l) => l.id === id && !l.off);
    if (!line) return fail(`There is no line "${id}". See them with: line.`);
    if (line.by === 'investor' && str(because).length < 4) return fail(`Line ${id} is the investor's own. Only they drop it: pass --because "<what they said>".`);
    line.off = true;
    line.log.push({ at: new Date().toISOString(), what: 'dropped', because: str(because) });
    recheck();
    persist();
    send('sums', sums());
    return { ok: true, line };
  },
  cash() {
    if (!board) return noBoard;
    const r = drawTool('cash', 'Worked out from the numbers table');
    if (!r.ok) return r;
    persist();
    return { ok: true, warnings: r.warnings, summary: r.changed ? r.summary : 'The Profit to cash map already shows these numbers.', notes: r.built.notes, missing: r.built.missing, period: r.built.period };
  },
  price({ input }) {
    if (!board) return noBoard;
    const d = input && typeof input === 'object' ? input : {};
    const errors = [];
    const now = new Date().toISOString();
    const next = { ...board.assume };
    for (const [k, raw] of Object.entries(d.assume || {})) {
      if (!ASSUME[k]) { errors.push(`"${k}" is not an assumption. They are: ${Object.keys(ASSUME).join(', ')}.`); continue; }
      const e = raw && typeof raw === 'object' ? raw : { value: raw };
      const old = next[k];
      const mine = str(e.theirs);
      if (k === 'method' ? !ASSUME.method.values.includes(e.value) : typeof e.value !== 'number') { errors.push(k === 'method' ? 'assume.method must be "business" (most companies) or "lender" (banks, insurers and others whose raw material is money).' : `assume.${k}: "value" must be a plain number. Write percentages as 12, not 0.12.`); continue; }
      const same = old && old.value === e.value;
      if (old && old.by === 'investor' && !mine && !same) { errors.push(`The investor set "${k}" to ${old.value} themselves ("${old.said}"). Only they change it: give their new words as "theirs". To try another value without touching theirs, use: whatif`); continue; }
      if (k !== 'method' && !mine && !same && (str(e.why).length < 10 || str(e.why).length > 240)) { errors.push(`assume.${k}: say "why" in one plain sentence (10 to 240 characters): where the number comes from. Nothing is assumed without a reason.`); continue; }
      if (mine && (mine.length < 10 || mine.length > LIMITS.said)) { errors.push(`assume.${k}: "theirs" takes the investor's own words, 10 to ${LIMITS.said} characters.`); continue; }
      next[k] = { value: e.value, by: mine ? 'investor' : same ? old.by : 'assistant', why: str(e.why) || (same ? old.why : ''), said: mine || (same ? old.said : ''), at: same && !mine ? old.at : now };
    }
    const src = checkSources(d.sources, board.sources);
    errors.push(...src.errors);
    let peers = null;
    if (d.peers !== undefined) {
      const known = new Set([...board.sources.map((s) => s.id), ...list(d.sources).map((s) => s && s.id)]);
      peers = [];
      for (const [i, x] of list(d.peers).entries()) {
        if (!x || !str(x.name) || str(x.name).length > 38) errors.push(`peers[${i}]: "name" is needed, 38 characters or fewer.`);
        else if (typeof x.multiple !== 'number' || !(x.multiple > 0)) errors.push(`peers[${i}]: "multiple" must be a number above 0: its price as a multiple of its yearly profit.`);
        else if (x.growth !== undefined && typeof x.growth !== 'number') errors.push(`peers[${i}]: "growth" must be a number (per cent a year), or left out.`);
        else if (!list(x.source).length || list(x.source).some((id) => !known.has(id))) errors.push(`peers[${i}]: cite the "source" the figures come from. A rival's price is a figure like any other.`);
        else peers.push({ name: str(x.name), multiple: x.multiple, growth: typeof x.growth === 'number' ? x.growth : null, source: list(x.source) });
      }
      if (peers.length > 5) errors.push('Keep rivals to five or fewer.');
    }
    if (errors.length) return fail(errors);
    // The sums are tried first. Nothing is saved unless they work.
    const trial = priceNeeds(board.figures, plainAssume(next));
    if (trial.errors.length) return fail(trial.errors);
    putSources(board, d.sources);
    board.assume = next;
    if (peers) board.peers = peers;
    const r = drawTool('price', Object.keys(d.assume || {}).length ? 'Assumptions set' : 'Worked out from the numbers table');
    if (!r.ok) return r;
    recheck();
    persist();
    send('sums', sums());
    return { ok: true, warnings: r.warnings, lines: priceLines(r.built), assume: board.assume };
  },
  whatif({ said, label, set, theirs, drop }) {
    if (!board) return noBoard;
    if (drop) {
      const at = board.whatifs.findIndex((w) => w.id === drop);
      if (at < 0) return fail(`There is no what-if "${drop}". See them with: whatif.`);
      board.whatifs.splice(at, 1);
    } else if (set === undefined) return { ok: true, whatifs: board.whatifs, assume: board.assume };
    else {
      const errors = [];
      const words = str(theirs) || str(said);
      if (words.length < 5 || words.length > LIMITS.said) errors.push(`Say what is being tried, in a sentence (5 to ${LIMITS.said} characters). If the investor asked, use their words with --theirs.`);
      if (!str(label) || str(label).length > LIMITS.label) errors.push(`--label is needed: a short name for the box, ${LIMITS.label} characters or fewer ("If margins stop improving").`);
      const keys = Object.keys(set || {});
      if (!keys.length) errors.push(`Say what changes: one or more of ${Object.keys(ASSUME).filter((k) => k !== 'method').map((k) => `${k}=<number>`).join(' ')}.`);
      for (const k of keys) if (!ASSUME[k] || k === 'method' || typeof set[k] !== 'number' || !Number.isFinite(set[k])) errors.push(`"${k}=${set[k]}" is not an assumption with a number. They are: ${Object.keys(ASSUME).filter((x) => x !== 'method').join(', ')}.`);
      if (errors.length) return fail(errors);
      const base = plainAssume(board.assume);
      const alt = priceNeeds(board.figures, { ...base, ...set });
      if (alt.errors.length) return fail(alt.errors.map((e) => (Object.keys(board.assume).length ? e : `${e} Set the baseline first with: price -`)));
      let k = board.whatifs.length + 1;
      while (board.whatifs.some((w) => w.id === `w${k}`) || board.maps.some((m) => m.nodes.some((n) => n.id === `w${k}`))) k++;
      board.whatifs.push({ id: `w${k}`, label: str(label), said: words, set, by: str(theirs) ? 'investor' : 'assistant', at: new Date().toISOString() });
      board.whatifs = board.whatifs.slice(-8);
    }
    // A what-if sits beside the baseline on the price map. The baseline itself never moves.
    const r = drawTool('price', drop ? 'A what-if removed' : 'A what-if tried');
    if (!r.ok) return r;
    persist();
    send('sums', sums());
    return { ok: true, lines: priceLines(r.built), whatifs: board.whatifs };
  },
  debt({ input }) {
    if (!board) return noBoard;
    if (input !== undefined && input !== null) {
      const d = input && typeof input === 'object' ? input : {};
      const src = checkSources(d.sources, board.sources);
      const known = new Set([...board.sources.map((s) => s.id), ...list(d.sources).map((s) => s && s.id)]);
      const errors = [...src.errors, ...list(d.source).filter((id) => !known.has(id)).map((id) => `source "${id}" isn't on the board. Add it under "sources" here.`)];
      const debt = { unit: str(d.unit), asOf: str(d.asOf), source: list(d.source), lines: d.lines, note: str(d.note).slice(0, 200), due: list(d.due).map((x) => (x && typeof x === 'object' ? { by: str(x.by), amount: x.amount, what: str(x.what) } : x)) };
      const trial = TOOL_DRAW.debt({ ...board, debt });
      errors.push(...trial.errors);
      if (errors.length) return fail(errors);
      putSources(board, d.sources);
      board.debt = debt;
    } else if (!board.debt) return fail('No repayment dates have been given yet. Give them with: debt -  ({ "unit": "Rs crore", "asOf": "2026-03", "source": ["ar26"], "due": [{ "by": "2027-03", "amount": 250, "what": "Bank loans" }] }). If the company has no loans, there is no debt map to draw: say so on the Money flow map.');
    const r = drawTool('debt', 'Worked out from the repayment dates');
    if (!r.ok) return r;
    persist();
    send('sums', sums());
    const res = r.built.result;
    return { ok: true, warnings: r.warnings, summary: r.changed ? r.summary : 'The Debt map already shows these numbers.', pinch: res.pinch ? `The first repayment that cash on hand does not cover is due by ${periodName(res.pinch.by, 'point')}.` : 'Cash on hand covers every repayment given.' };
  },

  // ---- Watching for new documents ----
  watch() {
    if (!board) return noBoard;
    return { ok: true, watch: publicWatch(), asOf: (checks || runChecks(board)).asOf };
  },
  watchAdd({ url, what }) {
    if (!board) return noBoard;
    const ok = safeUrl(url);
    if (ok.error) return fail(ok.error);
    if (board.watch.pages.some((p) => p.url === ok.url)) return fail('That page is already being watched.');
    if (board.watch.pages.length >= MAX_PAGES) return fail(`A board watches ${MAX_PAGES} pages at most. Remove one first: watch remove <address>.`);
    board.watch.pages.push({ url: ok.url, what: str(what).slice(0, 80), addedAt: new Date().toISOString(), seen: [], checked: 0, lastAt: '', error: '' });
    persist();
    send('watch', { watch: publicWatch() });
    return runWatch().then(() => { const p = board && board.watch.pages.find((x) => x.url === ok.url); return p && p.error ? { ok: true, url: ok.url, trouble: p.error } : { ok: true, url: ok.url, links: p ? p.seen.length : 0 }; });
  },
  watchRemove({ url }) {
    if (!board) return noBoard;
    const at = board.watch.pages.findIndex((p) => p.url === url || p.url === safeUrl(url).url);
    if (at < 0) return fail('That page is not being watched. See the list with: watch.');
    board.watch.pages.splice(at, 1);
    persist();
    send('watch', { watch: publicWatch() });
    return { ok: true };
  },
  watchCheck() {
    if (!board) return noBoard;
    if (!board.watch.pages.length) return fail('No pages are being watched on this board. Add one with: watch add <address>.');
    return runWatch().then((r) => ({ ok: true, ...r, watch: board ? publicWatch() : null }));
  },
  watchDone({ id }) {
    if (!board) return noBoard;
    const before = board.watch.news.length;
    board.watch.news = id ? board.watch.news.filter((n) => n.id !== id) : [];
    persist();
    send('watch', { watch: publicWatch() });
    return { ok: true, cleared: before - board.watch.news.length };
  },

  // ---- The investor's own views. Only these commands create or change one. ----
  views() {
    if (!board) return noBoard;
    return { ok: true, views: board.views };
  },
  viewAdd({ said, label, map: mapId, col }) {
    if (!board) return noBoard;
    const errors = [];
    if (str(said).length < 10 || str(said).length > LIMITS.said) errors.push(`Give the view in the investor's own words (10 to ${LIMITS.said} characters): view add "<their words>" --label "<short name>".`);
    if (!str(label) || str(label).length > LIMITS.label) errors.push(`--label is needed: a short name for the box, ${LIMITS.label} characters or fewer.`);
    const target = str(mapId) || 'thesis';
    if (!isId(target)) errors.push('--map must be the id of a map, for example thesis.');
    if (errors.length) return fail(errors);
    let k = board.views.length + 1;
    while (board.views.some((v) => v.id === `v${k}`) || board.maps.some((m) => m.nodes.some((n) => n.id === `v${k}`))) k++;
    const now = new Date().toISOString();
    const view = { id: `v${k}`, said: str(said), label: str(label), map: target, col: Number.isInteger(col) ? col : 0, date: now.slice(0, 10), standing: 'untested', note: '', noteAt: '', withdrawn: false, log: [{ at: now, what: 'stated', said: str(said) }] };
    board.views.push(view);
    saveViewsNow();
    redrawForViews(target, `Your view added: ${view.label}`);
    return { ok: true, view, drawn: board.maps.some((m) => m.id === target) };
  },
  viewNote({ id, standing, note }) {
    if (!board) return noBoard;
    const view = heldViews(board).find((v) => v.id === id);
    if (!view) return fail(`There is no view "${id}" held on this board. See them with: view list.`);
    if (!VIEW_STANDINGS[standing]) return fail(`--standing must be one of: ${Object.keys(VIEW_STANDINGS).join(', ')}.`);
    if (str(note).length < 20 || str(note).length > 320) return fail('--note needs one or two plain sentences (20 to 320 characters) on what the evidence says about this view.');
    const now = new Date().toISOString();
    view.standing = standing; view.note = str(note); view.noteAt = now;
    view.log.push({ at: now, what: 'evidence', standing, note: str(note) });
    saveViewsNow();
    checks = runChecks(board);
    persist();
    send('views', { views: board.views, checks });
    return { ok: true, view };
  },
  viewChange({ id, said, label }) {
    if (!board) return noBoard;
    const view = heldViews(board).find((v) => v.id === id);
    if (!view) return fail(`There is no view "${id}" held on this board.`);
    if (str(said).length < 10 || str(said).length > LIMITS.said) return fail(`Give the investor's new words (10 to ${LIMITS.said} characters). Only they can restate their view.`);
    if (label !== undefined && (!str(label) || str(label).length > LIMITS.label)) return fail(`--label must be ${LIMITS.label} characters or fewer.`);
    const now = new Date().toISOString();
    view.log.push({ at: now, what: 'restated', before: view.said, said: str(said) });
    view.said = str(said);
    if (str(label)) view.label = str(label);
    view.date = now.slice(0, 10); view.standing = 'untested'; view.note = ''; view.noteAt = '';
    saveViewsNow();
    redrawForViews(view.map, `Your view restated: ${view.label}`);
    return { ok: true, view };
  },
  viewWithdraw({ id, because }) {
    if (!board) return noBoard;
    const view = heldViews(board).find((v) => v.id === id);
    if (!view) return fail(`There is no view "${id}" held on this board.`);
    if (str(because).length < 4) return fail('--because is needed: what the investor said when they dropped this view. Only they can withdraw it.');
    const now = new Date().toISOString();
    view.withdrawn = true;
    view.log.push({ at: now, what: 'withdrawn', because: str(because) });
    saveViewsNow();
    redrawForViews(view.map, `Your view withdrawn: ${view.label}`);
    return { ok: true, view };
  },

  // ---- Questions from the board ----
  chat() {
    if (!board) return noBoard;
    return { ok: true, chat: board.chat };
  },
  answer({ answer }) {
    if (!board) return noBoard;
    const a = answer && typeof answer === 'object' ? answer : {};
    const q = a.to ? board.chat.find((c) => c.id === a.to) : board.chat.find((c) => c.state === 'working') || board.chat.find((c) => c.state === 'waiting');
    if (a.to && !q) return fail(`There is no question "${a.to}". See them with: chat.`);
    const mapId = str(a.map) || q?.map || board.maps[0]?.id;
    const about = a.about !== undefined ? a.about : q && q.map === mapId ? { node: q.node || undefined, edge: q.edge || undefined } : null;
    const full = { ...a, map: mapId, about, q: q ? q.text : str(a.q), by: agent };
    const errors = checkAnswer(board, full);
    if (errors.length) return fail(errors);
    const note = a.pin === false ? null : putNote(board, full);
    const now = new Date().toISOString();
    if (q) {
      // What changed on the board while this question was being answered goes with the reply.
      const since = versions.filter((v) => v.at >= (q.startedAt || q.at) && v.summary).map((v) => v.summary);
      q.state = 'answered'; q.answeredAt = now;
      q.answer = { text: str(a.text), example: str(a.example), map: mapId, note: note ? note.id : null, changed: since.slice(-3) };
    }
    board.status = '';
    checks = runChecks(board);
    persist();
    send('answer', { chat: board.chat, map: mapId, notes: board.maps.find((m) => m.id === mapId).notes, note: note ? note.id : null, status: board.status });
    tellListening();
    return { ok: true, to: q ? q.id : null, note: note ? note.id : null, left: board.chat.filter((c) => c.state === 'waiting').length };
  },
  follow({ questions }) {
    if (!board) return noBoard;
    board.followUps = (Array.isArray(questions) ? questions : []).map((q) => String(q).trim().slice(0, 140)).filter(Boolean).slice(0, 4);
    persist();
    send('follow', { followUps: board.followUps });
    return { ok: true };
  },
  done({ unchecked, note }) {
    if (!board) return noBoard;
    if (unchecked) board.unchecked = true;
    const missing = missingForDone(board);
    if (missing.length) return fail(missing);
    const first = !board.done;
    board.done = true;
    board.status = '';
    board.updatedAt = new Date().toISOString();
    checks = runChecks(board);
    persist();
    if (first && !board.sample) addHistory({ date: board.updatedAt.slice(0, 10), company: board.company.name, ticker: board.company.ticker, boardId: board.id, maps: board.maps.map((m) => m.id), agent, note: String(note || '').slice(0, 300) });
    send('done', { done: true, unchecked: board.unchecked, checks });
    return { ok: true, boardId: board.id, problems: checkLine() };
  },
  load({ id }) {
    const saved = loadBoard(id);
    if (!saved) return fail(`No saved board "${id}". List them with: boards.`);
    persist();
    board = upgradeBoard(saved);
    versions = loadVersions(board.id);
    // A board saved before versions were kept starts its history from how it stands now.
    for (const m of board.maps) if (!versions.some((v) => v.mapId === m.id)) pushVersion(versions, { mapId: m.id, action: 'draw', summary: `${m.title} map drawn.`, by: board.agent, map: m });
    for (const c of board.chat) if (c.state === 'working') c.state = 'waiting';
    // A view the investor stated on another board of the same company belongs on this one too.
    if (!board.sample) {
      board.views = mergeViews(board.views, readViews(companyKey(board.company)));
      for (const m of [...board.maps]) if (heldViews(board, m.id).some((v) => !m.nodes.some((n) => n.id === v.id))) commit(toAgentMap(m), { action: 'view', note: 'Your view carried over from an earlier board', exactEdges: true });
    }
    // A line's last known state is taken as it stands today: opening a board is not news.
    for (const l of board.lines) l.state = null;
    recheck();
    send('board', snapshot());
    setTimeout(() => runWatch().catch(() => {}), 4000).unref();
    return { ok: true, boardId: board.id };
  },
  clear() {
    persist();
    board = null; versions = []; checks = null;
    send('board', snapshot());
    return { ok: true };
  },
  show() {
    return { ok: true, board: shown() };
  },
  boards() {
    return { ok: true, boards: listBoards() };
  }
};

// ---- What the page may do ------------------------------------------------------------

const PAGE_OPS = {
  ask({ text, map: mapId, node, edge }) {
    if (!board) return fail('There is no company on the board to ask about yet.');
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (t.length < 2) return fail('Type a question first.');
    if (t.length > LIMITS.ask) return fail(`That is ${t.length} characters. Keep a question to ${LIMITS.ask} or fewer.`);
    const m = board.maps.find((x) => x.id === mapId) || null;
    const n = m && node ? m.nodes.find((x) => x.id === node) : null;
    const e = m && edge ? m.edges.find((x) => x.id === edge) : null;
    const k = board.chat.reduce((max, c) => Math.max(max, Number(c.id.slice(1)) || 0), 0) + 1;
    const q = { id: `q${k}`, at: new Date().toISOString(), text: t, map: m ? m.id : null, node: n ? n.id : null, edge: e ? e.id : null, state: 'waiting' };
    board.chat.push(q);
    board.chat = board.chat.slice(-60);
    if (!board.sample) addAsked({ date: q.at.slice(0, 10), company: board.company.name, text: t, about: n ? n.label : e ? 'a link' : m ? m.title : '' });
    persist();
    send('chat', { chat: board.chat });
    for (const w of [...waiters]) w.wake();
    return { ok: true, id: q.id, listening: listening() };
  },
  /** Where the page put the boxes, kept so the layout is the same next time. The first page to draw a box decides; dragging always wins. */
  layout({ map: mapId, pos, moved }) {
    const m = board && board.maps.find((x) => x.id === mapId);
    if (!m || !pos || typeof pos !== 'object') return fail('Unknown map.');
    for (const [id, p] of Object.entries(pos)) {
      if (!m.nodes.some((n) => n.id === id) || !p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      if (moved || !m.pos[id]) m.pos[id] = { x: Math.round(p.x), y: Math.round(p.y) };
    }
    persist();
    return { ok: true };
  },
  dismiss({ map: mapId, note }) {
    const m = board && board.maps.find((x) => x.id === mapId);
    if (!m) return fail('Unknown map.');
    m.notes = m.notes.filter((n) => n.id !== note);
    persist();
    send('notes', { map: m.id, notes: m.notes });
    return { ok: true };
  },
  undo: (msg) => COMMANDS.undo(msg),
  restore: (msg) => COMMANDS.restore(msg)
};

const json = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(body));
};

// Only this computer may talk to the server, and only by its own address. That shuts out other
// machines on the network and web pages that point a made-up host name at 127.0.0.1.
const hostOk = (req) => [`127.0.0.1:${port}`, `localhost:${port}`].includes(String(req.headers.host || ''));
const ownOrigin = (req) => [`http://127.0.0.1:${port}`, `http://localhost:${port}`].includes(String(req.headers.origin || ''));

function readBody(req, res, limit, then) {
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > limit) req.destroy(); });
  req.on('end', () => {
    let msg;
    try { msg = JSON.parse(body); } catch { return json(res, 400, { ok: false, errors: ['The request was not valid JSON.'] }); }
    try { return then(msg); } catch (err) { return json(res, 500, { ok: false, errors: [`The whiteboard server hit a problem: ${err.message}`] }); }
  });
}

/** An assistant asking "is there a question for me?". Answered at once if there is; otherwise held open for a while. */
function next(msg, res) {
  lastWaitAt = Date.now();
  if (msg.listener && listener && msg.listener !== listener) for (const w of [...waiters]) w.end({ ok: true, replaced: true });
  if (msg.listener) listener = msg.listener;
  // A question someone took but never answered (their session ended) goes back in the queue.
  if (board) for (const c of board.chat) if (c.state === 'working' && c.listener !== msg.listener) c.state = 'waiting';
  const give = () => {
    const q = board && board.chat.find((c) => c.state === 'waiting');
    if (!q) {
      // No question waiting: a document that turned up on a watched page is the next thing to hear about.
      const news = board ? board.watch.news.filter((n) => !n.told) : [];
      if (!news.length) return false;
      for (const n of news) n.told = true;
      persist();
      json(res, 200, { ok: true, news, company: board.company, asOf: checks ? checks.asOf : '' });
      return true;
    }
    q.state = 'working'; q.startedAt = new Date().toISOString(); q.listener = msg.listener || null;
    const m = board.maps.find((x) => x.id === q.map) || null;
    board.status = `Answering: ${q.text.slice(0, 110)}`;
    persist();
    send('chat', { chat: board.chat, status: board.status });
    json(res, 200, { ok: true, question: q, company: board.company, map: m ? { id: m.id, title: m.title, question: m.question } : null, node: m && q.node ? m.nodes.find((n) => n.id === q.node) : null, edge: m && q.edge ? m.edges.find((e) => e.id === q.edge) : null, views: heldViews(board), waiting: board.chat.filter((c) => c.state === 'waiting').length });
    return true;
  };
  if (give()) return tellListening();
  const w = {
    wake: () => { if (give()) { clearTimeout(w.timer); waiters.delete(w); tellListening(); } },
    end: (body) => { clearTimeout(w.timer); waiters.delete(w); lastWaitAt = Date.now(); json(res, 200, body); }
  };
  w.timer = setTimeout(() => w.end({ ok: true, none: true }), HOLD_MS);
  res.on('close', () => { clearTimeout(w.timer); if (waiters.delete(w)) { lastWaitAt = Date.now(); setTimeout(tellListening, 12_500).unref(); } });
  waiters.add(w);
  return tellListening();
}

const server = http.createServer((req, res) => {
  if (!hostOk(req)) return json(res, 403, { ok: false, error: 'This whiteboard only answers on 127.0.0.1.' });
  const url = new URL(req.url, `http://127.0.0.1:${port}`);

  if (req.method === 'GET' && FILES[url.pathname]) {
    const [name, type] = FILES[url.pathname];
    return fs.readFile(path.join(ASSETS, name), (err, buf) => {
      if (err) return json(res, 404, { ok: false, error: 'Not found' });
      res.writeHead(200, {
        'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
        // The page loads nothing from anywhere else, and nothing it shows can run as code.
        'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
      });
      res.end(buf);
    });
  }
  if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true, version: VERSION, pid: process.pid, pages: clients.size, board: board ? board.id : null, listening: listening() });
  // Another site cannot read this answer, so it cannot learn the page's token.
  if (req.method === 'GET' && url.pathname === '/api/state') return json(res, 200, { ...snapshot(), page: PAGE, kinds: NODE_KINDS, edgeKinds: EDGE_KINDS, basis: BASIS, sourceTypes: SOURCE_TYPES, standings: VIEW_STANDINGS, limits: { ask: LIMITS.ask }, baseMaps: BASE_MAPS.map(({ id, title }) => ({ id, title })) });
  if (req.method === 'GET' && url.pathname === '/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    res.write(`retry: 1500\nevent: hello\ndata: ${JSON.stringify({ seq })}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return undefined;
  }
  const isJson = String(req.headers['content-type'] || '').startsWith('application/json');
  if (req.method === 'POST' && url.pathname === '/api/cmd') {
    // A browser can't send this: it has no token, and a page from another site would announce its Origin.
    if (req.headers.origin || req.headers['x-whiteboard-token'] !== TOKEN || !isJson) return json(res, 403, { ok: false, error: 'Only the whiteboard command-line tool can change the board.' });
    return readBody(req, res, 2_000_000, (msg) => {
      if (msg.agent && msg.cmd !== 'hello') COMMANDS.hello({ agent: msg.agent });
      if (msg.cmd === 'next') return next(msg, res);
      const run = COMMANDS[msg.cmd];
      if (!run) return json(res, 400, { ok: false, errors: [`Unknown command "${msg.cmd}".`] });
      // Most commands answer at once. The few that read a web page answer when they have.
      return Promise.resolve().then(() => run(msg)).then((body) => json(res, 200, body), (err) => json(res, 500, { ok: false, errors: [`The whiteboard server hit a problem: ${err.message}`] }));
    });
  }
  if (req.method === 'POST' && url.pathname === '/api/page') {
    // The board's own page only: it must come from this address and carry the token the page was given.
    if (!ownOrigin(req) || req.headers['x-whiteboard-page'] !== PAGE || !isJson) return json(res, 403, { ok: false, error: 'Only the whiteboard page can send this.' });
    return readBody(req, res, 200_000, (msg) => {
      const run = PAGE_OPS[msg.op];
      if (!run) return json(res, 400, { ok: false, errors: [`Unknown request "${msg.op}".`] });
      return json(res, 200, run(msg));
    });
  }
  return json(res, 404, { ok: false, error: 'Not found' });
});

function listen(tries = 20) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && tries > 0) { port += 1; return listen(tries - 1); }
    console.error(`whiteboard: could not start (${err.message})`);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => {
    ensureHome();
    writeJson(PATHS.server, { pid: process.pid, port, token: TOKEN, version: VERSION, startedAt: new Date().toISOString() });
    console.log(`whiteboard: http://127.0.0.1:${port}`);
  });
}

// ---- Watching for new documents ---------------------------------------------------------

let reading = null; // one look at the watched pages at a time
/** Reads every watched page of the board on the wall. New links are kept as news, shown on the page, and told to a listening assistant. */
function runWatch() {
  if (!board || !board.watch.pages.length) return Promise.resolve({ checked: 0, fresh: [], trouble: [] });
  if (reading) return reading;
  const b = board;
  reading = (async () => {
    const fresh = [];
    const trouble = [];
    for (const page of b.watch.pages) {
      const r = await checkPage(page);
      if (r.error) trouble.push({ url: page.url, error: r.error });
      for (const l of r.fresh) {
        if (b.watch.news.some((n) => n.url === l.href)) continue;
        const item = { id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, at: new Date().toISOString(), url: l.href, title: l.text, page: page.url, told: false };
        b.watch.news.push(item);
        fresh.push(item);
      }
    }
    b.watch.news = b.watch.news.slice(-30);
    if (b === board) {
      persist();
      send('watch', { watch: publicWatch(), fresh: fresh.length });
      if (fresh.length) for (const w of [...waiters]) w.wake();
    } else if (b.company.name && !b.sample) saveBoard(b); // another board went up while the pages were being read
    return { checked: b.watch.pages.length, fresh, trouble };
  })().finally(() => { reading = null; });
  return reading;
}
// Only while the server is running, and only for the board on the wall. Closing the board stops the watching.
setInterval(() => runWatch().catch(() => {}), Math.max(60_000, Number(process.env.WHITEBOARD_WATCH_MS) || 6 * 3600_000)).unref();

// Keeps idle connections from being closed by anything in between.
setInterval(() => { for (const res of clients) res.write(': keep-alive\n\n'); tellListening(); }, 20_000).unref();

const stop = () => {
  persist();
  for (const w of [...waiters]) w.end({ ok: true, stopped: true });
  try { const cur = JSON.parse(fs.readFileSync(PATHS.server, 'utf8')); if (cur.pid === process.pid) fs.unlinkSync(PATHS.server); } catch { /* already gone */ }
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

listen();
