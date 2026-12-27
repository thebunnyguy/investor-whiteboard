// What happens outside the company that it cannot decide: interest rates, currency, import taxes,
// regulation, subsidies. Each one says what is happening now and where that is known from, and is
// tied to the exact boxes and links it touches, with which way it pushes and how.
import { given, isId, list, str, table } from './model.mjs';
import { checker, copy, dayOf, nextId } from './record.mjs';
import { monthOf, monthsApart, periodName, latest, series, withUnit } from './sums.mjs';
import { joinAnd } from './words.mjs';

export const FORCE_KINDS = table({
  rates: { name: 'Interest rates', short: 'Interest rates' },
  currency: { name: 'Currency', short: 'Currency' },
  tariffs: { name: 'Tariffs (taxes on imports and exports)', short: 'Tariffs' },
  rules: { name: 'Regulation', short: 'Regulation' },
  subsidies: { name: 'Subsidies (money or tax relief from the government)', short: 'Subsidies' },
  other: { name: 'Something else', short: '' }
});
/** Which way a force pushes on what it touches, with the kind of link it is drawn as. */
export const EFFECTS = table({
  helps: { name: 'Helps', edge: 'supports' },
  hurts: { name: 'Hurts', edge: 'threatens' },
  either: { name: 'Can go either way', edge: 'depends' }
});
/**
 * Seven is as many as the map can hold with every one of them still tied to a place, and 18 pushes in
 * all (one force on one place) is as many as are kept. The map has room for fewer places than that when
 * there are many forces, and says so when some are not drawn. The limit is checked here, where the record is made, so every
 * way of adding a force is held to the same one and none can save what the map then cannot draw.
 */
export const FORCE_LIMITS = { label: 38, now: 300, how: 200, why: 200, touches: 6, most: 7, links: 18 };
/** Maps with nothing of their own to touch: they are lists, not pictures of the business. */
const NOT_TOUCHED = ['promises', 'forces'];
/** What is outside a company changes quickly. After this many months, what is said about it needs another look. */
export const FORCE_STALE = 6;

export const openForces = (board) => list(board.forces).filter((f) => !f.off);
const placeKey = (t) => `${t.map}/${t.node || t.edge}`;

/** What a force touches, found on the board as it stands. Null when that box or link is no longer there. */
export function findTouch(board, t) {
  const map = list(board.maps).find((m) => m.id === t.map);
  if (!map) return null;
  if (t.node) { const node = map.nodes.find((n) => n.id === t.node); return node ? { map, node, label: node.label } : null; }
  const edge = map.edges.find((e) => `${e.from}>${e.to}` === t.edge);
  if (!edge) return null;
  const name = (id) => map.nodes.find((n) => n.id === id)?.label || id;
  return { map, edge, label: `${name(edge.from)} to ${name(edge.to)}` };
}

/**
 * Works out what a set of changes to the outside forces would leave, without touching the board.
 *
 *   { sources: [new documents],
 *     add: [{ kind: "tariffs", label, now: "what is happening", since: "2025-08", source: ["order"],
 *             measure: "repo-rate",                       // optional: its level, from the numbers table
 *             touches: [{ map: "money", node: "sales", effect: "helps|hurts|either", how }] }],  // or edge: "from>to"
 *     update: [{ id, now, source, touches, ... }],        // only what is named changes; "touches" is the whole new list
 *     remove: [{ id, why }] }
 *
 * `opts.source` is the document a reconciliation is about: used wherever no other is named.
 */
