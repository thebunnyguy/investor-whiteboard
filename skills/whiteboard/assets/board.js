// The whiteboard page. It shows whatever the server holds and draws each new map as it
// arrives: boxes appear one at a time and every link is drawn from one box to the next.
// The page never writes a map. What it can send is small: a question for the assistant, where
// a box was dragged to, "put that earlier version back", and "clear this answer".
//
// Everything that comes from the assistant is put on the page as plain text, never as markup.
import { boundsOf, buildOrder, layoutColumns, layoutHub, routeColumns, routeHub } from '/layout.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const sv = (tag, cls) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); if (cls) e.setAttribute('class', cls); return e; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
// No staged drawing when the reader asked for less motion, or when the page isn't being looked at
// (a hidden page runs its timers slowly, and the map must still end up complete).
const still = () => calm.matches || document.hidden;

const board = $('board');
const world = $('world');
const TIP = { flow: 'ink', money: 'green', depends: 'blue', competes: 'red', supports: 'green', threatens: 'red' };

/** What the page knows. */
const S = {
  board: null, agentName: null, seq: 0, kinds: {}, edgeKinds: {}, basis: {}, baseMaps: [],
  mapId: null,
  follow: true, // switch to each new map as it is drawn, until the reader picks one by hand
  fresh: new Set(), // maps drawn while the reader was looking at another one
  moved: new Map(), // boxes the reader dragged, per map
  cam: { x: 0, y: 0, z: 1 },
  sel: null, hover: null, walk: null, build: null,
  page: '', checks: null, history: [], listening: false, sourceTypes: {}, standings: {}, promiseStates: {},
  sums: null, // the numbers table and the assumptions, put into words by the server
  seen: {} // per map, the time of the last change the reader has already looked at
};
/** What is on the board right now. */
const V = { map: null, pos: {}, bounds: null, boxes: new Map(), links: new Map(), notes: new Map(), marks: '' };

const currentMap = () => (S.board ? S.board.maps.find((m) => m.id === S.mapId) || null : null);
const who = () => S.agentName || 'your assistant';

// ---- Talking to the server ------------------------------------------------

async function fetchState() {
  const d = await (await fetch('/api/state', { cache: 'no-store' })).json();
  S.kinds = d.kinds; S.edgeKinds = d.edgeKinds; S.basis = d.basis; S.baseMaps = d.baseMaps;
  S.page = d.page; S.boot = d.boot; S.copy = d.build; S.sourceTypes = d.sourceTypes; S.standings = d.standings; S.promiseStates = d.promiseStates;
  return d;
}

/** Things that ride along with most messages from the server. */
function take(d) {
  if ('checks' in d) S.checks = d.checks;
  if (d.history) S.history = d.history;
  if ('listening' in d) S.listening = d.listening;
  if (d.views && S.board) S.board.views = d.views;
  if ('sumsView' in d) S.sums = d.sumsView;
  // The numbers table and everything that rests on it travel together.
  if (S.board) for (const k of ['figures', 'lines', 'assume', 'whatifs', 'peers', 'debt']) if (k in d) S.board[k] = d[k];
}

const LINE_WORDS = { clear: 'Line clear', close: 'Close to the line', crossed: 'Line crossed', short: 'Line: not enough data' };
/** The line being watched on a box of the map on screen, with where it stands, or null. */
const lineOf = (n) => (S.checks && S.checks.lines ? S.checks.lines.find((l) => l.map === S.mapId && l.node === n.id) || null : null);
const isTool = (mapId) => !!(S.board && S.board.maps.find((m) => m.id === mapId)?.tool);
const PUSH_WORDS = { helps: 'helps', hurts: 'hurts', either: 'either way' };
/** What outside the company touches one box or link (`at` is its id) of the map on screen. */
const outsideOn = (at) => (S.checks?.forces || []).flatMap((f) => f.touches.filter((t) => t.map === S.mapId && (t.node || t.edge) === at).map((t) => ({ f, t })));
/** The lines and outside forces shown on a map. They are marks on its boxes and links, not part of it. */
const marksOn = (mapId) => JSON.stringify([S.checks?.lines, S.checks?.forces].map((xs) => (xs || []).filter((x) => x.map === mapId || (x.touches || []).some((t) => t.map === mapId))));
/** Draws the map on screen again if the marks on it are no longer the ones it was drawn with. */
const remark = () => { if (V.map && marksOn(V.map.id) !== V.marks) redraw(); };

/** The few things the page may ask the server to do. */
async function post(op, body = {}) {
  try {
    const r = await fetch('/api/page', { method: 'POST', headers: { 'content-type': 'application/json', 'x-whiteboard-page': S.page }, body: JSON.stringify({ op, ...body }) });
    return await r.json();
  } catch { return { ok: false, errors: ['The whiteboard is not answering.'] }; }
}

// Which changes the reader has already looked at is remembered in this browser only.
const seenKey = () => `whiteboard-seen-${S.board ? S.board.id : ''}`;
function loadSeen() { try { S.seen = JSON.parse(localStorage.getItem(seenKey()) || '{}') || {}; } catch { S.seen = {}; } }
function markSeen(id) {
  const m = S.board && S.board.maps.find((x) => x.id === id);
  if (!m || !m.changed) return;
  S.seen[id] = m.changed.at;
  try { localStorage.setItem(seenKey(), JSON.stringify(S.seen)); } catch { /* private window: kept for this visit only */ }
}
/** What the last change to a map touched, if the reader hasn't looked at it yet. */
const freshChange = (m) => (m && S.board.done && m.changed && m.changed.at > (S.seen[m.id] || '') ? m.changed : null);

/**
 * A newer copy of the whiteboard has taken over, and its page may not be this one. So the page itself is loaded again, once, and comes back
 * to the same map with whatever was being typed.
 */
function comeBack() {
  try { sessionStorage.setItem('whiteboard-back', JSON.stringify({ board: S.board ? S.board.id : null, map: S.mapId, asking: $('ask-input').value })); } catch { /* private window: it comes back to the first map */ }
  location.reload();
}
function backWhereItWas() {
  let was = null;
  try { was = JSON.parse(sessionStorage.getItem('whiteboard-back') || 'null'); sessionStorage.removeItem('whiteboard-back'); } catch { return; }
  if (!was) return;
  if (was.asking) $('ask-input').value = was.asking;
  if (S.board && S.board.id === was.board && was.map !== S.mapId && S.board.maps.some((m) => m.id === was.map)) openMap(was.map, false);
}

function setBoard(d) {
  S.board = d.board; S.agentName = d.agentName; S.seq = d.seq;
  take(d); loadSeen(); hideChange();
  S.fresh.clear(); S.moved.clear(); S.follow = true; S.sel = null; S.hover = null;
  endWalk(true); closePanel(true);
  S.mapId = S.board && S.board.maps.length ? S.board.maps[0].id : null;
  chrome();
  draw(false);
}

// After a reload or a dropped connection the page takes the whole board again, so it can never
// show half of something it missed.
async function resync() {
  const d = await fetchState();
  if (!S.board || !d.board || S.board.id !== d.board.id) return setBoard(d);
  const keep = S.mapId;
  S.board = d.board; S.agentName = d.agentName; S.seq = d.seq;
  take(d);
  S.mapId = S.board.maps.some((m) => m.id === keep) ? keep : S.board.maps[0]?.id ?? null;
  chrome();
  return draw(false);
}

function onMap(d) {
  if (!S.board) return resync();
  S.seq = d.seq;
  take(d);
  const at = S.board.maps.findIndex((m) => m.id === d.map.id);
  if (at >= 0) S.board.maps[at] = d.map; else S.board.maps.push(d.map);
  S.board.maps.sort((a, b) => d.order.indexOf(a.id) - d.order.indexOf(b.id));
  S.board.sources = d.sources;
  S.moved.delete(d.map.id);
  // A map that only followed a change somewhere else is brought up to date quietly.
  const quiet = d.action === 'follow';
  if (quiet) markSeen(d.map.id);
  if (d.replaced && d.summary && S.board.done && !quiet) { offered = `${d.map.id}@${d.map.changed ? d.map.changed.at : ''}`; showChange(d.summary, d.map.id); }
  // A map that is on screen and only changed is updated where it stands: nothing moves, and
  // only what is new gets drawn. A brand-new map takes the screen while the reader is following
  // along. Anything else just gets a dot on its tab, so the reader is never pulled away.
  if (S.mapId === d.map.id && d.replaced) {
    chrome();
    if (document.hidden) { S.fresh.add(d.map.id); return draw(false, true); }
    return redraw();
  }
  if (!S.mapId || (S.follow && !d.replaced)) {
    S.mapId = d.map.id; S.sel = null;
    endWalk(true); closePanel(true);
    // If nobody is looking at the page right now, the drawing is kept for when they come back.
    if (document.hidden) S.fresh.add(d.map.id);
    chrome();
    return draw(!document.hidden);
  }
  if (!quiet) S.fresh.add(d.map.id);
  chrome();
  return remark();
}

/** Redraws the map on screen without moving the view, then draws in only what changed. */
function redraw(focusNote) {
  const cam = { ...S.cam };
  const walking = !!S.walk;
  if (walking) endWalk(true);
  draw(false, true);
  setCam(cam);
  const m = V.map;
  const ch = freshChange(m);
  if (ch && !still()) {
    let delay = 0;
    for (const id of Object.keys(ch.nodes)) {
      const b = V.boxes.get(id);
      if (!b) continue;
      b.classList.add(ch.nodes[id] === 'new' ? 'is-in' : 'is-flash');
    }
    for (const id of Object.keys(ch.edges).filter((k) => ch.edges[k] === 'new')) {
      const L = V.links.get(id);
      if (!L) continue;
      L.g.classList.add('is-pending'); L.g.classList.remove('is-drawn'); L.line.removeAttribute('marker-end'); L.tag?.classList.add('is-pending');
      setTimeout(() => { if (V.links.get(id) === L) drawLink(L); }, (delay += 220));
    }
    const first = Object.keys(ch.nodes)[0] || (Object.keys(ch.edges)[0] || '').split('>')[0];
    if (first && !focusNote) reveal(first);
  }
  if (S.sel) pick(S.sel, true);
  if (focusNote) showNote(focusNote);
}

