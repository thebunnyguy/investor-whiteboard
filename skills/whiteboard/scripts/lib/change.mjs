// Changing a board that already exists: editing part of a map, keeping every earlier version,
// checking the evidence, pinning an answer to the board, and reconciling new documents with what
// was drawn before. Everything here is plain arithmetic on the board, so the tests can run it
// without a server.
import { TOOL_DRAW } from './draw.mjs';
import { FORCE_STALE, forceMoved, forceRows, planForces } from './forces.mjs';
import { LIMITS, TOOL_FROM, TOOL_MAPS, VIEW_STANDINGS, checkMap, given, heldViews, isId, list, str, toAgentMap } from './model.mjs';
import { planPromises, promiseMoved, promiseMoves, promiseRows, tally } from './promises.mjs';
import { LINE_STATES, auditNumbers, checkNumbers, lineWords, mergeNumbers, monthsApart, latest as newestOf, periodName, pointAt, series, spanOf, testLine, withUnit } from './sums.mjs';
import { cap, count, joinAnd } from './words.mjs';

const clone = (v) => JSON.parse(JSON.stringify(v));

// ---- Editing part of a map ---------------------------------------------------------

/**
 * Applies a patch to a stored map and returns the whole map as the assistant would have written
 * it. Only what the patch names changes. The investor's own views can't be touched this way.
 *
 *   { nodes: { add: [box], update: [{ id, ...fields }], remove: [id] },
 *     edges: { add: [link], update: [{ from, to, ...fields }], remove: [{ from, to } | "from>to"] },
 *     steps: [{ step: 2, text, title, focus }], walkthrough: [whole new walk-through],
 *     question, summary, columns, sources: [new sources] }
 *
 * In an update, a field set to null is cleared.
 */
export function applyPatch(stored, patch, viewIds = new Set()) {
  const errors = [];
  const map = clone(toAgentMap(stored));
  const p = patch && typeof patch === 'object' ? patch : {};
  for (const f of ['title', 'question', 'summary', 'columns']) if (given(p[f])) map[f] = p[f];
  const nodes = p.nodes || {};
  for (const id of list(nodes.remove)) {
    if (viewIds.has(id)) { errors.push(`"${id}" is the investor's own view. An edit can't remove it. If they have dropped it, use: view withdraw ${id} --because "<their words>".`); continue; }
    const at = map.nodes.findIndex((n) => n.id === id);
    if (at < 0) { errors.push(`nodes.remove: there is no box "${id}" in this map.`); continue; }
    map.nodes.splice(at, 1);
    map.edges = map.edges.filter((e) => e.from !== id && e.to !== id);
    for (const s of map.walkthrough) s.focus = s.focus.filter((f) => f !== id);
  }
  for (const u of list(nodes.update)) {
    if (!u || !u.id) { errors.push('nodes.update: each entry needs the "id" of the box to change.'); continue; }
    if (viewIds.has(u.id)) { errors.push(`"${u.id}" is the investor's own view. Its words can't be edited. Link evidence to it, and record what the evidence says with: view note ${u.id} --standing <...> --note "<...>".`); continue; }
    const n = map.nodes.find((x) => x.id === u.id);
    if (!n) { errors.push(`nodes.update: there is no box "${u.id}" in this map. To add it, put it under nodes.add.`); continue; }
    for (const [k, v] of Object.entries(u)) if (k !== 'id') { if (v === null) delete n[k]; else n[k] = v; }
  }
  for (const n of list(nodes.add)) {
    if (!n || !n.id) { errors.push('nodes.add: each new box needs an "id".'); continue; }
    if (viewIds.has(n.id) || map.nodes.some((x) => x.id === n.id)) { errors.push(`nodes.add: there is already a box "${n.id}". To change it, put it under nodes.update.`); continue; }
    map.nodes.push(n);
  }
  const edges = p.edges || {};
  const pair = (e) => (typeof e === 'string' ? e.split('>') : [e?.from, e?.to]);
  for (const e of list(edges.remove)) {
    const [from, to] = pair(e);
    const at = map.edges.findIndex((x) => x.from === from && x.to === to);
    if (at < 0) errors.push(`edges.remove: there is no link from "${from}" to "${to}".`); else map.edges.splice(at, 1);
  }
  for (const u of list(edges.update)) {
    const x = map.edges.find((y) => y.from === u?.from && y.to === u?.to);
    if (!x) { errors.push(`edges.update: there is no link from "${u?.from}" to "${u?.to}". To add it, put it under edges.add.`); continue; }
    for (const [k, v] of Object.entries(u)) if (k !== 'from' && k !== 'to') { if (v === null) delete x[k]; else x[k] = v; }
  }
  for (const e of list(edges.add)) {
    if (map.edges.some((x) => x.from === e?.from && x.to === e?.to)) { errors.push(`edges.add: "${e.from}" to "${e.to}" is already linked. To change it, put it under edges.update.`); continue; }
    map.edges.push(e);
  }
  if (p.walkthrough !== undefined) map.walkthrough = p.walkthrough;
  for (const u of list(p.steps)) {
    const st = list(map.walkthrough)[Number(u?.step) - 1];
    if (!st) { errors.push(`steps: there is no step ${u?.step}. Steps are counted from 1.`); continue; }
    for (const k of ['title', 'text', 'focus']) if (u[k] !== undefined) st[k] = u[k];
  }
  map.walkthrough = list(map.walkthrough).filter((s) => s && list(s.focus).length);
  if (p.sources !== undefined) map.sources = p.sources;
  return { map, errors };
}