export function planForces(input, board, opts = {}) {
  const today = opts.today || new Date();
  const at = today.toISOString();
  const d = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const figures = opts.figures || board.figures;
  const { errors, warnings, parts, text, day, cited, own } = checker(d, board, { today, source: opts.source });
  parts(['add', 'update', 'remove'], 'Nothing to record. Give at least one of: add (something outside the company), update (what has changed about it), remove (it no longer matters).');
  const next = list(board.forces).map(copy);

  /** Where it lands. Each place must be a real box or link, and must say which way it pushes and how. */
  const places = (touches, where) => {
    const xs = list(touches);
    if (!xs.length) errors.push(`${where}: "touches" is empty. Say which box or link it touches: [{ "map": "money", "node": "sales", "effect": "hurts", "how": "<one plain sentence>" }]. Something that touches nothing on the board does not belong on it.`);
    if (xs.length > FORCE_LIMITS.touches) errors.push(`${where}: ${xs.length} places is too many. Keep the ${FORCE_LIMITS.touches} that matter most.`);
    const seen = new Set();
    return xs.map((t, i) => {
      const w = `${where} touches[${i}]`;
      if (!t || typeof t !== 'object' || Array.isArray(t)) { errors.push(`${w}: must be an object, in curly brackets.`); return null; }
      const map = list(board.maps).find((m) => m.id === t.map);
      if (given(t.node) === given(t.edge)) errors.push(`${w}: name one box ("node") or one link ("edge": "from>to").`);
      if (!map) errors.push(`${w}: there is no "${t.map}" map on the board.`);
      else if (NOT_TOUCHED.includes(map.id)) errors.push(`${w}: the ${map.title} map is a list the whiteboard keeps. Point at the box on the map where the effect is felt.`);
      else {
        const hit = findTouch(board, { map: t.map, node: str(t.node), edge: str(t.edge) });
        const near = hit || !t.node ? [] : map.nodes.filter((n) => n.id.startsWith(`${str(t.node)}-`)).map((n) => n.id); // two repayments in one month each carry a longer name
        if (!hit) errors.push(`${w}: there is no ${t.node ? `box "${t.node}"` : `link "${t.edge}"`} on the ${map.title} map.${near.length ? ` It has: ${near.join(', ')}.` : ''}`);
        else if (hit.node?.kind === 'yours') errors.push(`${w}: "${t.node}" is the investor's own view. Point at the box the force touches. What it means for their view goes in: view note ${t.node}`);
        else if (hit.node && (hit.node.kind === 'rule' || hit.node.basis === 'investor')) errors.push(`${w}: "${t.node}" is the investor's own rule, in their words. An outside force lands on the business, not on what they asked for: point at the box it touches.`);
        else if (hit.edge && [hit.edge.from, hit.edge.to].some((id) => map.nodes.find((n) => n.id === id)?.kind === 'yours')) errors.push(`${w}: that link joins the investor's own view. Point at a box or link of the business itself. What it means for their view goes in: view note`);
      }
      if (!Object.hasOwn(EFFECTS, str(t.effect))) errors.push(`${w}: "effect" must be one of: ${Object.keys(EFFECTS).join(', ')}.`);
      const how = own(text(t.how, w, 'how', 10, FORCE_LIMITS.how), w, 'how');
      const clean = { map: str(t.map), ...(given(t.node) ? { node: str(t.node) } : { edge: str(t.edge) }), effect: t.effect, how };
      if (seen.has(placeKey(clean))) errors.push(`${w}: the same place is named twice. Put both points in one "how".`);
      seen.add(placeKey(clean));
      return clean;
    }).filter(Boolean);
  };
  /** What it rests on: a document, or an open admission that it could not be confirmed. */
  const basisOf = (x, where) => (x.basis === 'unverified' && !given(x.source) ? { basis: 'unverified', source: [] } : { basis: x.basis === 'unverified' ? 'unverified' : 'reported', source: cited(x, where, 'that says what is happening (or set "basis" to "unverified" if you could not confirm it)') });
  const measured = (x, where) => { if (given(x.measure) && !series(figures, x.measure)) errors.push(`${where}: "${x.measure}" is not in the numbers table. Put its readings in first with: numbers -`); return str(x.measure); };

  const added = [];
  const going = new Set(list(d.remove).map((x) => (typeof x === 'string' ? x : x?.id))); // taken off in this same go, so the right one can take its place
  const changed = []; // { id, text }: what is worth telling. A better source for the same words is not news.
  for (const [i, x] of list(d.add).entries()) {
    const where = `add[${i}]${x && str(x.label) ? ` "${str(x.label)}"` : ''}`;
    if (!x || typeof x !== 'object') { errors.push(`${where}: must be an object.`); continue; }
    const before = errors.length;
    if (!Object.hasOwn(FORCE_KINDS, str(x.kind))) errors.push(`${where}: "kind" must be one of: ${Object.keys(FORCE_KINDS).join(', ')}.`);
    const label = own(text(x.label, where, 'label', 3, FORCE_LIMITS.label), where, 'label');
    const now = own(text(x.now, where, 'now', 20, FORCE_LIMITS.now), where, 'now');
    const since = given(x.since) ? day(x.since, where, 'since', 'when it began') : '';
    const f = { id: nextId(next, 'f'), kind: x.kind, label, now, since, ...basisOf(x, where), measure: measured(x, where), touches: places(x.touches, where), off: false, at, updatedAt: at, lookedAt: at, log: [{ at, what: 'recorded', now }] };
    if (next.some((o) => !o.off && !going.has(o.id) && o.label.toLowerCase() === label.toLowerCase())) errors.push(`${where}: this is already recorded. Say what has changed about it under "update".`);
    if (errors.length > before) continue;
    next.push(f);
    added.push(f.id);
  }
  const find = (id, where) => { const f = next.find((o) => o.id === id && !o.off); if (!f) errors.push(`${where}: there is no outside force "${id}". See them with: forces`); return f; };
  for (const [i, x] of list(d.update).entries()) {
    const where = `update[${i}]`;
    const f = find(x?.id, where);
    if (!f) continue;
    const before = errors.length;
    const u = {};
    if (given(x.kind)) { if (Object.hasOwn(FORCE_KINDS, str(x.kind))) u.kind = x.kind; else errors.push(`${where}: "kind" must be one of: ${Object.keys(FORCE_KINDS).join(', ')}.`); }
    if (given(x.label)) u.label = own(text(x.label, where, 'label', 3, FORCE_LIMITS.label), where, 'label');
    if (given(x.since)) u.since = day(x.since, where, 'since', 'when it began');
    if (x.measure !== undefined) u.measure = given(x.measure) ? measured(x, where) : '';
    if (x.touches !== undefined) u.touches = places(x.touches, where);
    // What is happening now rests on the document that says so. An older one cannot stand behind new words.
    // A document given later confirms what was only said before, so it stops being marked "not confirmed".
    if (given(x.now)) { u.now = own(text(x.now, where, 'now', 20, FORCE_LIMITS.now), where, 'now'); Object.assign(u, basisOf(x, where)); } else if (given(x.source) || given(x.basis)) Object.assign(u, basisOf(x, where));
    if (!Object.keys(u).length) errors.push(`${where}: nothing to change. Give what is new: now, since, touches, label or source.`);
    if (errors.length > before) continue;
    const lands = (ts) => JSON.stringify(ts.map((t) => [placeKey(t), t.effect]).sort());
    if (u.now && u.now !== f.now) {
      f.log.push({ at, what: 'changed', was: { now: f.now, since: f.since, source: f.source, basis: f.basis }, now: u.now });
      changed.push({ id: f.id, text: u.now });
    } else {
      f.log.push({ at, what: 'edited', fields: Object.keys(u) });
      if (u.touches && lands(u.touches) !== lands(f.touches)) changed.push({ id: f.id, text: `It now touches: ${joinAnd(u.touches.map((t) => `${findTouch(board, t).label} (${EFFECTS[t.effect].name.toLowerCase()})`))}.` });
    }
    // What is said about it was looked at again only when its words or its document changed. Moving where it lands does not make old news new.
    Object.assign(f, u, { updatedAt: at }, u.now !== undefined || u.source !== undefined ? { lookedAt: at } : {});
  }
  const removed = [];
  for (const [i, x] of list(d.remove).entries()) {
    const f = find(typeof x === 'string' ? x : x?.id, `remove[${i}]`);
    if (!f) continue;
    const why = str(x?.why);
    if (why.length < 10 || why.length > FORCE_LIMITS.why) { errors.push(`remove[${i}]: say "why" it no longer matters, in a plain sentence (10 to ${FORCE_LIMITS.why} characters).`); continue; }
    own(why, `remove[${i}]`, 'why');
    f.off = true;
    f.log.push({ at, what: 'removed', why });
    removed.push(f.id);
  }
  if (removed.length && !next.some((f) => !f.off)) errors.push('That would leave no outside forces at all, and a map the whiteboard draws cannot be taken off the board. Something outside its control matters to every company: put that in with "add" in the same go, and this one can be removed.');
  if (next.filter((f) => !f.off).length > FORCE_LIMITS.most) errors.push(`That makes ${next.filter((f) => !f.off).length} outside forces. Keep the ones that matter most: ${FORCE_LIMITS.most} at most.`);
  const links = next.filter((f) => !f.off).reduce((n, f) => n + f.touches.length, 0);
  if (links > FORCE_LIMITS.links) errors.push(`That makes ${links} pushes in all (one force on one place), and ${FORCE_LIMITS.links} is as many as are kept. Keep the two or three places where each one matters most.`);
  if (errors.length) return { errors, warnings };
  const say = (id) => next.find((f) => f.id === id);
  return { errors, warnings, forces: next, added, removed, moves: [...added.map((id) => ({ id, label: say(id).label, what: 'new', text: say(id).now, unsure: say(id).basis === 'unverified' })), ...changed.map(({ id, text: now }) => ({ id, label: say(id).label, what: 'changed', text: now, unsure: say(id).basis === 'unverified' })), ...removed.map((id) => ({ id, label: say(id).label, what: 'gone', text: say(id).log.at(-1).why }))] };
}
/** One outside force that changed, in a sentence. */
export const forceMoved = (m) => `${m.what === 'new' ? `A new outside force${m.unsure ? ', not confirmed' : ''}` : m.what === 'gone' ? 'An outside force that no longer matters' : `An outside force has changed${m.unsure ? ', and what is said now is not confirmed' : ''}`}: "${m.label}". ${m.text}`;