function listen() {
  const es = new EventSource('/api/events');
  const on = (name, fn) => es.addEventListener(name, (ev) => fn(JSON.parse(ev.data)));
  on('hello', (d) => {
    if (S.copy && d.build && d.build !== S.copy) return comeBack();
    // Another run of the server knows nothing of what this page was told, and has its own key for questions. So everything is read again.
    return d.boot !== S.boot || d.seq !== S.seq ? resync() : undefined;
  });
  on('board', setBoard);
  on('agent', (d) => { S.seq = d.seq; S.agentName = d.agentName; status(); });
  on('status', (d) => { S.seq = d.seq; if (S.board) { S.board.status = d.status; status(); } });
  on('listening', (d) => { S.seq = d.seq; S.listening = d.listening; askChrome(); });
  on('chat', (d) => { S.seq = d.seq; if (!S.board) return; S.board.chat = d.chat; if (d.status !== undefined) S.board.status = d.status; status(); askChrome(); });
  on('answer', (d) => {
    S.seq = d.seq;
    if (!S.board) return undefined;
    S.board.chat = d.chat; S.board.status = d.status;
    const m = S.board.maps.find((x) => x.id === d.map);
    if (m) m.notes = d.notes;
    status(); askChrome();
    if (!d.note) return toast('Answered. Open "Asked" to read it.');
    // The answer is pinned on the map it is about. If that isn't the one on screen, go there.
    if (d.map !== S.mapId) { openMap(d.map, false); return showNote(d.note); }
    return redraw(d.note);
  });
  on('notes', (d) => { S.seq = d.seq; const m = S.board && S.board.maps.find((x) => x.id === d.map); if (m) { m.notes = d.notes; if (m.id === S.mapId) redraw(); } });
  on('views', (d) => { S.seq = d.seq; take(d); tools(); if (S.sel) pick(S.sel, true); });
  on('report', (d) => { S.seq = d.seq; if (!S.board) return; take(d); S.board.reports = d.reports; S.board.sources = d.sources; tools(); S.sel = null; remark(); lit(); openPanel(reportPanel(d.report)); });
  // New numbers, a line set or moved, an assumption changed, something outside the company recorded. The marks on the map on screen follow.
  on('sums', (d) => { S.seq = d.seq; if (!S.board) return; take(d); if (d.sources) S.board.sources = d.sources; tools(); remark(); });
  on('watch', (d) => { S.seq = d.seq; if (!S.board) return; S.board.watch = d.watch; tools(); if (d.fresh) toast(d.fresh === 1 ? 'A new document may be out. Open Checks to see it.' : `${d.fresh} new documents may be out. Open Checks to see them.`); });
  on('map', onMap);
  on('follow', (d) => { S.seq = d.seq; if (S.board) { S.board.followUps = d.followUps; followUps(); } });
  on('done', (d) => { S.seq = d.seq; take(d); if (S.board) { S.board.done = true; S.board.unchecked = d.unchecked; S.board.status = ''; for (const m of S.board.maps) markSeen(m.id); chrome(); } });
}

// ---- Everything around the board ------------------------------------------

function chrome() {
  const b = S.board;
  const m = currentMap();
  $('empty').hidden = !!b;
  $('title').hidden = !b;
  $('tabs').hidden = !b;
  $('tools').hidden = !m;
  $('walk-start').hidden = !m || !!S.walk;
  document.title = b ? `${b.company.name} on the whiteboard` : 'Whiteboard';
  if (b) {
    $('co-name').textContent = b.company.name;
    const listed = [b.company.ticker, b.company.exchange].filter(Boolean).join(' on ');
    const line = b.company.line && !/[.!?]$/.test(b.company.line) ? `${b.company.line}.` : b.company.line;
    $('co-line').textContent = [line, listed ? `Listed as ${listed}.` : ''].filter(Boolean).join(' ');
    $('about').hidden = !m;
    if (m) { $('map-question').textContent = m.question; $('map-summary').textContent = m.summary; }
  }
  tabs();
  status();
  followUps();
  tools();
  askChrome();
  // A map that changed while the reader was away says so once, with the way back.
  const ch = freshChange(m);
  const key = ch ? `${m.id}@${ch.at}` : '';
  if (ch && key !== offered) {
    offered = key;
    const last = [...S.history].reverse().find((v) => v.mapId === m.id);
    if (last && last.summary) showChange(last.summary, m.id);
  }
}
let offered = '';

/** Small counts on the buttons that have something to show. */
function tools() {
  // What is wrong, what has been crossed, and what has turned up: the things worth opening Checks for.
  const wrong = (S.checks ? S.checks.issues.filter((i) => ['conflict', 'sum', 'gap', 'force'].includes(i.level)).length + (S.checks.lines || []).filter((l) => l.state === 'crossed').length + (S.checks.promises || []).filter((p) => p.state === 'silent' || p.overdue > 0).length : 0) + (S.board && S.board.watch ? S.board.watch.news.length : 0);
  $('show-checks').replaceChildren('Checks', ...(wrong ? [el('span', 'count', String(wrong))] : []));
  $('show-numbers').hidden = !(S.sums && (S.sums.numbers.length || S.sums.assume.length));
  $('show-history').hidden = !S.history.length;
}

let tabShown = '';
function tabs() {
  const nav = $('tabs');
  const slid = nav.scrollLeft;
  nav.replaceChildren();
  const b = S.board;
  if (!b) return;
  const all = [...S.baseMaps, ...b.maps.filter((m) => !S.baseMaps.some((x) => x.id === m.id))];
  all.forEach((t, i) => {
    const drawn = b.maps.find((m) => m.id === t.id);
    const btn = el('button', `tab${t.id === S.mapId ? ' is-on' : ''}${S.fresh.has(t.id) ? ' is-new' : ''}`);
    if (i < 9) btn.append(el('kbd', '', String(i + 1)));
    btn.append(el('span', '', drawn ? drawn.title : t.title));
    btn.disabled = !drawn;
    btn.title = drawn ? drawn.question : 'Not drawn yet';
    if (t.id === S.mapId) btn.setAttribute('aria-current', 'page');
    btn.addEventListener('click', () => openMap(t.id, true));
    nav.append(btn);
  });
  // In a small window a long row of maps slides sideways. It stays where the reader left it, until another map is opened.
  nav.classList.toggle('is-many', all.length > 7);
  nav.scrollLeft = slid;
  const on = nav.querySelector('.is-on');
  if (on && tabShown !== S.mapId) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
  tabShown = S.mapId;
}

function openMap(id, byHand) {
  if (!S.board || !S.board.maps.some((m) => m.id === id)) return;
  if (byHand && !S.board.done) S.follow = false;
  if (S.mapId !== id) { markSeen(S.mapId); hideChange(); }
  const play = S.fresh.delete(id);
  S.mapId = id; S.sel = null; S.hover = null;
  endWalk(true); closePanel(true);
  chrome();
  draw(play);
}

function status() {
  const s = $('status');
  const b = S.board;
  s.replaceChildren();
  s.classList.toggle('is-live', !!b && !b.done);
  if (!b) return void s.append(el('span', '', S.agentName ? `${S.agentName} is connected. Waiting for a company.` : 'Waiting for a company.'));
  if (!b.done) return void s.append(el('i', 'status-pen'), el('span', 'status-who', `${S.agentName || 'Your assistant'} is drawing`), el('span', '', b.status || `${b.maps.filter((m) => S.baseMaps.some((x) => x.id === m.id)).length} of ${S.baseMaps.length} maps so far`));
  if (b.status) { s.classList.add('is-live'); return void s.append(el('i', 'status-pen'), el('span', 'status-who', S.agentName || 'Your assistant'), el('span', '', b.status)); }
  const n = b.sources.length;
  return void s.append(el('span', '', `${b.maps.length} maps drawn. ${b.sample ? 'This company is made up, to show how the board works.' : b.unchecked ? 'The figures were not checked against sources.' : `${n} source${n === 1 ? '' : 's'}.`}`));
}

// Questions the assistant suggests asking next. They wait behind one button so they never cover the map.
function followUps() {
  const box = $('follow');
  const list = S.board && S.board.done ? S.board.followUps || [] : [];
  box.replaceChildren();
  box.hidden = !list.length;
  if (!list.length) return;
  const b = el('button', 'ask', `${list.length} question${list.length === 1 ? '' : 's'} to ask next`);
  b.addEventListener('click', () => { S.sel = null; lit(); openPanel(followPanel(list)); });
  box.append(b);
}

function followPanel(list) {
  const out = el('div');
  out.append(el('p', 'p-kind', S.board.company.name), el('h2', '', 'What to ask next'), el('p', 'p-sub', 'Pick one to ask it. The answer is pinned to the board.'));
  const s = el('section', 'p-sec');
  const wrap = el('div', 'p-links');
  for (const q of list) {
    const b = el('button', 'btn p-ask', q);
    b.addEventListener('click', () => { closePanel(); ask(q, {}); });
    wrap.append(b);
  }
  s.append(wrap);
  out.append(s);
  return out;
}

let toastTimer = 0;
function toast(text) {
  const t = $('toast');
  t.replaceChildren(el('span', '', text));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.replaceChildren(), 2600);
}

// ---- Asking a question on the board ------------------------------------------------

/** What a question typed now would be about: the box or link that is picked, on the map that is open. */
function askContext() {
  const m = currentMap();
  if (!m) return {};
  const n = S.sel?.node && m.nodes.find((x) => x.id === S.sel.node);
  const e = S.sel?.edge && m.edges.find((x) => x.id === S.sel.edge);
  const name = (id) => m.nodes.find((x) => x.id === id)?.label || id;
  return { map: m.id, node: n ? n.id : undefined, edge: e ? e.id : undefined, label: n ? n.label : e ? `${name(e.from)} to ${name(e.to)}` : '' };
}

function askChrome() {
  const m = currentMap();
  const show = !!S.board && !!m && S.board.maps.length > 0 && !S.walk;
  $('ask').hidden = !show;
  $('ask-state').hidden = !show;
  if (!show) { $('asked').hidden = true; return; }
  const c = askContext();
  $('ask-about').hidden = !c.label;
  $('ask-about').textContent = c.label ? `About: ${c.label}` : '';
  $('ask-input').placeholder = c.label ? 'Ask about this' : 'Ask a question, or click a box first to ask about it';
  $('ask-state').classList.toggle('is-on', S.listening);
  $('ask-state').textContent = S.listening ? `${who()} is listening` : 'No assistant is listening. In Claude Code or Codex, say "listen to the whiteboard". Questions wait here until then.';
  // Questions still on their way to an answer sit just above the box.
  const open = (S.board.chat || []).filter((q) => q.state !== 'answered').slice(-2);
  const answered = (S.board.chat || []).filter((q) => q.state === 'answered').length;
  const box = $('asked');
  box.replaceChildren();
  for (const q of open) {
    const b = el('button');
    b.append(el('b', '', q.state === 'working' ? `${who()} is answering` : 'Waiting'), el('span', '', q.text));
    b.addEventListener('click', () => { S.sel = null; lit(); openPanel(chatPanel()); });
    box.append(b);
  }
  if (!open.length && answered) {
    const b = el('button');
    b.append(el('b', '', 'Asked'), el('span', '', `${answered} answered. Read them again here.`));
    b.addEventListener('click', () => { S.sel = null; lit(); openPanel(chatPanel()); });
    box.append(b);
  }
  box.hidden = !box.children.length;
}

async function ask(text, ctx = askContext()) {
  const t = String(text || '').trim();
  if (!t) return $('ask-input').focus();
  $('ask-send').disabled = true;
  const r = await post('ask', { text: t, map: ctx.map || S.mapId, node: ctx.node, edge: ctx.edge });
  $('ask-send').disabled = false;
  if (!r.ok) return toast((r.errors && r.errors[0]) || r.error || 'That could not be sent.');
  $('ask-input').value = '';
  if (!r.listening) toast(`Kept. It will be answered once ${who()} is listening.`);
  return undefined;
}