/** Joins several patches for one map into one. */
export function mergePatches(patches) {
  const out = { nodes: { add: [], update: [], remove: [] }, edges: { add: [], update: [], remove: [] }, steps: [], sources: [] };
  for (const p of patches) {
    for (const w of ['nodes', 'edges']) for (const k of ['add', 'update', 'remove']) out[w][k].push(...list(p?.[w]?.[k]));
    out.steps.push(...list(p?.steps));
    out.sources.push(...list(p?.sources));
    for (const f of ['title', 'question', 'summary', 'columns', 'walkthrough']) if (p?.[f] !== undefined) out[f] = p[f];
  }
  // Several changes to one box become one.
  // An entry that is not an object, or names no box, is kept as it is so the check that follows can refuse it by name.
  const byId = new Map();
  const odd = [];
  for (const u of out.nodes.update) { if (u && typeof u === 'object' && u.id) byId.set(u.id, { ...(byId.get(u.id) || {}), ...u }); else odd.push(u); }
  out.nodes.update = [...byId.values(), ...odd];
  const seen = new Set();
  out.sources = out.sources.filter((s) => s && !seen.has(s.id) && seen.add(s.id));
  return out;
}

// ---- Saying what changed, briefly ----------------------------------------------------

/**
 * One light sentence or two about a change, built from the change itself:
 * "Supply chain map updated: two new links and one box changed. One link is not confirmed.
 * The earlier version is kept."
 */
export function describeChange(diff, after, verb = 'updated') {
  const n = diff.nodes;
  const e = diff.edges;
  const parts = [];
  if (n.added.length) parts.push(count(n.added.length, 'new box', 'new boxes'));
  if (e.added.length) parts.push(count(e.added.length, 'new link'));
  if (n.changed.length) parts.push(`${count(n.changed.length, 'box', 'boxes')} changed`);
  if (e.changed.length) parts.push(`${count(e.changed.length, 'link')} changed`);
  if (n.removed.length) parts.push(`${count(n.removed.length, 'box', 'boxes')} removed`);
  const gone = e.removed.filter((x) => !n.removed.some((r) => x.id.startsWith(`${r.id}>`) || x.id.endsWith(`>${r.id}`)));
  if (gone.length) parts.push(`${count(gone.length, 'link')} removed`);
  if (!parts.length && diff.text.length) parts.push('the wording changed');
  const touchedN = new Set([...n.added, ...n.changed.map((c) => c.id)]);
  const touchedE = new Set([...e.added, ...e.changed.map((c) => c.id)]);
  const unsure = after.nodes.filter((x) => touchedN.has(x.id) && x.basis === 'unverified').length + after.edges.filter((x) => touchedE.has(x.id) && x.basis === 'unverified').length;
  const guessed = after.nodes.filter((x) => touchedN.has(x.id) && x.basis === 'estimate' && x.value).length;
  let line = `${after.title} map ${verb}${parts.length ? `: ${joinAnd(parts)}` : ''}.`;
  if (unsure) line += ` ${cap(count(unsure, 'of them'  , 'of them'))} ${unsure === 1 ? 'is' : 'are'} not confirmed.`;
  if (guessed) line += ` ${cap(count(guessed, 'figure'))} ${guessed === 1 ? 'is an estimate' : 'are estimates'}.`;
  line += ' The earlier version is kept.';
  return { line, unsure, guessed, counts: { boxesAdded: n.added.length, linksAdded: e.added.length, boxesChanged: n.changed.length, linksChanged: e.changed.length, boxesRemoved: n.removed.length, linksRemoved: gone.length } };
}

/**
 * Words left behind by a change: a figure moved, but the summary or a walk-through step still
 * gives the old one. A board that says 72 in a box and 75 in the sentence beside it contradicts
 * itself, so an exact leftover stops the change; a likely one is a warning.
 */
export function staleText(before, after) {
  const errors = new Set();
  const warnings = new Set();
  const old = new Map(list(before?.nodes).map((n) => [n.id, n]));
  const texts = [['the summary', str(after.summary), str(before?.summary), null], ...list(after.walkthrough).map((s, i) => [`walk-through step ${i + 1}`, str(s?.text), str(before?.walkthrough?.[i]?.text), list(s?.focus)])];
  const fix = 'Change that wording in the same change ("summary", or "steps": [{ "step": N, "text": "..." }]).';
  // A figure is "in" a text only as a whole figure: "7 of every 100" is not in "17 of every 100".
  const esc = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const says = (text, value) => !!value && new RegExp(`(^|[^\\d.,])${esc(value)}(?!\\d)`).test(text);
  for (const n of list(after.nodes)) {
    const o = old.get(n.id);
    const was = str(o?.value);
    const now = str(n.value);
    if (!o || !was || was === now) continue;
    if (list(after.nodes).some((x) => str(x.value) === was)) continue; // another box still shows that figure, so the words may be about it
    const oldNum = (was.match(/\d[\d,.]*\d|\d/) || [])[0];
    for (const [where, text, prev, focus] of texts) {
      // "Down from 75 of every 100 to 72 of every 100" names the old figure on purpose: that is not a leftover.
      if (says(text, now)) continue;
      if (says(text, was)) errors.add(`"${str(n.label)}" changes from ${was} to ${now || 'no figure'}, but ${where} still says "${was}". ${fix}`);
      else if (oldNum && !now.includes(oldNum) && text === prev && focus && focus.includes(n.id) && new RegExp(`(^|[^\\d.,])${oldNum.replace(/[.]/g, '\\.')}([^\\d]|$)`).test(text)) warnings.add(`"${str(n.label)}" changed from ${was} to ${now || 'no figure'}, and ${where} may still describe the old figure (it mentions ${oldNum}). ${fix}`);
    }
  }
  return { errors: [...errors], warnings: [...warnings] };
}

// ---- Checking the evidence -----------------------------------------------------------

const shape = (v) => String(v).toLowerCase().replace(/[\d.,]+/g, '#').replace(/\s+/g, ' ').trim();

/**
 * Looks over the whole board for what can be checked without a person: figures that disagree,
 * money that doesn't add up, thesis points with nothing for or against them, facts resting on old
 * documents, and what is still unconfirmed. Nothing here needs approving; it is shown, not queued.
 */