/** Every force with what it touches, already in words, so the page only has to show it. */
export function forceRows(board, today = new Date()) {
  const dateOf = new Map(list(board.sources).map((s) => [s.id, s.date || '']));
  return openForces(board).map((f) => {
    const s = f.measure ? series(board.figures, f.measure) : null;
    const end = latest(s);
    // Only a date the board can read counts: a year, a month or a day. "May 2026" written out is treated as no date, so the force still ages.
    const asOf = f.source.map((id) => dateOf.get(id)).filter((d) => /^\d{4}(-\d{2}(-\d{2})?)?$/.test(d || '')).sort().at(-1) || '';
    // How old what it says is: by its document's date, or by when it was last recorded if the document carries none.
    // A year alone is taken as its end, never as its start.
    const seen = monthOf(new Date(str(f.lookedAt || f.updatedAt || f.at))); // on this computer's calendar, not the one in London
    const old = monthsApart(asOf ? (/^\d{4}$/.test(asOf) ? `${asOf}-12` : monthOf(asOf)) : seen, monthOf(today)) > FORCE_STALE;
    return {
      id: f.id, kind: f.kind, kindName: FORCE_KINDS[f.kind].name, chip: FORCE_KINDS[f.kind].short || f.label, label: f.label, now: f.now, since: f.since ? periodName(monthOf(f.since), 'point') : '', source: f.source, basis: f.basis,
      level: end ? { value: withUnit(end.value, s.unit), text: `${s.name}: ${withUnit(end.value, s.unit)} (${periodName(end.period, s.every)})`, source: end.source, basis: end.basis } : null,
      asOf, old, oldWhy: !old ? '' : asOf ? `rests on a document from ${asOf}` : f.basis === 'unverified' ? `was noted in ${periodName(seen, 'point')} and has not been confirmed since` : `was last looked at in ${periodName(seen, 'point')}, and its document carries no date`,
      before: f.log.filter((l) => l.what === 'changed').map((l) => ({ text: l.was.now, until: dayOf(new Date(l.at)), source: l.was.source })), // the day on this computer's calendar, not the one in London
      touches: f.touches.map((t) => { const hit = findTouch(board, t); return { map: t.map, node: t.node || '', edge: t.edge || '', effect: t.effect, how: t.how, gone: !hit, label: hit ? hit.label : t.node || str(t.edge).replace('>', ' to '), mapTitle: list(board.maps).find((m) => m.id === t.map)?.title || t.map }; })
    };
  });
}
/** A short, steady id for the box that stands for a place on another map. */
export function placeId(t) {
  // A link is named apart from a box, so the link "sales>profit" and a box called "sales-profit" never share an id.
  const key = `${t.map}-${t.node || str(t.edge).replace('>', '_to_')}`.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  if (isId(key)) return key;
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `${key.replace(/^[^a-z0-9]+/, '').slice(0, 32)}-${h.toString(36).slice(0, 6)}`;
}