function chatPanel() {
  const out = el('div');
  out.append(el('p', 'p-kind', S.board.company.name), el('h2', '', 'What you asked'));
  const rows = el('div', 'rows');
  for (const q of [...(S.board.chat || [])].reverse()) {
    const r = el('div', 'row');
    r.append(el('p', '', q.text));
    const m = S.board.maps.find((x) => x.id === (q.answer ? q.answer.map : q.map));
    if (q.state !== 'answered') r.append(el('small', '', q.state === 'working' ? `${who()} is answering this now.` : S.listening ? 'Waiting its turn.' : 'Waiting for an assistant to listen.'));
    else {
      r.append(el('p', 'p-sub', q.answer.text));
      for (const c of q.answer.changed || []) r.append(el('small', '', c));
      if (q.answer.note && m && m.notes.some((n) => n.id === q.answer.note)) {
        const b = el('button', 'plain', `Show it on the ${m.title} map`);
        b.addEventListener('click', () => { if (S.mapId !== m.id) openMap(m.id, false); else closePanel(true); showNote(q.answer.note); });
        r.append(b);
      }
    }
    rows.append(r);
  }
  if (!rows.children.length) rows.append(el('p', 'p-sub', 'Nothing asked yet. Type a question in the box at the bottom.'));
  const s = el('section', 'p-sec');
  s.append(rows);
  out.append(s);
  return out;
}

// ---- Saying what just changed -----------------------------------------------------------

let changeTimer = 0;
function showChange(text, mapId) {
  const c = $('change');
  const undo = el('button', 'btn', 'Undo');
  undo.addEventListener('click', async () => { undo.disabled = true; const r = await post('undo', { map: mapId }); if (!r.ok) toast((r.errors && r.errors[0]) || 'That could not be undone.'); });
  const ok = el('button', 'btn', 'Got it');
  ok.addEventListener('click', () => { markSeen(mapId); hideChange(); if (mapId === S.mapId) { const cam = { ...S.cam }; draw(false, true); setCam(cam); } });
  // A map the whiteboard works out follows the numbers. There is nothing to undo by hand.
  c.replaceChildren(el('span', '', text), ...(isTool(mapId) ? [] : [undo]), ok);
  c.hidden = false;
  clearTimeout(changeTimer);
  changeTimer = setTimeout(hideChange, 30_000);
}
function hideChange() { clearTimeout(changeTimer); $('change').hidden = true; }

// ---- Drawing a map ----------------------------------------------------------

// A push that rests on something not confirmed says so wherever it shows: a dashed edge and a question mark.
const pushChip = (f, t) => { const unsure = f.basis === 'unverified'; const c = el('span', `push is-${t.effect}${unsure ? ' is-unsure' : ''}`, `${f.chip}: `); c.append(el('b', '', `${PUSH_WORDS[t.effect]}${unsure ? '?' : ''}`)); if (unsure) c.title = 'Not confirmed'; return c; };
/** What pushes on a box or link from outside the company, a few words each: "Tariffs: hurts". */
function pushChips(outside) {
  const wrap = el('span', 'pushes');
  // Two forces of one kind pushing the same way share a label, but never a confirmed one with one that is not: the question mark would then be wrong for one of them.
  const once = [...new Map(outside.map((o) => [`${o.f.chip}|${o.t.effect}|${o.f.basis === 'unverified'}`, o])).values()];
  wrap.append(...once.slice(0, 3).map(({ f, t }) => pushChip(f, t)));
  if (once.length > 3) wrap.append(el('span', 'push', `and ${once.length - 3} more`));
  return wrap;
}

function makeBox(n) {
  const kind = S.kinds[n.kind] || { name: '', ink: 'ink' };
  const b = el('div', `box ink-${kind.ink}`);
  b.dataset.id = n.id;
  b.tabIndex = 0;
  b.setAttribute('role', 'button');
  const outside = outsideOn(n.id);
  b.setAttribute('aria-label', `${kind.name}: ${n.label}${n.value ? `, ${n.value}` : ''}. ${outside.length ? `From outside the company: ${outside.map(({ f, t }) => `${f.label}, ${PUSH_WORDS[t.effect]}`).join('; ')}. ` : ''}Open details`);
  b.append(el('span', 'box-kind', kind.name), el('span', 'box-label', n.label));
  if (n.sub) b.append(el('span', 'box-sub', n.sub));
  const unsure = n.basis === 'unverified';
  if (unsure) b.classList.add('is-unsure');
  if (n.value) {
    const v = el('span', `box-value${n.basis === 'estimate' || unsure ? ' is-estimate' : ''}`);
    v.append(el('span', '', n.value));
    const word = { estimate: 'estimate', view: 'opinion', unverified: 'not confirmed', worked: 'worked out', assumed: 'assumed' }[n.basis];
    if (word) v.append(el('span', 'box-basis', word));
    b.append(v);
  } else if (unsure) b.append(el('span', 'box-chip', 'not confirmed'));
  else if (n.basis === 'assumed') b.append(el('span', 'box-chip', 'assumed'));
  const line = lineOf(n);
  if (line) b.append(el('span', `box-line is-${line.state}`, LINE_WORDS[line.state]));
  if (outside.length) b.append(pushChips(outside));
  const ch = freshChange(V.map);
  if (ch && ch.nodes[n.id]) b.append(el('span', 'box-badge', ch.nodes[n.id] === 'new' ? 'new' : 'changed'));
  return b;
}

function makeLink(e) {
  const g = sv('g', `link k-${e.kind}${e.basis === 'unverified' ? ' is-unsure' : ''}`);
  const line = sv('path', 'link-line');
  const pulse = sv('path', 'link-pulse');
  const hit = sv('path', 'link-hit');
  g.dataset.edge = e.id;
  g.append(line, pulse, hit);
  $('link-layer').append(g);
  let tag = null;
  const outside = outsideOn(e.id);
  if (e.label || outside.length) {
    tag = el('button', 'tag');
    tag.dataset.edge = e.id;
    if (e.label) tag.append(el('span', e.basis === 'unverified' ? 'is-unsure' : '', e.label));
    if (outside.length) tag.append(pushChips(outside));
    $('tags').append(tag);
  }
  return { edge: e, g, line, pulse, hit, tag, timer: 0, pen: null, wide: false, at: null };
}

function place(id) {
  const b = V.boxes.get(id);
  b.style.left = `${V.pos[id].x}px`;
  b.style.top = `${V.pos[id].y}px`;
}

function route() {
  const m = V.map;
  const routes = m.layout === 'hub' ? routeHub(V.pos, m.edges) : routeColumns(V.pos, m.edges);
  for (const [id, r] of Object.entries(routes)) {
    const L = V.links.get(id);
    for (const p of [L.line, L.pulse, L.hit]) p.setAttribute('d', r.d);
    L.wide = r.width > 5;
    L.line.setAttribute('stroke-width', r.width);
    L.pulse.setAttribute('stroke-width', L.wide ? clamp(r.width * 0.3, 2.5, 5) : r.width + 3.5);
    L.hit.setAttribute('stroke-width', Math.max(18, r.width + 10));
    L.g.classList.toggle('is-wide', L.wide);
    if (L.tag) {
      const p = L.at === null ? r.mid : L.line.getPointAtLength(L.line.getTotalLength() * L.at);
      L.tag.style.left = `${p.x}px`; L.tag.style.top = `${p.y}px`;
    }
  }
}

function finishLink(L) {
  clearTimeout(L.timer);
  L.pen?.remove();
  L.pen = null;
  L.line.classList.remove('is-drawing');
  L.line.style.strokeDasharray = '';
  L.line.style.strokeDashoffset = '';
  L.g.classList.remove('is-pending');
  L.g.classList.add('is-drawn');
  L.tag?.classList.remove('is-pending');
  // A thick band reads as a flow by itself; an arrowhead on it would be huge. Rivals pull both ways, so no arrow there either.
  if (!L.wide && L.edge.kind !== 'competes') L.line.setAttribute('marker-end', `url(#tip-${TIP[L.edge.kind] || 'ink'})`);
}

function drawLink(L) {
  L.g.classList.remove('is-pending');
  const len = L.line.getTotalLength();
  L.line.style.strokeDasharray = `${len} ${len}`;
  L.line.style.strokeDashoffset = `${len}`;
  L.line.getBoundingClientRect(); // makes the browser take the starting point before the line starts moving
  L.line.classList.add('is-drawing');
  L.line.style.strokeDashoffset = '0';
  // A pen tip rides the end of the line while it is drawn.
  const pen = sv('circle', 'pen');
  pen.setAttribute('r', clamp(Number(L.line.getAttribute('stroke-width')) / 2 + 2, 4.5, 12));
  L.g.append(pen);
  L.pen = pen;
  const ride = () => {
    if (L.pen !== pen) return;
    const left = parseFloat(getComputedStyle(L.line).strokeDashoffset) || 0;
    const p = L.line.getPointAtLength(len - left);
    pen.setAttribute('cx', p.x);
    pen.setAttribute('cy', p.y);
    requestAnimationFrame(ride);
  };
  ride();
  L.timer = setTimeout(() => finishLink(L), 480);
}

function stopBuild() {
  if (S.build) clearTimeout(S.build.timer);
  S.build = null;
}

/** Puts every box and link in its finished state at once. Safe to call at any time. */
function finishBuild() {
  stopBuild();
  for (const b of V.boxes.values()) b.classList.remove('is-pending', 'is-in');
  for (const L of V.links.values()) finishLink(L);
}

function play() {
  const m = V.map;
  const steps = buildOrder(m.nodes, m.edges, V.pos);
  for (const b of V.boxes.values()) b.classList.add('is-pending');
  for (const L of V.links.values()) { L.g.classList.add('is-pending'); L.g.classList.remove('is-drawn'); L.line.removeAttribute('marker-end'); L.tag?.classList.add('is-pending'); }
  const run = { i: 0, timer: 0, started: performance.now(), budget: steps.length * 230 + 1000 };
  S.build = run;
  const next = () => {
    if (S.build !== run) return;
    // If the page went out of view, or its timers are running far behind, finish at once.
    if (still() || performance.now() - run.started > run.budget * 3) return finishBuild();
    const st = steps[run.i++];
    if (!st) { S.build = null; return undefined; }
    if (st.node) {
      const b = V.boxes.get(st.node);
      b.classList.remove('is-pending');
      b.classList.add('is-in');
      reveal(st.node);
    } else drawLink(V.links.get(st.edge));
    run.timer = setTimeout(next, st.node ? 200 : 170);
    return undefined;
  };
  next();
}