export function runChecks(board, today = new Date()) {
  const issues = [];
  const add = (level, map, text, node) => issues.push({ level, map: map || null, node: node || null, text });
  const counts = { reported: 0, estimate: 0, opinion: 0, unverified: 0, worked: 0 };
  const dateOf = new Map(list(board.sources).map((s) => [s.id, s.date || '']));
  const cutoff = new Date(today);
  cutoff.setMonth(cutoff.getMonth() - 15);
  const tooOld = cutoff.toISOString().slice(0, 10);
  const seen = new Map();
  for (const m of board.maps) {
    // The promises and the outside forces are lists with their own checks, further down. What their
    // boxes show is a copy of something already counted.
    if (['promises', 'forces'].includes(m.tool)) continue;
    for (const n of m.nodes) {
      if (n.kind === 'yours') continue;
      if (n.basis === 'unverified') counts.unverified++;
      if (!n.value) continue;
      if (n.basis === 'estimate') counts.estimate++; else if (n.basis === 'view') counts.opinion++; else if (n.basis === 'reported') counts.reported++; else if (n.basis === 'worked') counts.worked++;
      // A map the whiteboard worked out itself follows the numbers table, period by period. It is not set against the assistant's maps.
      if (!m.tool) {
        const key = n.fact ? `fact:${n.fact}` : `label:${n.label.toLowerCase()}`;
        if (!seen.has(key)) seen.set(key, []);
        seen.get(key).push({ m, n });
      }
      if (n.basis === 'reported') {
        const latest = n.source.map((s) => dateOf.get(s)).filter(Boolean).sort().at(-1);
        if (latest && latest < tooOld) add('old', m.id, `"${n.label}" (${n.value}) rests on a document from ${latest}, more than 15 months old.`, n.id);
      }
    }
    for (const e of m.edges) if (e.basis === 'unverified') counts.unverified++;
    const money = m.edges.filter((e) => e.kind === 'money' && typeof e.weight === 'number');
    const sum = (xs) => Math.round(xs.reduce((s, e) => s + e.weight, 0) * 10) / 10;
    for (const n of money.length ? m.nodes.filter((x) => x.kind === 'company') : []) {
      const into = money.filter((e) => e.to === n.id);
      const out = money.filter((e) => e.from === n.id);
      if (into.length > 1 && Math.abs(sum(into) - 100) > 3) add('sum', m.id, `Money coming into "${n.label}" adds up to ${sum(into)} of every 100, not 100.`, n.id);
      // A company that spends more than it sells is making a loss: costs above 100 are then right,
      // as long as no profit is being drawn out of the same 100.
      const kindOf = (id) => m.nodes.find((x) => x.id === id)?.kind;
      const losing = sum(out) > 103 && !out.some((e) => kindOf(e.to) === 'profit');
      if (out.length > 1 && Math.abs(sum(out) - 100) > 3 && !losing) add('sum', m.id, `Money leaving "${n.label}" adds up to ${sum(out)} of every 100, not 100.`, n.id);
    }
    if (m.id === 'thesis') for (const p of m.nodes.filter((x) => x.kind === 'pillar')) {
      if (!m.edges.some((e) => e.to === p.id && (e.kind === 'supports' || e.kind === 'threatens'))) add('gap', m.id, `"${p.label}" has nothing for it or against it yet.`, p.id);
    }
  }
  for (const where of seen.values()) {
    for (let i = 0; i < where.length; i++) for (let j = i + 1; j < where.length; j++) {
      const a = where[i];
      const b = where[j];
      if (a.n.value !== b.n.value && shape(a.n.value) === shape(b.n.value)) add('conflict', a.m.id, `"${a.n.label}" is ${a.n.value} on the ${a.m.title} map but ${b.n.value} on the ${b.m.title} map.`, a.n.id);
    }
  }
  for (const v of heldViews(board)) {
    if (!v.standing || v.standing === 'untested') add('view', v.map, `Your view "${v.label}" has not been tested against the evidence yet.`, v.id);
    else if (v.standing === 'contradicted') add('view', v.map, `Your view "${v.label}" stands as you said it. The evidence so far goes against it: ${v.note}`, v.id);
  }
  // Every line being watched is tested again, against the readings in the numbers table.
  const lines = [];
  for (const l of list(board.lines).filter((x) => !x.off)) {
    const s = series(board.figures, l.measure);
    const t = testLine(l, s, today);
    const node = l.node ? board.maps.find((m) => m.id === l.map)?.nodes.find((n) => n.id === l.node) || null : null;
    const name = node ? node.label : s ? s.name : l.measure;
    const mine = l.by === 'investor';
    lines.push({ id: l.id, map: node ? l.map : null, node: node ? l.node : null, by: l.by, name, state: t.state, text: t.text, due: t.due, rule: lineWords(l, s), means: str(l.means), said: str(l.said), latest: t.latest });
    const at = [node ? l.map : null, node ? l.node : null];
    if (t.state === 'crossed') add('line', at[0], mine ? `Your own line has been crossed: "${l.said}". ${t.text}` : `A line being watched has been crossed. ${t.text}${l.means ? ` What that would mean: ${l.means}` : ''}`, at[1]);
    else if (t.state === 'close') add('line', at[0], `${mine ? 'Your own line' : 'A line being watched'} is close. ${t.text}`, at[1]);
    else if (t.state === 'short') add('line', at[0], `"${name}" cannot be tested yet. ${t.text}`, at[1]);
    else if (t.due) add('old', at[0], `"${name}": ${t.text}`, at[1]);
    // The box and the numbers table must tell the same story.
    // It may show the newest reading, or the one the line goes by: for a run of years, that is the last financial year.
    const shown = node && node.value && s ? inUnit(node, s.unit) : null;
    const newest = newestOf(s);
    const same = (x) => !!x && Math.abs(shown - x.value) <= Math.max(0.5, Math.abs(x.value) * 0.01);
    if (shown !== null && t.latest && !same(t.latest) && !same(newest)) add('conflict', l.map, `"${node.label}" shows ${node.value}, but the newest reading in the numbers table is ${withUnit(newest.value, s.unit)} (${periodName(newest.period, spanOf(s, newest.period))}). Change the box to match.`, node.id);
  }
  // What management promised: how the record stands, and any date that passed without a word.
  const promises = promiseRows(board, today);
  const record = tally(promises);
  if (record.late + record.moved + record.missed + record.dropped) add('promise', 'promises', `${record.words}${record.settled && record.few ? ' That is too few to judge anyone by.' : ''}`, 'record');
  // A date that has passed with nothing recorded: one never moved, or one that was pushed back and has passed again.
  for (const p of promises.filter((x) => x.state === 'silent' || x.overdue > 0)) add('promise', 'promises', `"${p.label}": ${p.text} Look for it in the newest results or call.`, p.id);
  // What is outside its control: does each one still point at something, and is what it says still fresh?
  const forces = forceRows(board, today);
  for (const f of forces) {
    if (f.basis === 'unverified') counts.unverified++;
    for (const t of f.touches.filter((x) => x.gone)) add('force', 'forces', `"${f.label}" points at a ${t.node ? 'box' : 'link'} that is no longer on the ${t.mapTitle} map. It needs pointing at the right one.`, f.id);
    if (f.old) add('old', 'forces', `What is said about "${f.label}" ${f.oldWhy}. Things outside a company can change quickly, so anything older than ${FORCE_STALE} months needs another look.`, f.id);
  }
  // The range of what a share could be worth is only as good as the price it is set against.
  // A map the whiteboard draws is only as good as the last time it could be worked out. One saved by an earlier version, or left behind by
  // a change it could not follow, still shows what it showed then. That is said here, by name, until it can be drawn again.
  for (const m of board.maps.filter((x) => x.tool && TOOL_DRAW[x.tool])) {
    let trial;
    try { trial = TOOL_DRAW[m.tool](board, ...(['promises', 'forces'].includes(m.tool) ? [today] : [])); } catch (e) { trial = { errors: [String(e && e.message ? e.message : e)] }; }
    if (trial.errors.length) add('conflict', m.id, `The "${TOOL_MAPS[m.tool]}" map cannot be worked out from what is recorded now, so it still shows what it showed before: ${trial.errors[0]}`);
  }
  // A map of the investor's or the assistant's own that carries a name the whiteboard now uses for one of its own maps.
  for (const m of board.maps.filter((x) => !x.tool && Object.hasOwn(TOOL_MAPS, x.id))) add('conflict', m.id, `This board has a map of its own called "${m.id}" (${m.title}), drawn before the whiteboard kept a map by that name. Draw it again under another id, so the two cannot overwrite each other.`);
  // Readings already in the table that the rules for a new reading would refuse. The sums would be wrong on them.
  for (const t of auditNumbers(board.figures, today)) add('conflict', null, t);
  if (board.maps.some((m) => m.tool === 'value')) {
    const priced = newestOf(series(board.figures, 'price')) || newestOf(series(board.figures, 'market-value'));
    if (priced && priced.period.length === 10 && (today - new Date(priced.period)) / 86400000 > 30) add('old', 'value', `The share price on this board is from ${periodName(priced.period, 'point')}. A newer one would change how much room for error each case leaves.`, 'price');
  }
  // The price maps start their sums from the latest year in the table. When the price they are set against is much
  // newer, the answers lean: what a share comes to reads low, and the growth the price needs reads high.
  if (board.maps.some((m) => ['price', 'value'].includes(m.tool))) {
    const start = newestOf(series(board.figures, board.assume?.method?.value === 'lender' || board.assume?.method === 'lender' ? 'profit' : 'sales'));
    const quote = newestOf(series(board.figures, 'price')) || newestOf(series(board.figures, 'market-value'));
    const gap = start && quote ? monthsApart(start.period, quote.period) : 0;
    if (gap > 9) add('old', 'price', `The sums on the price maps start from the ${periodName(start.period, spanOf(series(board.figures, board.assume?.method?.value === 'lender' || board.assume?.method === 'lender' ? 'profit' : 'sales'), start.period) === 'twelve' ? 'twelve' : 'year')}, ${count(gap, 'month')} before the price they are set against. Put the latest twelve months into the numbers table, so the answers do not rest on an old year.`, 'assume');
  }
  // The Debt map and the numbers table must not tell two stories about how much it owes.
  if (board.debt && board.maps.some((m) => m.tool === 'debt')) {
    const s = series(board.figures, 'debt');
    // Both are set side by side as they stood on the same day. A newer figure, or only an older one, is a different matter, and is said as that.
    const newest = newestOf(s);
    const table = pointAt(s, str(board.debt.asOf));
    if (newest && newest.period.slice(0, 7) > str(board.debt.asOf)) add('old', 'debt', `The Debt map is as of ${periodName(str(board.debt.asOf), 'point')}. The numbers table has a newer figure for its loans: ${withUnit(newest.value, s.unit)} (${periodName(newest.period, 'point')}). Bring the Debt map up to that balance sheet.`, 'owed');
    else if (newest && !table) add('old', 'debt', `The Debt map is as of ${periodName(str(board.debt.asOf), 'point')}, but the newest figure for its loans in the numbers table is from ${periodName(newest.period, 'point')}. The price maps use that older figure. Put the newer one in with: numbers -`, 'owed');
    // What it owes with no single repayment date (lease debts, say) is given beside the loans, and counts here.
    const owed = list(board.debt.due).reduce((t, x) => t + (typeof x.amount === 'number' ? x.amount : 0), 0) + (typeof board.debt.other?.amount === 'number' ? board.debt.other.amount : 0);
    if (table && s.unit === board.debt.unit && Math.abs(owed - table.value) > Math.max(owed, table.value) * 0.03) add('conflict', 'debt', owed < table.value
      ? `The Debt map lists ${withUnit(owed, s.unit)} owed, but the numbers table counts ${withUnit(table.value, s.unit)} (${periodName(table.period, 'point')}). If the rest is lease debts or other borrowing with no single date to repay by, give it as "other" on the Debt map. If not, check which is right. The price maps use the table's figure.`
      : `The Debt map lists ${withUnit(owed, s.unit)} owed, more than the ${withUnit(table.value, s.unit)} in the numbers table (${periodName(table.period, 'point')}). The price maps use the table's figure. Check which is right.`, 'owed');
  }
  const newest = list(board.sources).map((s) => s.date || '').sort().at(-1) || '';
  if (newest && /^\d{4}-\d{2}-\d{2}$/.test(newest) && (today - new Date(newest)) / 86400000 > 120) add('old', null, `The newest document on this board is from ${newest}. Newer results may be out.`);
  // The same thing is never said twice.
  const said = new Set();
  const once = issues.filter((x) => { const k = `${x.map}|${x.text}`; if (said.has(k)) return false; said.add(k); return true; });
  return { at: today.toISOString(), asOf: newest, counts, issues: once, lines, promises, record, forces };
}

