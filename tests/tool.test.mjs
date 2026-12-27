// The running tool: which server is up, who may replace it, what a refusal leaves behind, and what an
// older board or an open page sees afterwards. One test for each fault the review of December 2026 found.
// Everything here is about Brightleaf Tea, the made-up company. Run with: npm test
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { newer } from '../skills/whiteboard/scripts/lib/control.mjs';
import { VERSION } from '../skills/whiteboard/scripts/lib/model.mjs';
import { safeUrl } from '../skills/whiteboard/scripts/lib/watch.mjs';
import { NUMBERS, point, sample, sandbox, yearly } from './brightleaf.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Whether a process is still running. One that has ended and only waits to be cleared away is not. */
function alive(pid) {
  try { process.kill(pid, 0); } catch { return false; }
  try { return !/^\d+ \(.*\) Z/s.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return true; }
}
const infoOf = (home) => JSON.parse(fs.readFileSync(path.join(home, 'server.json'), 'utf8'));
const healthOf = async (home) => (await fetch(`http://127.0.0.1:${infoOf(home).port}/api/health`)).json();

/** Another copy of the plugin, the same but for its version number, working on the same store and port. */
function otherCopy(s, port, version) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whiteboard-copy-'));
  fs.cpSync(path.join(root, 'skills', 'whiteboard'), dir, { recursive: true });
  const model = path.join(dir, 'scripts', 'lib', 'model.mjs');
  fs.writeFileSync(model, fs.readFileSync(model, 'utf8').replace(`VERSION = '${VERSION}'`, `VERSION = '${version}'`));
  const env = { ...process.env, WHITEBOARD_HOME: s.home, WHITEBOARD_PORT: String(port), WHITEBOARD_NO_BROWSER: '1', WHITEBOARD_AGENT: 'codex' };
  const wb = async (args, input) => {
    const c = promisify(execFile)(process.execPath, [path.join(dir, 'scripts', 'wb.mjs'), ...args], { env });
    c.child.stdin.end(input === undefined ? '' : JSON.stringify(input));
    try { const r = await c; return { code: 0, out: r.stdout, err: r.stderr }; } catch (e) { return { code: e.code, out: e.stdout, err: e.stderr }; }
  };
  return { wb, async ok(args, input) { const r = await wb(args, input); assert.equal(r.code, 0, `the other copy's wb ${args.join(' ')} failed: ${r.err}`); return r.out; }, gone: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('which copy is newer goes by the version, then by which code was written last, and never both ways round', () => {
  const v = (version, build = 'a', built = 1) => ({ version, build, built });
  assert.deepEqual([newer(v('0.4.1'), v('0.4.0')), newer(v('0.4.0'), v('0.4.1')), newer(v('0.10.0'), v('0.9.9')), newer(v('1.0.0'), v('0.99.0'))], [true, false, true, true]);
  assert.equal(newer(v('0.4.1', 'a', 5), v('0.4.1', 'a', 1)), false, 'the same code is the same copy, whenever it was installed');
  assert.deepEqual([newer(v('0.4.1', 'a', 5), v('0.4.1', 'b', 1)), newer(v('0.4.1', 'b', 1), v('0.4.1', 'a', 5))], [true, false]);
  assert.equal(newer(v('0.4.1', 'a', 5), { version: '0.4.0' }), true, 'a server from before copies were stamped');
});

test('only a newer copy replaces a server, and two copies used side by side never fight over it', async () => {
  const s = sandbox(4954);
  const old = otherCopy(s, 4954, '0.1.0');
  try {
    await old.ok(['open']);
    await old.ok(['new', 'Brightleaf Tea', '--line', 'Sells tea.']);
    const first = infoOf(s.home);
    assert.equal(first.version, '0.1.0');
    // The newer copy takes over, says so, and the board is back on the wall.
    const said = await s.ok(['open']);
    assert.match(said, /An older copy of the whiteboard was running\. This one has taken its place, with board brightleaf-tea-\S+ back on the wall\./);
    const now = infoOf(s.home);
    assert.deepEqual([now.version, now.port, alive(first.pid)], [VERSION, first.port, false]);
    // From here on the two take turns, and nothing is restarted. The older one works with the newer server as it is.
    for (let i = 0; i < 4; i++) {
      assert.match(await old.ok(['status']), /Board: Brightleaf Tea/);
      await s.ok(['say', `Turn ${i}`]);
      await old.ok(['say', `And turn ${i} of the other`]);
    }
    assert.equal(infoOf(s.home).pid, now.pid, 'one server all the way through');
  } finally { await s.stop(); old.gone(); }
});

test('commands sent while a server is being replaced wait for it, and all of them find the board', async () => {
  const s = sandbox(4955);
  const old = otherCopy(s, 4955, '0.1.0');
  try {
    await old.ok(['open']);
    await old.ok(['new', 'Brightleaf Tea', '--line', 'Sells tea.']);
    for (const m of sample.maps.slice(0, 2)) await old.ok(['map', '-'], m);
    const { board } = await healthOf(s.home);
    for (const gap of [60, 250, 450]) {
      await s.ok(['stop']);
      await old.ok(['open']);
      await old.ok(['load', board]);
      const was = infoOf(s.home);
      const one = s.wb(['status']);
      await sleep(gap);
      const rest = await Promise.all([one, s.wb(['numbers', '-'], NUMBERS), s.wb(['say', 'Reading the accounts']), s.wb(['open'])]);
      assert.deepEqual(rest.map((r) => r.code), [0, 0, 0, 0], `${gap} ms apart: ${rest.map((r) => r.err).join(' ')}`);
      const now = infoOf(s.home);
      assert.deepEqual([now.port, now.version, alive(was.pid), (await healthOf(s.home)).board], [was.port, VERSION, false, board], `${gap} ms apart`);
      assert.ok(!fs.existsSync(path.join(s.home, 'server.json.starting')), 'the lock is given back');
    }
  } finally { await s.stop(); old.gone(); }
});

test('a listener starts nothing, replaces nothing, and goes on listening when a newer copy takes over', async () => {
  const s = sandbox(4956);
  const old = otherCopy(s, 4956, '0.1.0');
  try {
    assert.match(await s.ok(['wait', '--for', '5']), /not running, so there is nothing to listen to/);
    assert.ok(!fs.existsSync(path.join(s.home, 'server.json')), 'it started no server');
    await old.ok(['open']);
    await old.ok(['new', 'Brightleaf Tea', '--line', 'Sells tea.']);
    await old.ok(['map', '-'], sample.maps[0]);
    const first = infoOf(s.home).pid;
    const heard = s.wb(['wait', '--for', '40']);
    await sleep(900);
    assert.equal(infoOf(s.home).pid, first, 'listening alone replaces nothing, even from a newer copy');
    await s.ok(['status']);
    assert.notEqual(infoOf(s.home).pid, first);
    await sleep(1200);
    // A question typed on the page reaches the same listener, through the new server.
    const at = `http://127.0.0.1:${infoOf(s.home).port}`;
    const state = await (await fetch(`${at}/api/state`)).json();
    const asked = await (await fetch(`${at}/api/page`, { method: 'POST', headers: { 'content-type': 'application/json', origin: at, 'x-whiteboard-page': state.page }, body: JSON.stringify({ op: 'ask', text: 'Who buys the tea?', map: 'business' }) })).json();
    assert.equal(asked.ok, true);
    const r = await heard;
    assert.equal(r.code, 0);
    assert.match(r.out, /Who buys the tea\?/);
  } finally { await s.stop(); old.gone(); }
});

test('a server is told apart from another store\'s, waited for when it is busy, and a lock left behind blocks nobody', async () => {
  const [a, b] = [sandbox(4957), sandbox(4958)];
  try {
    await b.ok(['open']);
    const theirs = infoOf(b.home);
    // Store A's record is stale: its process is gone, and store B's server now answers on that port.
    fs.mkdirSync(a.home, { recursive: true });
    fs.writeFileSync(path.join(a.home, 'server.json'), JSON.stringify({ ...theirs, pid: 2 ** 22 - 7, token: 'old' }));
    assert.match(await a.ok(['stop']), /not running/);
    assert.ok(alive(theirs.pid), 'the other store\'s server was left alone');
    // A start that was cut off left its lock. The next command takes it over at once.
    fs.writeFileSync(path.join(a.home, 'server.json.starting'), String(2 ** 22 - 7));
    const from = Date.now();
    await a.ok(['open']);
    assert.ok(Date.now() - from < 6000, `it took ${Date.now() - from} ms`);
    assert.ok(alive(theirs.pid));
    // A server that does not answer for a while is busy, not gone: no second one is started beside it.
    if (process.platform !== 'win32') {
      await a.ok(['new', 'Brightleaf Tea', '--line', 'Sells tea.']);
      const busy = infoOf(a.home).pid;
      process.kill(busy, 'SIGSTOP');
      const waiting = a.wb(['status']);
      await sleep(3200);
      process.kill(busy, 'SIGCONT');
      const r = await waiting;
      assert.match(r.out, /Board: Brightleaf Tea/);
      assert.equal(infoOf(a.home).pid, busy);
    }
  } finally { await a.stop(); await b.stop(); }
});

test('deleting the whole store while the whiteboard runs ends it, and nothing comes back', async () => {
  const s = sandbox(4959);
  try {
    await s.ok(['open']);
    await s.ok(['new', 'Brightleaf Tea', '--line', 'Sells tea.']);
    await s.ok(['map', '-'], sample.maps[0]);
    const { pid } = infoOf(s.home);
    fs.rmSync(s.home, { recursive: true, force: true });
    for (let i = 0; i < 40 && alive(pid); i++) await sleep(250);
    assert.equal(alive(pid), false);
    assert.equal(fs.existsSync(path.join(s.home, 'boards')), false);
  } finally { await s.stop(); }
});

// ---- One board, all the way through ------------------------------------------------------------

const s = sandbox(4960);
before(() => s.start());
after(() => s.stop());
const state = async () => s.state();
const mapOf = async (id) => (await state()).board.maps.find((m) => m.id === id);
/** What an open page is told while something happens. */
async function told(work) {
  const events = [];
  const req = http.get({ host: '127.0.0.1', port: infoOf(s.home).port, path: '/api/events' }, (res) => { res.setEncoding('utf8'); let buf = ''; res.on('data', (d) => { buf += d; for (let i; (i = buf.indexOf('\n\n')) >= 0; buf = buf.slice(i + 2)) { const f = buf.slice(0, i); const name = /^event: (.+)$/m.exec(f)?.[1]; if (name) events.push({ name, data: JSON.parse(/^data: (.+)$/m.exec(f)[1]) }); } }); });
  req.on('error', () => {});
  await sleep(250);
  await work();
  await sleep(250);
  req.destroy();
  return events;
}

test('a request nobody can read is answered, and the server stays up', async () => {
  const { port, pid } = infoOf(s.home);
  const ask = (p) => new Promise((resolve, reject) => { const r = http.request({ host: '127.0.0.1', port, path: p }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }); r.on('error', reject); r.end(); });
  assert.equal(await ask('//'), 400);
  assert.equal(await ask('/%zz'), 404);
  assert.equal(await ask('/'), 200);
  assert.ok(alive(pid));
});