function draw(animate, keepView) {
  stopBuild();
  for (const L of V.links.values()) clearTimeout(L.timer);
  $('boxes').replaceChildren(); $('tags').replaceChildren(); $('heads').replaceChildren(); $('link-layer').replaceChildren(); $('marks').replaceChildren(); $('notes').replaceChildren(); $('leaders').replaceChildren();
  V.boxes.clear(); V.links.clear(); V.notes.clear();
  const m = currentMap();
  V.map = m;
  V.marks = m ? marksOn(m.id) : '';
  V.bounds = null;
  world.classList.remove('has-focus');
  if (!m) return setCam({ x: 0, y: 0, z: 1 });

  for (const n of m.nodes) { const b = makeBox(n); V.boxes.set(n.id, b); $('boxes').append(b); }
  const sized = m.nodes.map((n) => ({ ...n, h: V.boxes.get(n.id).offsetHeight || 80 }));
  // Boxes that have been placed before stay exactly where they were, on this page and the next
  // time the board is opened. Only boxes that are new to the map look for a place.
  const keep = { ...(m.pos || {}), ...(S.moved.get(m.id) || {}) };
  const lay = m.layout === 'hub' ? layoutHub(sized, keep) : layoutColumns(sized, m.edges, m.columns, keep);
  V.pos = lay.pos;
  const placed = Object.fromEntries(m.nodes.filter((n) => !(m.pos && m.pos[n.id])).map((n) => [n.id, { x: V.pos[n.id].x, y: V.pos[n.id].y }]));
  if (Object.keys(placed).length && !document.hidden) { m.pos = { ...(m.pos || {}), ...placed }; post('layout', { map: m.id, pos: placed }); }
  for (const n of m.nodes) place(n.id);
  for (const h of lay.heads) { const d = el('div', 'head', h.text); d.style.left = `${h.x}px`; d.style.top = `${h.y}px`; $('heads').append(d); }
  for (const g of lay.labels) { const d = el('div', `group-name${g.align === 'center' ? '' : ` is-${g.align}`}`, g.text); d.style.left = `${g.x}px`; d.style.top = `${g.y}px`; $('heads').append(d); }
  // Several links fanning out of one box (or into one) with the same words get the words once,
  // written near the box they share. The details of each link still carry its own label.
  const once = new Map(); // edge id -> where along the link its label sits; absent means no label is shown
  const fans = new Map();
  for (const e of m.edges) {
    if (!e.label) continue;
    for (const key of [`out|${e.from}|${e.label}`, `in|${e.to}|${e.label}`]) { if (!fans.has(key)) fans.set(key, []); fans.get(key).push(e.id); }
  }
  const dropped = new Set();
  for (const [key, ids] of fans) {
    const live = ids.filter((id) => !dropped.has(id));
    if (live.length < 2) continue;
    const keep = live[Math.floor((live.length - 1) / 2)];
    for (const id of live) if (id !== keep) dropped.add(id);
    once.set(keep, key.startsWith('out') ? 0.2 : 0.8);
  }
  for (const e of m.edges) {
    const L = makeLink(dropped.has(e.id) ? { ...e, label: '' } : e);
    L.edge = e;
    L.at = once.get(e.id) ?? null;
    V.links.set(e.id, L);
  }
  route();
  V.bounds = lay.bounds;
  V.everything = null;
  drawNotes();
  if (!keepView) fit(false, true);
  if (animate && !still()) play(); else finishBuild();
  return lit();
}

// ---- Answers pinned to the board ----------------------------------------------------------

const NOTE_W = 330;

function makeNote(n) {
  const d = el('article', 'note');
  d.dataset.note = n.id;
  if (n.q) d.append(el('p', 'note-q', n.q));
  d.append(el('p', 'note-text', n.text));
  if (n.example) { const ex = el('p', 'note-ex'); ex.append(el('b', '', 'Picture it like this: '), n.example); d.append(ex); }
  if (n.points.length) { const ul = el('ul', 'note-points'); for (const p of n.points) ul.append(el('li', '', p)); d.append(ul); }
  if (n.sources.length) d.append(sourceList(n.sources));
  const foot = el('div', 'note-foot');
  const clear = el('button', 'plain', 'Clear');
  clear.addEventListener('click', () => post('dismiss', { map: V.map.id, note: n.id }));
  foot.append(el('span', '', `${S.agentName || 'Your assistant'}, ${new Date(n.at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`), clear);
  d.append(foot);
  return d;
}

/** Answers sit in a row under the map, each as close as it can get to the box or link it is about, joined to it by a dotted line. */
function drawNotes() {
  const m = V.map;
  if (!m || !m.notes || !m.notes.length) return;
  const b = boundsOf(V.pos, 0);
  const top = b.y1 + 76;
  const items = m.notes.map((n) => {
    let at = null;
    if (n.about && n.about.node && V.pos[n.about.node]) { const p = V.pos[n.about.node]; at = { x: p.x + p.w / 2, y: p.y + p.h }; }
    else if (n.about && n.about.edge && V.links.get(n.about.edge)) { const line = V.links.get(n.about.edge).line; at = line.getPointAtLength(line.getTotalLength() / 2); }
    return { n, at, x: at ? at.x - NOTE_W / 2 : null };
  });
  let cursor = -Infinity;
  for (const it of [...items].sort((p, q) => (p.x ?? Infinity) - (q.x ?? Infinity))) {
    it.x = Math.round(Math.max(it.x ?? Math.max(b.x0, cursor), cursor));
    cursor = it.x + NOTE_W + 28;
    const d = makeNote(it.n);
    d.style.left = `${it.x}px`; d.style.top = `${top}px`;
    $('notes').append(d);
    V.notes.set(it.n.id, { el: d, x: it.x, y: top, at: it.at });
    if (it.at) {
      const path = sv('path', 'leader');
      const x1 = it.x + NOTE_W / 2;
      path.setAttribute('d', `M${x1} ${top - 3}C${x1} ${top - 40} ${it.at.x} ${it.at.y + 44} ${it.at.x} ${it.at.y + 5}`);
      $('leaders').append(path);
    }
  }
  // The map opens on the map. "Fit" takes in the answers under it as well.
  const all = [...V.notes.values()];
  V.everything = { x0: Math.min(V.bounds.x0, ...all.map((v) => v.x)), y0: V.bounds.y0, x1: Math.max(V.bounds.x1, ...all.map((v) => v.x + NOTE_W)), y1: Math.max(V.bounds.y1, ...all.map((v) => v.y + (v.el.offsetHeight || 160))) };
}

/** Brings one answer into view together with what it is about. */
function showNote(id) {
  const v = V.notes.get(id);
  if (!v) return;
  // The answer is what there is to read now, so whatever was open beside the board steps aside.
  S.sel = null;
  closePanel(true);
  askChrome();
  lit();
  v.el.classList.add('is-in');
  const h = v.el.offsetHeight || 180;
  const note = { x0: v.x - 40, y0: v.y - 50, x1: v.x + NOTE_W + 40, y1: v.y + h + 30 };
  const both = v.at ? { x0: Math.min(note.x0, v.at.x - 150), y0: Math.min(note.y0, v.at.y - 120), x1: Math.max(note.x1, v.at.x + 150), y1: note.y1 } : note;
  frame(both, true, 1);
  // If showing the answer and what it is about together makes the words too small, show the answer.
  if (S.cam.z < 0.74) frame(note, true, 1);
}

// ---- Moving around the board ------------------------------------------------