/** Every figure on the board with where it comes from and how old that is, oldest first. The list to re-check when new documents arrive. */
export function factLedger(board) {
  const src = new Map(list(board.sources).map((s) => [s.id, s]));
  const rows = [];
  for (const m of board.maps.filter((x) => !x.tool)) for (const n of m.nodes) {
    if (n.kind === 'yours' || (!n.value && !n.source.length)) continue;
    const dates = n.source.map((s) => src.get(s)?.date || '').filter(Boolean).sort();
    rows.push({ map: m.id, node: n.id, label: n.label, value: n.value, basis: n.basis || '', sources: n.source, asOf: dates.at(-1) || '' });
  }
  return rows.sort((a, b) => (a.asOf || '0').localeCompare(b.asOf || '0'));
}

// ---- Answers pinned to the board ---------------------------------------------------------

/** Checks an answer to a question: plain text, an optional example, up to four points, and what it is about. */
export function checkAnswer(board, a) {
  const errors = [];
  const m = board.maps.find((x) => x.id === a.map);
  if (!m) return [`There is no "${a.map}" map on the board.`];
  const text = str(a.text);
  if (text.length < 20) errors.push('"text" is missing or too short. Give the answer in two to four plain sentences.');
  else if (text.length > LIMITS.noteText) errors.push(`"text" is ${text.length} characters; keep it to ${LIMITS.noteText} or fewer. The board is for the short answer.`);
  if (str(a.example).length > LIMITS.noteExample) errors.push(`"example" is ${str(a.example).length} characters; keep it to ${LIMITS.noteExample} or fewer.`);
  const points = list(a.points);
  if (points.length > 4) errors.push('"points" takes four at most.');
  for (const [i, p] of points.entries()) if (!str(p) || str(p).length > LIMITS.notePoint) errors.push(`points[${i}]: one short line, ${LIMITS.notePoint} characters or fewer.`);
  if (a.about?.node && !m.nodes.some((n) => n.id === a.about.node)) errors.push(`about.node "${a.about.node}" is not a box in the ${m.title} map.`);
  if (a.about?.edge && !m.edges.some((e) => e.id === a.about.edge)) errors.push(`about.edge "${a.about.edge}" is not a link in the ${m.title} map (write it as "from>to").`);
  for (const s of list(a.sources)) if (!board.sources.some((x) => x.id === s)) errors.push(`source "${s}" isn't on the board. Add it with a map or an edit first.`);
  return errors;
}