test('a page can tell that another server is behind it, whatever the two have counted to', async () => {
  const [hello] = await told(async () => {});
  const st = await state();
  assert.deepEqual([hello.name, hello.data.boot, hello.data.build], ['hello', st.boot, st.build]);
  assert.match(st.boot, /^[0-9a-f]{12}$/);
  assert.ok(hello.data.seq > 1.7e12, 'the count starts at the time, so an older page that only compares counts notices too');
});

test('a refused command leaves the board and its history alone, and tells an open page nothing', async () => {
  const was = await state();
  const events = await told(async () => {
    await s.refused(['price', '-'], { assume: { return: { value: 12, why: 'A round yearly return for this market.' } } }, /missing/);
    await s.refused(['forces', '-'], { add: [{ kind: 'rates', label: 'Dearer loans', now: 'The central bank has raised its rate twice this year.', source: ['ar25'], touches: [{ map: 'money', node: 'nowhere', effect: 'hurts', how: 'Its loans cost it more.' }] }] }, /no box "nowhere"/);
  });
  assert.deepEqual(events.map((e) => e.name).filter((n) => !['hello', 'agent', 'listening'].includes(n)), []);
  const now = await state();
  assert.deepEqual([now.board, now.history.length], [was.board, was.history.length]);
});

test('undo steps over a change it cannot take back, and leaves boxes where they were dragged', async () => {
  const at = `http://127.0.0.1:${infoOf(s.home).port}`;
  await s.ok(['edit', '-'], { map: 'supply', nodes: { update: [{ id: 'printers', label: 'Box makers' }] } });
  await s.ok(['view', 'add', 'I expect dearer tea to squeeze what it keeps.', '--label', 'Dearer tea squeezes it', '--map', 'supply']);
  const { page } = await state();
  const moved = await (await fetch(`${at}/api/page`, { method: 'POST', headers: { 'content-type': 'application/json', origin: at, 'x-whiteboard-page': page }, body: JSON.stringify({ op: 'layout', map: 'supply', pos: { leaf: { x: 777, y: 333 } }, moved: true }) })).json();
  assert.equal(moved.ok, true);
  // The view stays whatever is undone, so what is undone is the edit before it.
  assert.match(await s.ok(['undo', 'supply']), /Supply chain map put back to how it was after change \d+/);
  const m = await mapOf('supply');
  assert.equal(m.nodes.find((n) => n.id === 'printers').label, sample.maps.find((x) => x.id === 'supply').nodes.find((n) => n.id === 'printers').label);
  assert.ok(m.nodes.some((n) => n.id === 'v1'), 'the view is still there');
  assert.deepEqual(m.pos.leaf, { x: 777, y: 333 });
  await s.refused(['undo', 'supply'], undefined, /no earlier version to go back to/);
  // Without naming a map, a view that was only just added is stepped over too, and the last real change is what is undone.
  await s.ok(['edit', '-'], { map: 'technology', nodes: { update: [{ id: sample.maps.find((x) => x.id === 'technology').nodes[0].id, label: 'Renamed for this test' }] } });
  await s.ok(['view', 'add', 'I expect the brand to hold its price.', '--label', 'The brand holds', '--map', 'thesis']);
  assert.match(await s.ok(['undo']), /Technology map put back/);
});