function setCam(cam, glide) {
  S.cam = cam;
  world.classList.toggle('is-gliding', !!glide && !still());
  world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})`;
  const step = 26 * cam.z * (cam.z < 0.55 ? 2 : 1);
  board.style.backgroundSize = `${step}px ${step}px`;
  board.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
}

// The part of the window the map can use. The title sits top left, so the map goes either
// beside it or under it, whichever lets it be drawn larger.
/** The part of the window this stretch of the map can have, and how large it comes out there. `card` is the walk-through's, or one being measured in its place. */
function roomFor(b, card = $('walk')) {
  const W = innerWidth;
  const H = innerHeight;
  const w = Math.max(b.x1 - b.x0, 1);
  const h = Math.max(b.y1 - b.y0, 1);
  const beside = !!S.walk && card.classList.contains('is-beside');
  const right = beside ? W - card.getBoundingClientRect().left + 24 : !$('panel').hidden && W > 900 ? $('panel').offsetWidth + 24 : 30;
  // Whatever sits along the bottom edge (the walk, or the status and tools, which stack on a narrow window) is kept clear.
  const bottom = beside ? 34 : S.walk ? card.offsetHeight + 44 : Math.max(104, H - document.querySelector('.foot').getBoundingClientRect().top + 14);
  const title = $('title').getBoundingClientRect();
  const tabsBottom = $('tabs').getBoundingClientRect().bottom;
  const next = { l: title.right + 34, t: tabsBottom + 26 };
  const under = { l: 34, t: Math.max(title.bottom, tabsBottom) + 20 };
  const zoomFor = (a) => Math.min((W - a.l - right) / w, (H - a.t - bottom) / h);
  const a = W > 900 && zoomFor(next) >= zoomFor(under) ? next : under;
  return { W, H, w, h, right, bottom, a, zoom: zoomFor(a) };
}

function frame(b, glide, maxZoom = 1.1, readable = false, first = null) {
  const { W, H, w, h, right, bottom, a, zoom } = roomFor(b);
  let z = clamp(zoom, 0.22, maxZoom);
  let x = a.l + (W - a.l - right - w * z) / 2 - b.x0 * z;
  let y = a.t + (H - a.t - bottom - h * z) / 2 - b.y0 * z;
  // In a small window a whole map would be too small to read. It then opens at a readable size
  // on the start of the flow, and the view follows the drawing. "Fit" still shows all of it.
  // On a phone a step of the walk-through never shrinks below it at all: the box it starts with is kept in view instead.
  if (readable && z < (first && W <= 900 ? READABLE : TOO_SMALL)) {
    z = READABLE;
    x = a.l - b.x0 * z;
    y = Math.max(a.t + (H - a.t - bottom - h * z) / 2 - b.y0 * z, a.t - b.y0 * z);
    if (w * z <= W - a.l - right) x = a.l + (W - a.l - right - w * z) / 2 - b.x0 * z;
    // When not everything fits, the one box that must not be left outside is the one being talked about first.
    if (first) { x = Math.min(x, W - right - first.x1 * z); y = Math.min(y, H - bottom - first.y1 * z); }
  }
  setCam({ x, y, z }, glide);
}

const TOO_SMALL = 0.5; // below this, text on a fitted map is too small to read
const READABLE = 0.62;

function fit(glide, readable = false) {
  if (V.bounds) frame(V.bounds, glide, 1.1, readable);
}

/** Slides the view just far enough to bring one box into the open part of the window. */
function reveal(id) {
  const p = V.pos[id];
  if (!p) return;
  const { x, y, z } = S.cam;
  const W = innerWidth;
  const H = innerHeight;
  const right = !$('panel').hidden && W > 900 ? $('panel').offsetWidth + 24 : 30;
  const top = Math.max($('tabs').getBoundingClientRect().bottom, W > 900 ? 0 : $('title').getBoundingClientRect().bottom) + 20;
  const bottom = Math.max(104, H - document.querySelector('.foot').getBoundingClientRect().top + 14);
  const box = { l: p.x * z + x, t: p.y * z + y, r: (p.x + p.w) * z + x, b: (p.y + p.h) * z + y };
  let dx = 0;
  let dy = 0;
  if (box.r > W - right) dx = W - right - box.r - 40; else if (box.l < 30) dx = 30 - box.l + 40;
  if (box.b > H - bottom) dy = H - bottom - box.b - 20; else if (box.t < top) dy = top - box.t + 20;
  if (dx || dy) setCam({ x: x + dx, y: y + dy, z }, true);
}

function zoomBy(f, cx = innerWidth / 2, cy = innerHeight / 2, glide = false) {
  const z = clamp(S.cam.z * f, 0.2, 2.4);
  const k = z / S.cam.z;
  setCam({ x: cx - (cx - S.cam.x) * k, y: cy - (cy - S.cam.y) * k, z }, glide);
}

let drag = null;
let routeQueued = false;
board.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0 || ev.target.closest('.note')) return; // an answer is read and clicked like ordinary text
  const box = ev.target.closest('.box');
  const link = ev.target.closest('.tag, .link');
  drag = { box: box ? box.dataset.id : null, edge: link ? link.dataset.edge : null, x: ev.clientX, y: ev.clientY, cam: { ...S.cam }, from: box ? { ...V.pos[box.dataset.id] } : null, moved: false };
  board.setPointerCapture(ev.pointerId);
});
board.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  const dx = ev.clientX - drag.x;
  const dy = ev.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  drag.moved = true;
  world.classList.remove('is-gliding');
  if (drag.box) {
    finishBuild();
    V.boxes.get(drag.box).classList.add('is-dragging');
    V.pos[drag.box].x = drag.from.x + dx / S.cam.z;
    V.pos[drag.box].y = drag.from.y + dy / S.cam.z;
    place(drag.box);
    if (!routeQueued) { routeQueued = true; requestAnimationFrame(() => { routeQueued = false; if (V.map) route(); }); }
  } else {
    board.classList.add('is-panning');
    setCam({ x: drag.cam.x + dx, y: drag.cam.y + dy, z: S.cam.z });
  }
});
const drop = () => {
  if (!drag) return;
  const d = drag;
  drag = null;
  board.classList.remove('is-panning');
  if (d.box) V.boxes.get(d.box)?.classList.remove('is-dragging');
  if (d.moved) {
    if (d.box && V.map) {
      const saved = S.moved.get(V.map.id) || {};
      saved[d.box] = { x: V.pos[d.box].x, y: V.pos[d.box].y };
      S.moved.set(V.map.id, saved);
      V.map.pos = { ...(V.map.pos || {}), [d.box]: saved[d.box] };
      post('layout', { map: V.map.id, pos: { [d.box]: saved[d.box] }, moved: true });
      route();
      V.bounds = boundsOf(V.pos, $('heads').children.length ? -64 : 0);
    }
    return;
  }
  if (S.walk) return;
  if (d.box) pick({ node: d.box });
  else if (d.edge) pick({ edge: d.edge });
  else pick(null);
};
board.addEventListener('pointerup', drop);
board.addEventListener('pointercancel', drop);

board.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  world.classList.remove('is-gliding');
  // Pinching a trackpad arrives with ctrl held. A mouse wheel arrives in big whole steps, and zooms too.
  const wheelMouse = ev.deltaX === 0 && Math.abs(ev.deltaY) >= 50 && Number.isInteger(ev.deltaY);
  if (ev.ctrlKey || ev.metaKey || wheelMouse) zoomBy(Math.exp(-ev.deltaY * (wheelMouse ? 0.0022 : 0.012)), ev.clientX, ev.clientY);
  else setCam({ x: S.cam.x - ev.deltaX, y: S.cam.y - ev.deltaY, z: S.cam.z });
}, { passive: false });

world.addEventListener('pointerover', (ev) => {
  if (drag || S.walk) return;
  const box = ev.target.closest('.box');
  const id = box ? box.dataset.id : null;
  if (id !== S.hover) { S.hover = id; lit(); }
});
board.addEventListener('pointerleave', () => { if (S.hover) { S.hover = null; lit(); } });
$('boxes').addEventListener('keydown', (ev) => {
  const box = ev.target.closest('.box');
  if (box && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); pick({ node: box.dataset.id }); }
});

// ---- What is lit, picked and highlighted --------------------------------------

function lit() {
  const m = V.map;
  if (!m) return;
  let nodes = null;
  let edges = null;
  let marked = new Set();
  if (S.walk) {
    nodes = new Set(m.walkthrough[S.walk.i].focus);
    edges = new Set(m.edges.filter((e) => nodes.has(e.from) && nodes.has(e.to)).map((e) => e.id));
    marked = nodes;
  } else {
    const at = S.hover || S.sel?.node;
    if (at) {
      nodes = new Set([at]);
      edges = new Set();
      for (const e of m.edges) if (e.from === at || e.to === at) { edges.add(e.id); nodes.add(e.from); nodes.add(e.to); }
    } else if (S.sel?.edge) {
      const e = m.edges.find((x) => x.id === S.sel.edge);
      if (e) { nodes = new Set([e.from, e.to]); edges = new Set([e.id]); }
    }
  }
  world.classList.toggle('has-focus', !!nodes);
  // A swipe of highlighter sits on the board behind each box the walk is talking about.
  $('marks').replaceChildren(...[...marked].filter((id) => V.pos[id]).map((id) => {
    const p = V.pos[id];
    const d = el('div', 'mark');
    d.style.left = `${p.x - 12}px`; d.style.top = `${p.y - 10}px`;
    d.style.width = `${p.w + 24}px`; d.style.height = `${p.h + 20}px`;
    return d;
  }));
  for (const [id, b] of V.boxes) {
    b.classList.toggle('is-lit', !!nodes && nodes.has(id));
    b.classList.toggle('is-marked', marked.has(id));
    b.classList.toggle('is-picked', S.sel?.node === id);
  }
  for (const [id, L] of V.links) {
    const on = !!edges && edges.has(id);
    const picked = S.sel?.edge === id;
    L.g.classList.toggle('is-lit', on); L.g.classList.toggle('is-picked', picked);
    L.tag?.classList.toggle('is-lit', on); L.tag?.classList.toggle('is-picked', picked);
  }
}

// ---- The details panel ----------------------------------------------------------

function section(title) {
  const s = el('section', 'p-sec');
  s.append(el('h3', '', title));
  return s;
}

function sourceList(ids) {
  const ul = el('ul', 'p-src');
  for (const src of ids.map((id) => S.board.sources.find((s) => s.id === id)).filter(Boolean)) {
    const li = el('li');
    // Only ordinary web addresses become links.
    if (/^https?:\/\//i.test(src.url)) {
      const a = el('a', '', src.title);
      a.href = src.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      li.append(a);
    } else li.append(el('span', '', src.title));
    const meta = [S.sourceTypes[src.type], src.publisher, src.date].filter(Boolean).join(', ');
    if (meta) li.append(el('small', '', meta));
    ul.append(li);
  }
  return ul;
}

/** Opens another map if it isn't the one on screen, then picks a box or link on it. */
const go = (mapId, sel) => { if (S.mapId !== mapId) openMap(mapId, false); pick(sel); };

/** A button that leads to another map, or to one box or link on it. */
function goButton(text, mapId, sel) {
  const b = el('button', 'btn p-ask', text);
  b.addEventListener('click', () => (sel ? go(mapId, sel) : openMap(mapId, false)));
  return b;
}

/** What pushes on a box or link from outside the company: how, and what is happening. */
function outsideSection(outside) {
  const s = section('From outside the company');
  const rows = el('div', 'rows');
  for (const { f, t } of outside) {
    const row = el('div', 'row');
    const more = el('button', 'plain', 'Read more about it');
    more.addEventListener('click', () => go('forces', { node: f.id }));
    row.append(pushChip(f, t), el('p', 'moved', f.label), el('p', '', t.how), el('small', '', `${f.now}${f.basis === 'unverified' ? ' This is not confirmed.' : ''}${f.old ? ` It ${f.oldWhy}, so it may have changed.` : ''}`), more);
    rows.append(row);
  }
  s.append(rows);
  return s;
}

/** An outside force in full: everything it touches, its level now, and what was said about it before. */
function forceParts(id) {
  const f = (S.checks?.forces || []).find((x) => x.id === id);
  if (!f) return [];
  const out = [];
  if (f.level) out.push(el('p', 'p-sub', `${f.level.text}.`));
  if (f.old) out.push(el('p', 'p-was', `What is said here ${f.oldWhy}. Things outside a company can change quickly, so check it again before leaning on it.`));
  const s = section('What it touches');
  const rows = el('div', 'rows');
  for (const t of f.touches) {
    const row = el('div', 'row');
    row.append(el('small', '', `${t.mapTitle} map`), el('p', 'moved', `${t.label}: ${PUSH_WORDS[t.effect]}`), el('p', '', t.how));
    if (t.gone) row.append(el('small', '', 'This is no longer on that map.'));
    else { const b = el('button', 'plain', 'Show it on the map'); b.addEventListener('click', () => go(t.map, t.node ? { node: t.node } : { edge: t.edge })); row.append(b); }
    rows.append(row);
  }
  s.append(rows);
  out.push(s);
  if (f.before.length) {
    const was = section('What was said about it before');
    const list = el('div', 'rows');
    for (const b of [...f.before].reverse()) { const row = el('div', 'row'); row.append(el('p', '', b.text), el('small', '', `Until ${b.until}`)); list.append(row); }
    was.append(list);
    out.push(was);
  }
  return out;
}

const promiseChip = (state) => { const p = S.promiseStates[state] || { name: state, kind: '' }; return el('span', `state is-${p.kind}`, p.name); };

/** A promise in full: their own words, how it stands, and every new date given since. */
function promiseParts(id, shown) {
  const p = (S.checks?.promises || []).find((x) => x.id === id);
  if (!p) return [];
  const out = [];
  if (p.quote) { const s = section('In their words'); s.append(el('p', 'p-said', p.quote)); out.push(s); }
  const test = p.test ? [el('p', 'p-sub', `${p.test}.`)] : [];
  if (p.text === shown) out.push(...test);
  else {
    const s = section('How it stands');
    const head = el('p', 'p-text');
    head.append(promiseChip(p.state), p.text);
    s.append(head, ...test);
    out.push(s);
  }
  if (p.moves.length) {
    const s = section('New dates given since');
    const rows = el('div', 'rows');
    for (const m of p.moves) { const row = el('div', 'row'); row.append(el('p', '', m.text)); if (m.source.length) row.append(sourceList(m.source)); rows.append(row); }
    s.append(rows);
    out.push(s);
  }
  return out;
}

/** Every promise on record. The map has room for the most telling ones only. */
function promiseList() {
  const s = section('Every promise on record');
  const rows = el('div', 'rows');
  for (const p of S.checks?.promises || []) {
    const row = el('div', 'row');
    const head = el('p');
    head.append(promiseChip(p.state), el('b', '', p.label));
    row.append(head, el('p', '', p.text), el('small', '', `${p.when}.`));
    rows.append(row);
  }
  s.append(rows);
  return s;
}

/** What a box the whiteboard drew stands for, when there is more behind it than fits on the box. */
function behind(n) {
  const at = n.see || {};
  if (at.promise) return promiseParts(at.promise, n.detail);
  if (at.promises) return [promiseList()];
  if (at.force) return forceParts(at.force);
  const m = at.map && S.board.maps.find((x) => x.id === at.map);
  if (!m) return [];
  const sel = at.node ? { node: at.node } : at.edge ? { edge: at.edge } : null;
  return [goButton(sel ? `Show it on the ${m.title} map` : `Open the map "${m.title}"`, m.id, sel)];
}

function askButton(text) {
  const b = el('button', 'btn p-ask', text);
  // In a small window the details cover the question box, so they step aside. What was picked stays picked.
  b.addEventListener('click', () => { if (innerWidth <= 900) closePanel(); askChrome(); $('ask-input').focus(); });
  return b;
}

/** What a link means. On two of the maps the whiteboard draws, the colours say something more exact. */
const LINK_WORDS = {
  promises: { supports: 'It was kept', threatens: 'It was not kept, or was dropped', flow: 'Where it stands, and what it adds to' },
  forces: { supports: 'It helps', threatens: 'It hurts', depends: 'It could go either way', flow: 'What it adds to' }
};
const linkWords = (kind) => LINK_WORDS[V.map.tool]?.[kind] || S.edgeKinds[kind] || '';

function linkedTo(n) {
  const m = V.map;
  const near = m.edges.filter((e) => e.from === n.id || e.to === n.id);
  if (!near.length) return null;
  const s = section(n.kind === 'yours' ? 'Evidence linked to it' : 'Linked to');
  const wrap = el('div', 'p-links');
  for (const e of near) {
    const outward = e.from === n.id;
    const other = m.nodes.find((x) => x.id === (outward ? e.to : e.from));
    const b = el('button', 'p-link');
    b.append(el('span', '', outward ? 'To ' : 'From '), el('b', '', other.label), el('span', '', e.label ? ` (${e.label})` : m.tool === 'promises' ? '' : e.kind === 'supports' ? ' (supports it)' : e.kind === 'threatens' ? ' (goes against it)' : ''));
    b.addEventListener('click', () => pick({ node: other.id }));
    wrap.append(b);
  }
  s.append(wrap);
  return s;
}

/** The investor's own view: their words first, then, clearly apart, what the evidence says about it. */
function viewPanel(n) {
  const v = (S.board.views || []).find((x) => x.id === n.view) || { said: n.detail, date: '', standing: 'untested', note: '' };
  const out = el('div', 'ink-violet');
  out.style.background = 'none';
  out.append(el('p', 'p-kind', 'Your view'), el('h2', '', n.label), el('p', 'p-quote', v.said));
  out.append(el('p', 'p-sub', `In your words${v.date ? `, ${v.date}` : ''}. It stays exactly as you put it until you change it yourself. New research is set beside it, never written over it.`));
  const ev = section('What the evidence says so far');
  ev.append(el('p', 'p-text', S.standings[v.standing || 'untested'] || ''));
  if (v.note) ev.append(el('p', 'p-sub', v.note));
  ev.append(el('p', 'p-note', `This part is ${who()}'s reading of the evidence. It is not a change to your view.`));
  out.append(ev);
  const near = linkedTo(n);
  if (near) out.append(near);
  const ask = section('Change it or test it');
  ask.append(askButton('Ask about this, or say how your view has changed'));
  out.append(ask);
  return out;
}