export function putNote(board, a) {
  const m = board.maps.find((x) => x.id === a.map);
  const note = { id: `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 4)}`, q: str(a.q).slice(0, LIMITS.ask), text: str(a.text), example: str(a.example), points: list(a.points).map(str), about: a.about?.node ? { node: a.about.node } : a.about?.edge ? { edge: a.about.edge } : null, sources: list(a.sources), at: new Date().toISOString(), by: a.by || null };
  m.notes.push(note);
  while (m.notes.length > 8) m.notes.shift();
  return note;
}

// ---- Earlier versions ----------------------------------------------------------------------

/** Records a map as it stands after a change. `ref` is the version whose content this is, when it is one put back. */
export function pushVersion(versions, v) {
  const n = (versions.at(-1)?.n || 0) + 1;
  versions.push({ n, at: new Date().toISOString(), mapId: v.mapId, title: v.map?.title || v.mapId, action: v.action, note: str(v.note).slice(0, LIMITS.changeNote), summary: str(v.summary), by: v.by || null, ref: v.ref || n, batch: v.batch || null, map: clone(v.map) });
  // A long history is trimmed from the old end, but the only copy of a map is never dropped. Maps
  // redrawn only because another one changed go first: they can be worked out again.
  const later = (x, k) => versions.some((y, j) => j > k && y.mapId === x.mapId);
  while (versions.length > 150) {
    const echo = versions.findIndex((x, k) => x.action === 'follow' && later(x, k));
    const i = echo >= 0 ? echo : versions.findIndex(later);
    if (i < 0) break;
    versions.splice(i, 1);
  }
  return versions.at(-1);
}

/**
 * Which version an undo goes back to. Undoing twice goes back two changes, not back and forth. `skip` holds the numbers of changes that
 * turned out to have nothing to take back, such as the investor's own view being added: it stays, whatever is undone.
 */