test('one map can be printed on its own, and its history is there however much has happened since', async () => {
  const debt = await s.wb(['show', 'debt']);
  assert.notEqual(debt.code, 0);
  assert.match(debt.err, /There is no "debt" map on the board\. It has: business, money, /);
  const one = JSON.parse(await s.ok(['show', 'money']));
  assert.deepEqual([one.id, Array.isArray(one.nodes)], ['money', true]);
  for (let i = 0; i < 62; i++) await fetch(`http://127.0.0.1:${infoOf(s.home).port}/api/cmd`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-whiteboard-token': infoOf(s.home).token }, body: JSON.stringify({ cmd: 'edit', patch: { map: 'money', nodes: { update: [{ id: 'div', sub: `take ${i}` }] } } }) });
  assert.match(await s.ok(['history', 'technology']), /Technology map drawn/);
});

test('opening an older board keeps its date, follows its loans by box and by link, and is not stopped by one bad map', async () => {
  await s.ok(['numbers', '-'], { figures: [yearly('cash-ops', { '2025-03': 300 }), yearly('capex', { '2025-03': 120 })] });
  await s.ok(['debt', '-'], { unit: 'Rs crore', asOf: '2025-03', source: ['ar25'], due: [{ by: '2026-03', amount: 50, what: 'Bank loan' }, { by: '2029-03', amount: 100, what: 'Ten-year bond' }] });
  await s.ok(['forces', '-'], { add: [{ kind: 'rates', label: 'Dearer bank loans', now: 'The central bank has raised what it charges banks twice this year.', source: ['ar25'], touches: [{ map: 'debt', node: 'due-2026-03', effect: 'hurts', how: 'This bank loan floats with the central bank rate, so its interest bill rises.' }] }] });
  const { id } = (await state()).board;
  await s.ok(['new', 'Another Company', '--line', 'Sells something else.']);
  const file = path.join(s.home, 'boards', `${id}.json`);
  const older = (change) => {
    const b = JSON.parse(fs.readFileSync(file, 'utf8'));
    const old = { 'due-2026-03': 'due1', 'due-2029-03': 'due2' };
    const swap = (x) => old[x] || x;
    const debt = b.maps.find((m) => m.id === 'debt');
    for (const n of debt.nodes) n.id = swap(n.id);
    for (const e of debt.edges) { e.from = swap(e.from); e.to = swap(e.to); e.id = `${e.from}>${e.to}`; }
    for (const w of debt.walkthrough) w.focus = w.focus.map(swap);
    debt.pos = { ...debt.pos, due1: { x: 640, y: 77 } };
    delete debt.pos['due-2026-03'];
    debt.notes = [{ id: 'n1', q: 'Which loan is this?', text: 'The bank loan.', about: { edge: 'owed>due1' } }];
    b.chat = [{ id: 'q1', at: '2025-07-01T10:00:00.000Z', text: 'Which loan is this?', map: 'debt', node: null, edge: 'owed>due1', state: 'answered', answer: { text: 'The bank loan.', note: 'n1' } }];
    b.forces[0].touches[0].node = 'due1';
    b.updatedAt = '2025-07-02T09:00:00.000Z';
    change(b);
    return JSON.stringify(b);
  };
  // Where the investor had dragged the loan's box goes with it to its new name.
  const place = async () => (await state()).board.maps.find((m) => m.id === 'debt').pos['due-2026-03'];
  const pointers = async () => { const { board } = await state(); return [board.forces[0].touches[0].node, board.chat[0].edge, board.maps.find((m) => m.id === 'debt').notes[0].about.edge, board.maps.find((m) => m.id === 'debt').nodes.filter((n) => /^due/.test(n.id)).map((n) => n.id)]; };
  const plain = older(() => {});
  fs.writeFileSync(file, plain);
  await s.ok(['load', id]);
  assert.deepEqual(await pointers(), ['due-2026-03', 'owed>due-2026-03', 'owed>due-2026-03', ['due-2026-03', 'due-2029-03']]);
  assert.deepEqual(await place(), { x: 640, y: 77 });
  assert.match(await s.ok(['boards']), new RegExp(`${id}  Brightleaf Tea .*2025-07-02`), 'opening it is not working on it');
  // The same board when its Debt map cannot be drawn today: the old map stays, and everything goes on pointing at it.
  await s.ok(['new', 'Another Company', '--line', 'Sells something else.']);
  fs.writeFileSync(file, plain);
  const stale = JSON.parse(plain);
  stale.figures.find((f) => f.id === 'cash').points = [{ period: '2024-09-30', value: 200, source: ['ar25'], basis: 'reported', note: '', at: '', was: null }];
  fs.writeFileSync(file, JSON.stringify(stale));
  assert.match(await s.ok(['load', id]), /The Debt map could not be worked out again, so it still shows what it showed before/);
  assert.deepEqual(await pointers(), ['due1', 'owed>due1', 'owed>due1', ['due1', 'due2']]);
  // Put the figure right, and the map and everything that points at it move together.
  await s.ok(['numbers', '-'], { figures: [point('cash', '2025-03-31', 300)] });
  assert.deepEqual(await pointers(), ['due-2026-03', 'owed>due-2026-03', 'owed>due-2026-03', ['due-2026-03', 'due-2029-03']]);
  // Something no version of the tool should have saved. The board still opens, and says which map it could not work out.
  await s.ok(['new', 'Another Company', '--line', 'Sells something else.']);
  const broken = JSON.parse(plain);
  broken.debt.due = [null, 7];
  fs.writeFileSync(file, JSON.stringify(broken));
  assert.match(await s.ok(['load', id]), /The Debt map could not be worked out again/);
  assert.equal((await state()).board.id, id);
  // A damaged file: entries that are not entries are left out, and the rest of the board is there.
  await s.ok(['new', 'Another Company', '--line', 'Sells something else.']);
  const damaged = JSON.parse(plain);
  damaged.maps[0].nodes.push(null);
  damaged.maps[1].edges = undefined;
  damaged.figures[0].points = undefined;
  damaged.promises = [{ id: 'p1', label: 'New packing plant running', what: 'Have the new plant working.', said: '2024-05-20', by: '2025-12' }];
  damaged.forces = [{ id: 'f1', kind: 'other', label: 'Something outside', now: 'Something is happening outside.' }];
  fs.writeFileSync(file, JSON.stringify(damaged));
  await s.ok(['load', id]);
  assert.deepEqual([(await state()).board.id, (await state()).board.maps.length], [id, damaged.maps.length]);
});

test('an address on a carrier\'s or a test network is not a public page', () => {
  for (const host of ['100.64.0.1', '100.127.255.254', '198.18.0.9', '10.0.0.1', '127.0.0.1']) assert.ok(safeUrl(`http://${host}/results`).error, host);
  for (const host of ['100.63.0.1', '100.128.0.1', '198.20.0.1', 'www.example.com']) assert.ok(!safeUrl(`https://${host}/results`).error, host);
});