/** How a map the whiteboard draws came about, and what changes it. */
const TOOL_NOTES = {
  promises: 'The whiteboard judged and counted this itself, by the dates and results recorded. It changes when something new is recorded or a date passes, and nobody can edit it by hand.',
  forces: 'The whiteboard drew this map itself, from what is recorded about the world outside the company. Each one is also marked on the boxes and links it touches.'
};

function nodePanel(n) {
  if (n.kind === 'yours') return viewPanel(n);
  const kind = S.kinds[n.kind] || { name: '', ink: 'ink' };
  const out = el('div', `ink-${kind.ink === 'solid' || kind.ink === 'mark' ? 'ink' : kind.ink}`);
  if (kind.ink === 'violet') out.style.background = 'none';
  const counted = !!TOOL_NOTES[V.map.tool];
  out.append(el('p', 'p-kind', kind.name), el('h2', '', n.label));
  if (n.sub) out.append(el('p', 'p-sub', n.sub));
  if (n.value) {
    const f = el('div', 'p-figure');
    f.append(el('b', '', n.value), el('span', '', n.basis === 'estimate' ? 'An estimate, worked out by the assistant. Not a reported figure.' : n.basis === 'view' ? 'An opinion, not a reported figure.' : n.basis === 'unverified' ? 'Not confirmed. No document was found that settles it.' : n.basis === 'investor' ? 'Set by you. Only you change it.' : n.basis === 'worked' ? (counted ? 'Counted by the whiteboard from what is recorded.' : 'Worked out by the whiteboard from the figures in Numbers. Not a reported figure, and not a forecast.') : n.basis === 'assumed' ? 'An assumption, not a fact. Open Numbers to see who set it and why.' : 'Reported. The source is below.'));
    out.append(f);
    if (n.was && n.was.value) out.append(el('p', 'p-was', `Before the last change to this figure it read ${n.was.value}.`));
  } else if (n.basis === 'unverified') out.append(el('p', 'p-was', 'Not confirmed. This is widely said, but no document was found that settles it.'));
  out.append(el('p', 'p-text', n.detail), ...behind(n));
  const line = lineOf(n);
  if (line) out.append(lineSection(line));
  const outside = outsideOn(n.id);
  if (outside.length) out.append(outsideSection(outside));
  const near = n.see?.force ? null : linkedTo(n); // what a force touches is already listed in full above
  if (near) out.append(near);
  if (n.source.length) { const s = section('Where this comes from'); s.append(sourceList(n.source)); out.append(s); }
  if (V.map.tool) out.append(el('p', 'p-note', TOOL_NOTES[V.map.tool] || 'The whiteboard worked this map out itself, from the figures in Numbers. It changes when those figures or the assumptions change, and nobody can edit it by hand.'));
  const ask = section('Want more?');
  ask.append(askButton('Ask about this box'));
  out.append(ask);
  return out;
}

/** A line being watched: what it is, where it stands, and whose it is. It reports. It never says what to do. */
function lineSection(l) {
  const s = section('The line being watched');
  const head = el('p', 'p-text');
  head.append(el('span', `state is-${l.state}`, LINE_WORDS[l.state]), `Crossed if ${l.rule}.`);
  s.append(head, el('p', 'p-sub', l.text));
  if (l.by === 'investor') s.append(el('p', 'p-quote', l.said), el('p', 'p-note', 'This is your own line, in your words. It stays as you set it until you change it. The board tells you when it is crossed. What to do then is yours to decide.'));
  else {
    if (l.means) s.append(el('p', 'p-sub', `Crossing it would mean: ${l.means}`));
    s.append(el('p', 'p-note', `${who()[0].toUpperCase()}${who().slice(1)} suggested this as a test of the idea. It is not a rule of yours, and not a signal to buy or sell.`));
  }
  return s;
}

/** The figures every sum on the board starts from, the assumptions, and the what-ifs tried. */
function numbersPanel() {
  const v = S.sums || { numbers: [], assume: [], whatifs: [] };
  const out = el('div');
  out.append(el('p', 'p-kind', S.board.company.name), el('h2', '', 'The numbers behind the sums'));
  out.append(el('p', 'p-sub', 'The whiteboard does its own arithmetic, from these figures only. Each one has its period and the document it came from.'));
  if (v.assume.length) {
    const s = section('What the price map assumes');
    const rows = el('div', 'rows');
    for (const a of v.assume) {
      const row = el('div', 'row');
      row.append(el('small', '', a.name), el('p', 'moved', a.value));
      if (a.by === 'investor') row.append(el('p', 'p-quote', a.said), el('small', '', 'Set by you. Only you change it.'));
      else row.append(el('p', '', a.why || ''), el('small', '', a.key === 'method' ? '' : `Set by ${who()}.`));
      rows.append(row);
    }
    s.append(rows, el('p', 'p-note', 'Change any of these and the answer on the price map moves. None of them is a forecast.'));
    out.append(s);
  }
  if ((v.cases || []).length) {
    const s = section('Three ways it could go');
    const rows = el('div', 'rows');
    for (const c of v.cases) {
      const row = el('div', 'row');
      row.append(el('small', '', c.name), el('p', 'moved', c.set));
      if (c.comes) row.append(el('p', '', `${c.comes}. ${c.room}.`));
      if (c.by === 'investor') row.append(el('p', 'p-quote', c.said), el('small', '', 'Described by you. Only you change it.'));
      else row.append(el('p', '', c.why), el('small', '', `Set by ${who()}.`));
      rows.append(row);
    }
    if (v.room) { const row = el('div', 'row'); row.append(el('small', '', 'The room for error you asked for'), el('p', 'moved', v.room.value), el('p', 'p-quote', v.room.said), el('small', '', 'Set by you. Only you change it.')); rows.append(row); }
    s.append(rows, el('p', 'p-note', 'Each case starts from the assumptions above and changes only what it lists. None of them is a forecast. The answer is the whole range, not the middle of it.'));
    out.append(s);
  }
  if (v.whatifs.length) {
    const s = section('What-ifs tried');
    const rows = el('div', 'rows');
    for (const w of v.whatifs) { const row = el('div', 'row'); row.append(el('p', 'moved', w.label), el('p', '', w.set), el('small', '', w.by === 'investor' ? `You asked: "${w.said}"` : w.said)); rows.append(row); }
    s.append(rows, el('p', 'p-note', 'A what-if sits beside the map\'s own answer. It never replaces it.'));
    out.append(s);
  }
  for (const f of v.numbers) {
    const s = section(f.name);
    const rows = el('div', 'rows');
    for (const r of f.rows) {
      const row = el('div', 'row');
      const titles = r.source.map((id) => S.board.sources.find((x) => x.id === id)).filter(Boolean).map((x) => x.title).join('; ');
      row.append(el('p', 'moved', `${r.value}`), el('small', '', [r.when, r.basis === 'estimate' ? `an estimate: ${r.note}` : titles, r.basis !== 'estimate' && r.note ? r.note.replace(/\.$/, '') : '', r.was ? `before it was restated: ${r.was}` : ''].filter(Boolean).join('. ')));
      rows.append(row);
    }
    s.append(rows);
    out.append(s);
  }
  if (!v.numbers.length) out.append(el('p', 'p-text', 'No figures have been put in yet.'));
  return out;
}