export function undoTarget(versions, mapId, skip = new Set()) {
  // A map the whiteboard redrew only because another one changed is not the change to undo.
  const cur = versions.filter((v) => !skip.has(v.n) && (mapId ? v.mapId === mapId : v.action !== 'follow')).at(-1);
  if (!cur) return { error: mapId ? `The "${mapId}" map has not been drawn, so there is nothing to undo.` : 'Nothing has been drawn yet, so there is nothing to undo.' };
  const target = versions.filter((v) => v.mapId === cur.mapId && v.n < cur.ref).at(-1);
  if (!target) return { error: `The ${cur.title} map has no earlier version to go back to.` };
  return { cur, target };
}

// ---- Reconciling new documents with the board ---------------------------------------------------

/** The first number in a value, with its sign: "minus Rs 50 crore", "a loss of 50" and "(50)" are all below zero. */
const BELOW = /^\s*[-\u2212\u2013]|\bminus\b|\bloss(es)? of\b|\ba loss\b|\b(down|fell|shrank|a fall of)\b(?! (to|from)\b)|\(\s*[^\d()]*[\d,.]+\s*\)/i;
const numberIn = (v) => { const t = String(v || '').replace(/,/g, ''); const m = t.match(/-?\d+(\.\d+)?/); return !m ? null : BELOW.test(t.slice(0, m.index + m[0].length + 1)) ? -Math.abs(Number(m[0])) : Number(m[0]); };
const SCALE = { thousand: 1e3, lakh: 1e5, million: 1e6, mn: 1e6, crore: 1e7, cr: 1e7, billion: 1e9, bn: 1e9, trillion: 1e12, tn: 1e12 };
const scaleOf = (t) => { const m = String(t).toLowerCase().match(/\b(thousand|lakh|million|mn|crore|cr|billion|bn|trillion|tn)\b( (crore|cr)\b)?/); return m ? SCALE[m[1]] * (m[3] ? SCALE.crore : 1) : null; }; // "lakh crore" is a lakh of crores
/** The number a box shows, in the unit of a series: "$11.5 billion" beside readings in "$ million" is 11,500. A box called a loss shows one without saying minus. */
const inUnit = (node, unit) => {
  const n = numberIn(node.value);
  const [has, wants] = [scaleOf(node.value), scaleOf(unit)];
  return n === null ? null : (/\bloss\b/i.test(node.label) && !/\bprofit\b/i.test(node.label) ? -Math.abs(n) : n) * (has && wants ? has / wants : 1);
};
const unsigned = (v) => shape(String(v || '').replace(/^\s*[-\u2212]|\bminus\b|\b(a )?loss of\b/gi, ' ').trim());
/** A figure that moved by a tenth or more counts as material even when nobody flagged it. So does a profit that turned into a loss. */
const bigMove = (was, now) => { const a = numberIn(was); const b = numberIn(now); return a !== null && b !== null && unsigned(was) === unsigned(now) && a !== 0 && Math.abs(b - a) / Math.abs(a) >= 0.1; };

/**
 * Works out what a new document changes, without touching the board. The assistant says, box by
 * box, what the document changes and what it confirms; this checks it, builds the edited maps,
 * and writes the short report of what is materially different.
 *
 *   { disclosure: { id, title, publisher, date, url, type },
 *     headline: "one sentence: what is materially different",
 *     changes: [{ map, node, value, detail, sub, label, basis, source, why, material }],
 *     confirmed: ["map/node"],                      // looked at again against this document, unchanged
 *     edits: [{ map, ...patch }],                   // boxes or links to add, change or remove
 *     numbers: [{ id, points: [{ period, value }] }], // new readings for the numbers table, from this document
 *     promises: { results, moved, add, remove },    // what it says about earlier promises, and any new ones
 *     forces: { update, add, remove },              // what it says about things outside the company
 *     views: [{ id, standing, note }] }             // what it means for each of the investor's own views
 */
export function planReconcile(board, doc) {
  const errors = [];
  const warnings = [];
  const d = doc && typeof doc === 'object' ? doc : {};
  const src = d.disclosure;
  if (!src || typeof src !== 'object' || !isId(src.id)) errors.push('"disclosure" is missing: the new document, written like a source ({ "id", "title", "publisher", "date", "url", "type" }).');
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(str(src.date))) errors.push('disclosure: "date" is needed as YYYY-MM-DD, so the board can tell which of its facts are older.');
  const headline = str(d.headline);
  if (!headline) errors.push('"headline" is missing: one plain sentence saying what is materially different for someone who owns the company. If nothing is, say so.');
  else if (headline.length > LIMITS.headline) errors.push(`"headline" is ${headline.length} characters; keep it to ${LIMITS.headline} or fewer.`);
  if (errors.length) return { errors, warnings };

  const byMap = new Map();
  const patchFor = (id) => { if (!byMap.has(id)) byMap.set(id, []); return byMap.get(id); };
  const find = (mapId, nodeId, at) => {
    const m = board.maps.find((x) => x.id === mapId);
    if (!m) { errors.push(`${at}: there is no "${mapId}" map on the board.`); return null; }
    if (m.tool) { errors.push(`${at}: the ${m.title} map is worked out by the whiteboard from ${TOOL_FROM[m.tool].from}. ${TOOL_FROM[m.tool].bring} and it works itself out again.`); return null; }
    const n = m.nodes.find((x) => x.id === nodeId);
    if (!n) { errors.push(`${at}: there is no box "${nodeId}" in the ${m.title} map.`); return null; }
    if (n.kind === 'yours') { errors.push(`${at}: "${nodeId}" is the investor's own view. Say what the document means for it under "views", not "changes".`); return null; }
    return { m, n };
  };
  const material = [];
  const minor = [];
  const touched = new Set();
  for (const [i, c] of list(d.changes).entries()) {
    const at = `changes[${i}]`;
    const hit = find(c?.map, c?.node, at);
    if (!hit) continue;
    if (!str(c.why)) errors.push(`${at}: "why" is missing. One line on what this change means, in plain words.`);
    const update = { id: c.node };
    for (const f of ['label', 'sub', 'value', 'detail', 'basis', 'kind']) if (c[f] !== undefined) update[f] = c[f];
    const moved = c.value !== undefined && str(c.value) !== str(hit.n.value);
    if (c.source !== undefined) update.source = c.source;
    else if (moved || c.detail !== undefined) update.source = [src.id];
    // A figure taken from the new document is reported, unless the assistant says it is still its own working.
    if (moved && c.basis === undefined && update.source && list(update.source).length) update.basis = 'reported';
    patchFor(c.map).push({ nodes: { update: [update] } });
    touched.add(`${c.map}/${c.node}`);
    const row = { map: c.map, mapTitle: hit.m.title, node: c.node, label: str(c.label) || hit.n.label, was: hit.n.value, now: c.value !== undefined ? str(c.value) : hit.n.value, why: str(c.why) };
    if (!moved && c.detail === undefined && c.label === undefined && c.sub === undefined && c.basis === undefined && c.kind === undefined) warnings.push(`${at}: nothing about "${hit.n.label}" changes. If the document confirms it, list it under "confirmed" instead.`);
    (c.material === true || (c.material !== false && bigMove(row.was, row.now)) ? material : minor).push(row);
  }
  let confirmed = 0;
  for (const [i, ref] of list(d.confirmed).entries()) {
    const [mapId, nodeId] = String(ref).split('/');
    const hit = find(mapId, nodeId, `confirmed[${i}]`);
    if (!hit) continue;
    if (touched.has(`${mapId}/${nodeId}`)) { errors.push(`confirmed[${i}]: "${ref}" is also under "changes". It is one or the other.`); continue; }
    if (!hit.n.source.includes(src.id)) patchFor(mapId).push({ nodes: { update: [{ id: nodeId, source: [...hit.n.source, src.id] }] } });
    touched.add(`${mapId}/${nodeId}`);
    confirmed++;
  }
  for (const [i, e] of list(d.edits).entries()) {
    if (!e || !board.maps.some((m) => m.id === e.map)) { errors.push(`edits[${i}]: "map" must name a map on the board.`); continue; }
    const tool = board.maps.find((m) => m.id === e.map).tool;
    if (tool) { errors.push(`edits[${i}]: the ${e.map} map is worked out by the whiteboard from ${TOOL_FROM[tool].from} and cannot be edited by hand. ${TOOL_FROM[tool].bring} and it works itself out again.`); continue; }
    patchFor(e.map).push(e);
  }
  // New readings for the numbers table come from the same document unless they say otherwise.
  let figures = null;
  let readings = 0;
  let restated = 0; // a reading that was already there and now says something else
  if (d.numbers !== undefined) {
    const input = { figures: list(d.numbers).map((f) => (f && typeof f === 'object' ? { ...f, points: list(f.points).map((p) => (p && typeof p === 'object' && p.source === undefined && p.basis !== 'estimate' ? { ...p, source: [src.id] } : p)) } : f)) };
    const c = checkNumbers(input, { ...board, sources: [...board.sources.filter((s) => s.id !== src.id), src] });
    for (const e of c.errors) errors.push(`numbers: ${e}`);
    warnings.push(...c.warnings);
    if (!c.errors.length) { const merged = mergeNumbers(board.figures, input); figures = merged.figures; readings = merged.changes.filter((x) => x.was === null).length; restated = merged.changes.length - readings; }
  }

  // What the document says about promises made earlier, and about things outside the company. Both
  // rest on this document unless they name another, and see the new readings above.
  const withDoc = { ...board, sources: [...board.sources.filter((s) => s.id !== src.id), { ...src, type: src.type || '' }] };
  const records = {};
  const record = (part, plan, onto) => {
    if (d[part] === undefined) return;
    const r = plan(d[part], onto, { source: src.id, figures: figures || board.figures });
    for (const e of r.errors) errors.push(`${part}: ${e}`);
    for (const w of r.warnings) warnings.push(`${part}: ${w}`);
    records[part] = r;
  };
  record('promises', planPromises, withDoc);

  // The investor's own views are never edited here. But each one must be looked at: say what the
  // new document means for it, even when the answer is "nothing".
  const said = new Map(list(d.views).map((v) => [v?.id, v]));
  const views = [];
  for (const v of heldViews(board)) {
    const r = said.get(v.id);
    if (!r) { errors.push(`views: say what this document means for the investor's own view "${v.label}" (${v.id}). Add { "id": "${v.id}", "standing": "supported | mixed | contradicted | untested", "note": "<one or two plain sentences>" }. If it has no bearing, keep the standing it has and say so.`); continue; }
    if (!VIEW_STANDINGS[r.standing]) errors.push(`views "${v.id}": "standing" must be one of: ${Object.keys(VIEW_STANDINGS).join(', ')}.`);
    if (str(r.note).length < 20 || str(r.note).length > 320) errors.push(`views "${v.id}": "note" needs one or two plain sentences (20 to 320 characters) on what the evidence now says about it.`);
    views.push({ id: v.id, label: v.label, was: v.standing || 'untested', standing: r.standing, note: str(r.note) });
  }
  for (const id of said.keys()) if (!heldViews(board).some((v) => v.id === id)) errors.push(`views: there is no view "${id}" held on this board.`);
  if (errors.length) return { errors, warnings };

  const known = { sources: board.sources };
  const plans = [];
  for (const [mapId, patches] of byMap) {
    const stored = board.maps.find((m) => m.id === mapId);
    const viewIds = new Set(heldViews(board, mapId).map((v) => v.id));
    const patch = mergePatches(patches);
    patch.sources = [...patch.sources.filter((s) => s.id !== src.id), src];
    const { map, errors: pe } = applyPatch(stored, patch, viewIds);
    const check = pe.length ? { errors: [], warnings: [] } : checkMap(map, { ...known, views: [...viewIds] });
    const stale = pe.length || check.errors.length ? { errors: [], warnings: [] } : staleText(stored, map);
    for (const e of [...pe, ...check.errors, ...stale.errors]) errors.push(`${stored.title} map: ${e}`);
    for (const w of [...check.warnings, ...stale.warnings]) warnings.push(`${stored.title} map: ${w}`);
    plans.push({ mapId, map });
  }
  if (errors.length) return { errors, warnings };
  // Where an outside force lands is looked up on the maps as this document leaves them, so it can touch a box the same document adds.
  record('forces', planForces, { ...withDoc, maps: board.maps.map((m) => { const p = plans.find((x) => x.mapId === m.id); return p ? { ...p.map, nodes: [...p.map.nodes, ...m.nodes.filter((n) => n.kind === 'yours')] } : m; }) });
  if (errors.length) return { errors, warnings };

  // Reported figures that rest only on older documents and were not looked at this time.
  const dateOf = new Map(board.sources.map((s) => [s.id, s.date || '']));
  const notChecked = [];
  for (const m of board.maps.filter((x) => !x.tool)) for (const n of m.nodes) {
    if (n.kind === 'yours' || !n.value || n.basis !== 'reported' || touched.has(`${m.id}/${n.id}`)) continue;
    const latest = n.source.map((s) => dateOf.get(s)).filter(Boolean).sort().at(-1) || '';
    if (latest < str(src.date)) notChecked.push({ map: m.id, node: n.id, label: n.label, value: n.value, asOf: latest });
  }
  const report = {
    id: `r${Date.now().toString(36)}`, at: new Date().toISOString(),
    source: { id: src.id, title: str(src.title), publisher: str(src.publisher), date: str(src.date), url: str(src.url) },
    headline, material, minor, confirmed, notChecked, views, maps: plans.map((p) => p.mapId), readings, restated, lines: [], promises: [], forces: records.forces ? records.forces.moves : []
  };
  // Which lines being watched moved because of the new readings: the test, not the assistant, says so.
  if (figures) {
    const was = new Map(runChecks(board).lines.map((l) => [l.id, l.state]));
    report.lines = runChecks({ ...board, figures }).lines.filter((l) => was.get(l.id) !== l.state).map((l) => ({ id: l.id, name: l.name, by: l.by, was: was.get(l.id) || 'short', now: l.state, text: l.text, said: l.said, means: l.means, map: l.map, node: l.node }));
  }
  // A promise can be settled by a new number as well as by what the document says about it.
  const promises = records.promises ? records.promises.promises : null;
  report.promises = promiseMoves(board.promises, promises || board.promises, board.figures, figures || board.figures);
  report.newPromises = records.promises ? records.promises.added.map((id) => { const p = promises.find((x) => x.id === id); return { id, label: p.label, by: periodName(p.by, 'point'), text: p.what }; }) : [];
  return { errors, warnings, plans, report, figures, promises, forces: records.forces ? records.forces.forces : null, sources: [src, ...list(d.promises?.sources), ...list(d.forces?.sources)] };
}