function edgePanel(e) {
  const m = V.map;
  const a = m.nodes.find((n) => n.id === e.from);
  const b = m.nodes.find((n) => n.id === e.to);
  const out = el('div');
  out.append(el('p', 'p-kind', 'Link'), el('h2', '', `${a.label} ${e.label || 'to'} ${b.label}`));
  out.append(el('p', 'p-sub', linkWords(e.kind)));
  if (e.basis === 'unverified') out.append(el('p', 'p-was', 'Not confirmed. This link is widely said to exist, but no document was found that settles it.'));
  if (typeof e.weight === 'number') {
    const f = el('div', 'p-figure');
    f.append(el('b', '', `About ${Math.round(e.weight)} in every 100`), el('span', '', 'The thicker the line, the bigger the share.'));
    out.append(f);
  }
  if (e.detail) out.append(el('p', 'p-text', e.detail));
  const outside = outsideOn(e.id);
  if (outside.length) out.append(outsideSection(outside));
  const s = section('Between');
  const list = el('div', 'p-links');
  for (const n of [a, b]) { const btn = el('button', 'p-link'); btn.append(el('b', '', n.label)); btn.addEventListener('click', () => pick({ node: n.id })); list.append(btn); }
  s.append(list);
  out.append(s);
  if (e.source.length) { const src = section('Where this comes from'); src.append(sourceList(e.source)); out.append(src); }
  const ask = section('Want more?');
  ask.append(askButton('Ask about this link'));
  out.append(ask);
  return out;
}

/** Every change so far. The map each one replaced is kept, and any of them can be put back. */
function historyPanel() {
  const out = el('div');
  out.append(el('p', 'p-kind', S.board.company.name), el('h2', '', 'What has changed'), el('p', 'p-sub', 'Every change keeps the map it replaced. Putting one back is itself a change you can undo.'));
  const reports = S.board.reports || [];
  if (reports.length) {
    const s = section('From new documents');
    const rows = el('div', 'rows');
    for (const r of reports.slice(0, 4)) {
      const row = el('div', 'row is-link');
      row.append(el('p', '', r.headline), el('small', '', [r.source.title, r.source.date].filter(Boolean).join(', ')));
      row.addEventListener('click', () => openPanel(reportPanel(r)));
      rows.append(row);
    }
    s.append(rows);
    out.append(s);
  }
  const s = section('Changes to the maps');
  const rows = el('div', 'rows');
  const latest = new Map();
  for (const v of S.history) latest.set(v.mapId, v.n);
  for (const v of [...S.history].reverse()) {
    const row = el('div', 'row');
    row.append(el('p', '', v.summary || `${v.title} map changed.`));
    row.append(el('small', '', [new Date(v.at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), v.note].filter(Boolean).join('. ')));
    if (latest.get(v.mapId) !== v.n && !isTool(v.mapId)) {
      const b = el('button', 'plain', 'Put this version back');
      b.addEventListener('click', async () => { b.disabled = true; const r = await post('restore', { n: v.n }); if (!r.ok) toast((r.errors && r.errors[0]) || 'That could not be put back.'); else openPanel(historyPanel()); });
      row.append(b);
    }
    rows.append(row);
  }
  s.append(rows);
  out.append(s);
  return out;
}