/** One line that moved, in a sentence. An investor's own line is reported as met, never as an instruction to act. */
export const lineMoved = (l) => `${l.by === 'investor' ? `Your own line ("${l.said}")` : `The line on "${l.name}"`} went from ${LINE_STATES[l.was].toLowerCase()} to ${LINE_STATES[l.now].toLowerCase()}. ${l.text}${l.now === 'crossed' && l.by !== 'investor' && l.means ? ` What that would mean: ${l.means}` : ''}`;

/** The report as a few plain lines: what is materially different, what was only refreshed, what was not looked at. */
export function briefReport(r) {
  const lines = [`Reconciled with ${r.source.title}${r.source.date ? ` (${r.source.date})` : ''}.`, r.headline];
  for (const c of r.material) lines.push(`  - ${c.mapTitle}, ${c.label}: ${c.was && c.was !== c.now ? `${c.was} to ${c.now}` : c.now || 'changed'}. ${c.why}`);
  const rest = [];
  if (r.minor.length) rest.push(`${count(r.minor.length, 'smaller change')}`);
  if (r.confirmed) rest.push(`${count(r.confirmed, 'figure')} confirmed unchanged`);
  if (r.notChecked.length) rest.push(`${count(r.notChecked.length, 'figure')} not looked at this time (oldest from ${r.notChecked.map((x) => x.asOf).filter(Boolean).sort()[0] || 'an undated document'})`);
  if (rest.length) lines.push(`${cap(joinAnd(rest))}.`);
  if (r.readings || r.restated) lines.push(`${[r.readings ? `${cap(count(r.readings, 'reading'))} added to the numbers table` : '', r.restated ? `${r.readings ? '' : cap('')}${count(r.restated, 'reading')} restated${r.readings ? '' : ' in the numbers table'}` : ''].filter(Boolean).join(', and ')}.`.replace(/^./, (c) => c.toUpperCase()));
  for (const l of list(r.lines)) lines.push(lineMoved(l));
  for (const p of list(r.promises)) lines.push(promiseMoved(p));
  for (const p of list(r.newPromises)) lines.push(`A new promise is recorded: "${p.label}", by ${p.by}. ${p.text}`);
  for (const f of list(r.forces)) lines.push(forceMoved(f));
  for (const v of r.views) lines.push(`Your view "${v.label}" stands as you said it. ${VIEW_STANDINGS[v.standing]}${v.was !== v.standing ? ` (before: ${VIEW_STANDINGS[v.was].toLowerCase()})` : ''}: ${v.note}`);
  if (r.maps.length) lines.push(`Earlier versions of ${count(r.maps.length, 'map')} are kept.`);
  return lines;
}