/** What was checked automatically, and what is still uncertain. Nothing here waits for approval. */
function checksPanel() {
  const c = S.checks || { counts: { reported: 0, estimate: 0, opinion: 0, unverified: 0 }, issues: [], asOf: '' };
  const out = el('div');
  out.append(el('p', 'p-kind', S.board.company.name), el('h2', '', 'How sure is this?'));
  out.append(el('p', 'p-text', `${c.counts.reported} figure${c.counts.reported === 1 ? '' : 's'} taken from documents you can open, ${c.counts.estimate} worked out by ${who()}, ${c.counts.worked ? `${c.counts.worked} worked out by the whiteboard's own sums, ` : ''}${c.counts.opinion} matter${c.counts.opinion === 1 ? '' : 's'} of opinion, ${c.counts.unverified} thing${c.counts.unverified === 1 ? '' : 's'} not confirmed.${c.asOf ? ` The newest document is from ${c.asOf}.` : ''}`));
  // New documents first: they are the reason everything below may be out of date.
  const w = S.board.watch || { pages: [], news: [] };
  if (w.news.length) {
    const s = section('New documents that may be out');
    const rows = el('div', 'rows');
    for (const n of w.news) {
      const row = el('div', 'row');
      const p = el('p');
      if (/^https?:\/\//i.test(n.url)) { const a = el('a', '', n.title || n.url); a.href = n.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; p.append(a); } else p.append(n.title || n.url);
      row.append(p, el('small', '', `Appeared on a page this board watches, ${new Date(n.at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}. Nothing on the board has been changed because of it yet.`));
      rows.append(row);
    }
    s.append(rows, el('p', 'p-note', S.listening ? `${who()[0].toUpperCase()}${who().slice(1)} is listening and has been told.` : `Ask ${who()} to bring the board up to date.`));
    out.append(s);
  }
  const lines = c.lines || [];
  if (lines.length) {
    const s = section('Lines being watched');
    const rows = el('div', 'rows');
    for (const l of lines) {
      const row = el('div', `row${l.map && l.node ? ' is-link' : ''}`);
      const head = el('p');
      head.append(el('span', `state is-${l.state}`, LINE_WORDS[l.state]), `${l.name}: ${l.rule}`);
      row.append(el('small', '', l.by === 'investor' ? 'Your own line' : `A test ${who()} suggested`), head, el('p', '', l.text));
      if (l.by !== 'investor' && l.means && l.state !== 'clear') row.append(el('small', '', `Crossing it would mean: ${l.means}`));
      if (l.map && l.node) row.addEventListener('click', () => go(l.map, { node: l.node }));
      rows.append(row);
    }
    s.append(rows, el('p', 'p-note', 'The whiteboard tests each line itself whenever the numbers change. A crossed line is a fact about the business. It is not advice.'));
    out.append(s);
  }
  const groups = [['conflict', 'Figures that disagree'], ['sum', 'Money that does not add up'], ['gap', 'Points with nothing for or against them'], ['force', 'Outside forces that point at nothing'], ['promise', 'What management promised'], ['view', 'Your own views'], ['old', 'Getting old']];
  let any = false;
  for (const [level, title] of groups) {
    const some = c.issues.filter((i) => i.level === level);
    if (!some.length) continue;
    any = true;
    const s = section(title);
    const rows = el('div', 'rows');
    for (const i of some) {
      const row = el('div', `row${i.map && i.node ? ' is-link' : ''}`);
      row.append(el('p', '', i.text));
      if (i.map && i.node) row.addEventListener('click', () => go(i.map, { node: i.node }));
      rows.append(row);
    }
    s.append(rows);
    out.append(s);
  }
  if (!any) out.append(el('p', 'p-sub', 'Nothing disagrees, the money adds up, and nothing is out of date.'));
  if (w.pages.length) out.append(el('p', 'p-sub', `${w.pages.length === 1 ? 'One page is' : `${w.pages.length} pages are`} watched for new documents, but only while this board is open.${w.pages.some((p) => p.error) ? ' One of them could not be read last time.' : ''}`));
  out.append(el('p', 'p-note', 'These checks run by themselves every time the board changes. They catch what can be checked by arithmetic and dates. They cannot tell whether a document is itself right.'));
  return out;
}

/** What a new document changed: what is materially different first, then the rest in a line or two. */
function reportPanel(r) {
  const out = el('div');
  out.append(el('p', 'p-kind', 'New since you last looked'), el('h2', '', 'What is different'));
  const src = el('p', 'p-sub');
  if (/^https?:\/\//i.test(r.source.url)) { const a = el('a', '', r.source.title); a.href = r.source.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; src.append('From ', a); } else src.append(`From ${r.source.title}`);
  if (r.source.date) src.append(`, ${r.source.date}`);
  out.append(src, el('p', 'p-text', r.headline));
  if (r.material.length) {
    const s = section('What moved');
    const rows = el('div', 'rows');
    for (const c of r.material) {
      const row = el('div', 'row is-link');
      const p = el('p', 'moved');
      if (c.was && c.was !== c.now) p.append(el('s', '', c.was), ` ${c.now}`); else p.append(c.now || c.label);
      row.append(el('small', '', `${c.label}, ${c.mapTitle} map`), p, el('p', '', c.why));
      row.addEventListener('click', () => go(c.map, { node: c.node }));
      rows.append(row);
    }
    s.append(rows);
    out.append(s);
  }
  if ((r.lines || []).length) {
    const s = section('Lines being watched');
    const rows = el('div', 'rows');
    for (const l of r.lines) {
      const row = el('div', `row${l.map && l.node ? ' is-link' : ''}`);
      const head = el('p');
      head.append(el('span', `state is-${l.now}`, LINE_WORDS[l.now]), l.by === 'investor' ? 'Your own line' : l.name);
      row.append(head);
      if (l.by === 'investor') row.append(el('p', 'p-quote', l.said));
      row.append(el('p', '', l.text), el('small', '', `Before this document: ${(LINE_WORDS[l.was] || '').toLowerCase()}.${l.by !== 'investor' && l.means && l.now === 'crossed' ? ` Crossing it would mean: ${l.means}` : ''}`));
      if (l.map && l.node) row.addEventListener('click', () => go(l.map, { node: l.node }));
      rows.append(row);
    }
    s.append(rows, el('p', 'p-note', 'The whiteboard tested these itself against the new figures. A crossed line is a fact about the business. What to do about it is yours to decide.'));
    out.append(s);
  }
  if ((r.promises || []).length || (r.newPromises || []).length) {
    const s = section('What management promised');
    const rows = el('div', 'rows');
    const link = (row, id) => { row.addEventListener('click', () => go('promises', { node: id })); rows.append(row); };
    for (const p of r.promises || []) {
      const row = el('div', 'row is-link');
      const head = el('p');
      head.append(promiseChip(p.now), el('b', '', p.label));
      row.append(head, el('p', '', p.text), el('small', '', p.was === p.now ? 'It had been pushed back before this document too.' : `Before this document: ${(S.promiseStates[p.was]?.name || p.was).toLowerCase()}.`));
      link(row, p.id);
    }
    for (const p of r.newPromises || []) {
      const row = el('div', 'row is-link');
      row.append(el('small', '', `A new promise, for ${p.by}`), el('p', 'moved', p.label), el('p', '', p.text));
      link(row, p.id);
    }
    s.append(rows);
    out.append(s);
  }
  if ((r.forces || []).length) {
    const s = section('Outside its control');
    const rows = el('div', 'rows');
    for (const f of r.forces) {
      const row = el('div', `row${f.what === 'gone' ? '' : ' is-link'}`);
      row.append(el('small', '', { new: 'New', changed: 'Has changed', gone: 'No longer matters' }[f.what]), el('p', 'moved', f.label), el('p', '', f.text));
      if (f.what !== 'gone') row.addEventListener('click', () => go('forces', { node: f.id }));
      rows.append(row);
    }
    s.append(rows);
    out.append(s);
  }
  if (r.views.length) {
    const s = section('Your own views');
    for (const v of r.views) {
      s.append(el('p', 'p-quote', v.label));
      s.append(el('p', 'p-text', S.standings[v.standing] || ''), el('p', 'p-sub', v.note));
    }
    s.append(el('p', 'p-note', 'Your views stand as you stated them. Only the evidence around them was updated.'));
    out.append(s);
  }
  const rest = [];
  if (r.readings) rest.push(`${r.readings} new reading${r.readings === 1 ? '' : 's'} added to the numbers table. The maps the whiteboard draws itself were worked out again.`);
  if (r.minor.length) rest.push(`${r.minor.length} smaller change${r.minor.length === 1 ? '' : 's'}.`);
  if (r.confirmed) rest.push(`${r.confirmed} figure${r.confirmed === 1 ? '' : 's'} checked again and unchanged.`);
  if (r.notChecked.length) rest.push(`${r.notChecked.length} figure${r.notChecked.length === 1 ? ' was' : 's were'} not looked at this time and still rest${r.notChecked.length === 1 ? 's' : ''} on older documents.`);
  if (r.maps.length) rest.push(`The earlier version of ${r.maps.length === 1 ? 'the map' : `all ${r.maps.length} maps`} is kept under History.`);
  if (rest.length) { const s = section('The rest'); for (const t of rest) s.append(el('p', 'p-sub', t)); out.append(s); }
  return out;
}

function sourcesPanel() {
  const out = el('div');
  out.append(el('p', 'p-kind', S.board.company.name), el('h2', '', 'Where the facts come from'));
  if (S.board.unchecked) out.append(el('p', 'p-text', 'This board was drawn without looking anything up. Treat every figure as unchecked.'));
  else if (!S.board.sources.length) out.append(el('p', 'p-text', 'No sources have been recorded yet.'));
  else { out.append(el('p', 'p-sub', 'Every figure marked as reported points to one of these. Open a box to see which.')); const s = el('section', 'p-sec'); s.append(sourceList(S.board.sources.map((x) => x.id))); out.append(s); }
  return out;
}

function keyPanel() {
  const m = V.map;
  const out = el('div');
  out.append(el('p', 'p-kind', m.title), el('h2', '', 'Reading this map'));
  const boxes = section('Boxes');
  const ul = el('ul', 'key');
  for (const k of [...new Set(m.nodes.map((n) => n.kind))]) {
    const li = el('li');
    li.append(el('span', `swatch ink-${S.kinds[k].ink}`), el('span', '', S.kinds[k].key || S.kinds[k].name));
    ul.append(li);
  }
  boxes.append(ul);
  if ([...m.nodes, ...m.edges].some((x) => outsideOn(x.id).length)) boxes.append(el('p', 'p-note', 'A small blue label such as "Tariffs: hurts" is something outside the company that touches this box or link, and which way it pushes.'));
  const links = section('Links');
  const ul2 = el('ul', 'key');
  for (const k of [...new Set(m.edges.map((e) => e.kind))]) {
    const li = el('li');
    const s = sv('svg');
    s.setAttribute('width', '44'); s.setAttribute('height', '12');
    const g = sv('g', `link k-${k} is-drawn`);
    const p = sv('path', 'link-line');
    p.setAttribute('d', 'M2 6H42'); p.setAttribute('stroke-width', '2.5');
    g.append(p); s.append(g);
    li.append(s, el('span', '', linkWords(k)));
    ul2.append(li);
  }
  links.append(ul2);
  const figs = section('Figures');
  const ul3 = el('ul', 'key');
  for (const [name, text] of [['Reported', 'Taken from a source you can open.'], ['Estimate', 'Worked out by the assistant. Shown with a dashed outline.'], ['Opinion', 'A judgement, not a fact.']]) {
    const li = el('li');
    const d = el('span');
    d.append(el('span', '', name), el('small', '', text));
    li.append(el('span', `box-value${name === 'Estimate' ? ' is-estimate' : ''}`, '12%'), d);
    ul3.append(li);
  }
  figs.append(ul3);
  out.append(boxes, links, figs, el('p', 'p-note', 'Blue is the world outside the company. Green is money coming in and what helps. Red is money going out and what hurts. Yellow marks what to keep an eye on.'));
  return out;
}

function openPanel(body) {
  $('panel-body').replaceChildren(body);
  const was = $('panel').hidden;
  $('panel').hidden = false;
  document.body.classList.add('has-panel');
  $('panel').scrollTop = 0;
  if (was) fit(true, true);
}

function closePanel(quiet) {
  if ($('panel').hidden) return;
  $('panel').hidden = true;
  document.body.classList.remove('has-panel');
  if (!quiet) fit(true, true);
}

function pick(sel, quiet) {
  const m = V.map;
  S.sel = sel;
  S.hover = null;
  if (quiet && $('panel').hidden) { askChrome(); return lit(); }
  if (!sel || !m) { closePanel(); askChrome(); return lit(); }
  const n = sel.node && m.nodes.find((x) => x.id === sel.node);
  const e = sel.edge && m.edges.find((x) => x.id === sel.edge);
  if (n) openPanel(nodePanel(n)); else if (e) openPanel(edgePanel(e)); else { S.sel = null; if (quiet) closePanel(true); }
  askChrome();
  return lit();
}

// ---- The walk -------------------------------------------------------------------

function startWalk() {
  const m = V.map;
  if (!m || !m.walkthrough.length) return;
  finishBuild();
  S.sel = null; S.hover = null;
  closePanel(true);
  S.walk = { i: 0 };
  document.body.classList.add('is-walking');
  $('walk').hidden = false;
  $('walk-start').hidden = true;
  askChrome();
  placeWalk();
  stepWalk(0);
}

/** What a step is about, with some of the map around it for bearings, and the box it names first. */
function around(st) {
  const b = boundsOf(Object.fromEntries(st.focus.map((id) => [id, V.pos[id]])));
  const lead = st.focus.find((id) => V.pos[id]);
  return { b: { x0: b.x0 - 150, y0: b.y0 - 90, x1: b.x1 + 150, y1: b.y1 + 90 }, lead: lead ? boundsOf({ [lead]: V.pos[lead] }) : null };
}
/**
 * In a window that is wide but short, the card under the map takes the height the map needs. Then it stands beside the map, if that leaves
 * the step that is hardest to fit any larger. It is decided once for the whole walk, so the buttons stay where they are from step to step.
 */
function placeWalk() {
  const card = $('walk');
  card.classList.remove('is-beside');
  if (innerWidth <= 900 || innerHeight > 760) return;
  const trial = card.cloneNode(true); // measured out of sight, so nothing flickers and nothing is read aloud
  trial.removeAttribute('aria-live');
  trial.setAttribute('aria-hidden', 'true');
  trial.style.visibility = 'hidden';
  document.body.append(trial);
  const smallest = () => Math.min(...V.map.walkthrough.map((st) => {
    trial.querySelector('h3').textContent = st.title;
    trial.querySelector('p').textContent = st.text;
    return roomFor(around(st).b, trial).zoom;
  }));
  const under = smallest();
  trial.classList.add('is-beside');
  card.classList.toggle('is-beside', smallest() > under);
  trial.remove();
}

function stepWalk(i) {
  const steps = V.map.walkthrough;
  S.walk.i = clamp(i, 0, steps.length - 1);
  const st = steps[S.walk.i];
  $('walk-count').textContent = `Step ${S.walk.i + 1} of ${steps.length}`;
  $('walk-title').textContent = st.title;
  $('walk-title').hidden = !st.title;
  $('walk-text').textContent = st.text;
  $('walk-back').disabled = S.walk.i === 0;
  $('walk-next').textContent = S.walk.i === steps.length - 1 ? 'Finish' : 'Next';
  $('walk-dots').replaceChildren(...steps.map((_, k) => el('i', k === S.walk.i ? 'is-on' : k < S.walk.i ? 'is-past' : '')));
  lit();
  // The view moves in on what this step is about. On a small window a step with many boxes would shrink them past reading. It then opens at a
  // readable size, with the box the step names first in view.
  const { b, lead } = around(st);
  frame(b, true, 1.05, true, lead);
}

function endWalk(quiet) {
  if (!S.walk) return;
  S.walk = null;
  document.body.classList.remove('is-walking');
  $('walk').hidden = true;
  $('walk-start').hidden = !V.map;
  askChrome();
  if (!quiet) { lit(); fit(true, true); }
}

// ---- Buttons and keys --------------------------------------------------------------

$('walk-start').addEventListener('click', startWalk);
$('walk-close').addEventListener('click', () => endWalk());
$('walk-back').addEventListener('click', () => stepWalk(S.walk.i - 1));
$('walk-next').addEventListener('click', () => (S.walk.i === V.map.walkthrough.length - 1 ? endWalk() : stepWalk(S.walk.i + 1)));
$('panel-close').addEventListener('click', () => pick(null));
$('zoom-in').addEventListener('click', () => zoomBy(1.25, undefined, undefined, true));
$('zoom-out').addEventListener('click', () => zoomBy(0.8, undefined, undefined, true));
$('zoom-fit').addEventListener('click', () => (V.everything ? frame(V.everything, true) : fit(true)));
$('redraw').addEventListener('click', () => { if (!V.map) return; S.sel = null; closePanel(true); endWalk(true); draw(true); });
$('show-sources').addEventListener('click', () => { S.sel = null; lit(); openPanel(sourcesPanel()); });
$('show-key').addEventListener('click', () => { if (V.map) { S.sel = null; lit(); openPanel(keyPanel()); } });
$('show-history').addEventListener('click', () => { S.sel = null; lit(); openPanel(historyPanel()); });
$('show-checks').addEventListener('click', () => { S.sel = null; lit(); openPanel(checksPanel()); });
$('show-numbers').addEventListener('click', () => { S.sel = null; lit(); openPanel(numbersPanel()); });
$('ask-send').addEventListener('click', () => ask($('ask-input').value));
$('ask-input').addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); ask($('ask-input').value); }
  else if (ev.key === 'Escape') $('ask-input').blur();
});

addEventListener('keydown', (ev) => {
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  // Typing a question must never start the walk, switch maps or fit the view.
  if (ev.target instanceof Element && ev.target.closest('input, textarea, select, [contenteditable]')) return;
  if (S.walk) {
    if (ev.key === 'ArrowRight') $('walk-next').click();
    else if (ev.key === 'ArrowLeft' && S.walk.i > 0) stepWalk(S.walk.i - 1);
    else if (ev.key === 'Escape') endWalk();
    return;
  }
  if (ev.key === 'Escape') pick(null);
  else if (ev.key === '/' && !$('ask').hidden) { ev.preventDefault(); $('ask-input').focus(); }
  else if (/^[1-9]$/.test(ev.key) && S.board) {
    const all = [...S.baseMaps, ...S.board.maps.filter((m) => !S.baseMaps.some((x) => x.id === m.id))];
    const t = all[Number(ev.key) - 1];
    if (t) openMap(t.id, true);
  } else if (ev.key === 'f') fit(true);
  else if (ev.key === 'w') startWalk();
});
addEventListener('resize', () => { if (S.walk) { placeWalk(); stepWalk(S.walk.i); } else fit(false, true); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return finishBuild();
  // Back on the page: draw the map that arrived while it was out of view.
  if (S.mapId && S.fresh.delete(S.mapId)) { chrome(); draw(true); }
  return undefined;
});

fetchState().then((d) => { setBoard(d); backWhereItWas(); listen(); }).catch(() => { $('status').textContent = 'The whiteboard server is not answering. Ask your assistant to open the whiteboard again.'; });
