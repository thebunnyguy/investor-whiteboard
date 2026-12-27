// Which server is running, and who may change that. One server answers for one store (one
// ~/.investor-whiteboard folder), while any number of commands can run at the same moment: from Claude
// Code, from Codex, and from two copies of this plugin that are not the same version. So:
//
// - Starting, replacing and stopping are done by one command at a time. It holds a lock from before the
//   old server is stopped until the new one has its board back, and every other command waits for that.
// - Only a newer copy replaces an older one. An older copy uses the newer server as it finds it, so two
//   copies can never take turns shutting each other down.
// - A process is only ever stopped after it has answered, by its own number, as this store's server.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILD, BUILT } from './build.mjs';
import { VERSION } from './model.mjs';
import { PATHS, ensureHome, readJson } from './store.mjs';

const SERVER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server.mjs');
const LOCK = `${PATHS.server}.starting`;
const LONGEST = 40_000; // no start takes this long, so a lock this old was left behind
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Whether a process is still there. One this user may not signal counts: it exists. One that has ended and is only waiting to be cleared away does not. */
function running(pid) {
  try { process.kill(pid, 0); } catch (err) { return err.code === 'EPERM'; }
  try { return !/^\d+ \(.*\) Z/s.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return true; } // not Linux
}

const parts = (v) => String(v || '0').split('.').map((x) => Number.parseInt(x, 10) || 0);
/** Whether copy `a` is newer than copy `b`: by version, then, for the same version with different code, by which was written last. */
export function newer(a, b) {
  const [x, y] = [parts(a.version), parts(b.version)];
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return a.build !== b.build && (a.built || 0) > (b.built || 0);
}
const ME = { version: VERSION, build: BUILD, built: BUILT };

/**
 * What the server named in server.json says about itself, or null when nobody is there.
 *
 * The port may since have been taken by something else, or by the whiteboard of another store, so only an
 * answer from the very process the file names counts. A server that is slow to answer is busy, not gone:
 * it is waited for, because starting a second one beside it would leave the board split in two.
 */
export async function health(info, patience = 15_000) {
  if (!info || !info.port) return null;
  const until = Date.now() + patience;
  for (;;) {
    let text;
    try {
      const r = await fetch(`http://127.0.0.1:${info.port}/api/health`, { signal: AbortSignal.timeout(Math.max(300, Math.min(2500, until - Date.now()))) });
      text = await r.text();
    } catch (err) {
      if (err?.cause?.code === 'ECONNREFUSED' || !running(info.pid)) return null;
      if (Date.now() >= until) throw new Error(`The whiteboard is running (process ${info.pid}) but it is not answering. Give it a moment, then run this again. If it stays stuck, end that process and run: open`);
      await sleep(150);
      continue;
    }
    let body = null;
    try { body = JSON.parse(text); } catch { /* something else is on that port */ }
    return body && body.ok && (body.pid === undefined || body.pid === info.pid) ? body : null;
  }
}

/** Whether another command holds the lock: one that is still running, and has not had it for longer than any start could take. */
function held() {
  try {
    const age = Date.now() - fs.statSync(LOCK).mtimeMs;
    const pid = Number(fs.readFileSync(LOCK, 'utf8'));
    if (pid === process.pid) return false;
    return pid ? running(pid) && age < LONGEST : age < 2000; // no number yet: it is being written this very moment
  } catch { return false; }
}
/** Waits while another command is starting, replacing or stopping the server. */
async function settled() {
  for (const until = Date.now() + LONGEST; held() && Date.now() < until;) await sleep(80);
}
/** Runs `work` while no other command can start, replace or stop the server. */
async function alone(work) {
  for (const until = Date.now() + LONGEST + 5000; ;) {
    try { fs.writeFileSync(LOCK, String(process.pid), { flag: 'wx', mode: 0o600 }); break; } catch (err) { if (err.code !== 'EEXIST') throw err; }
    if (Date.now() > until) throw new Error('Another whiteboard command has been starting or stopping the whiteboard for a long time. Wait a moment, then run this again.');
    if (held()) { await sleep(80); continue; }
    // Left behind by a command that was cut off. It is moved aside before it goes, and put back if what was moved turns out to be somebody's fresh lock.
    const aside = `${LOCK}.${process.pid}`;
    try {
      const stale = fs.readFileSync(LOCK, 'utf8');
      fs.renameSync(LOCK, aside);
      if (fs.readFileSync(aside, 'utf8') !== stale) { try { fs.linkSync(aside, LOCK); } catch { /* there is a new one already */ } }
      fs.unlinkSync(aside);
    } catch { /* another command got to it first */ }
  }
  try { return await work(); } finally { try { if (Number(fs.readFileSync(LOCK, 'utf8')) === process.pid) fs.unlinkSync(LOCK); } catch { /* already gone */ } }
}

/** Ends a server that has just answered, and waits until it has saved its board and gone. */
async function end(pid, info) {
  try { process.kill(pid, 'SIGTERM'); } catch { return; }
  for (let i = 0; i < 80 && running(pid); i++) {
    await sleep(50);
    // The port closes only when the process has finished, so nobody listening there means it has gone.
    try { await fetch(`http://127.0.0.1:${info.port}/api/health`, { signal: AbortSignal.timeout(400) }); } catch (err) { if (err?.cause?.code === 'ECONNREFUSED') return; }
  }
  if (running(pid)) { try { process.kill(pid, 'SIGKILL'); } catch { /* it went after all */ } await sleep(100); }
}

/** Starts this copy's server and, when one was replaced, puts the board that was on its wall back up. */
async function launch(wall) {
  try { fs.unlinkSync(PATHS.server); } catch { /* there was none */ }
  spawn(process.execPath, [SERVER], { detached: true, stdio: 'ignore', env: process.env }).unref();
  for (const until = Date.now() + 20_000; Date.now() < until;) {
    await sleep(100);
    const info = readJson(PATHS.server);
    let alive = await health(info, 3000).catch(() => null);
    if (!alive) continue;
    if (wall) {
      try {
        await fetch(`http://127.0.0.1:${info.port}/api/cmd`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-whiteboard-token': info.token }, body: JSON.stringify({ cmd: 'load', id: wall }) });
        alive = (await health(info)) || alive;
      } catch { /* the board is saved, so it can still be loaded by hand */ }
    }
    return { info, alive };
  }
  throw new Error('The whiteboard server did not start. Check that Node 18 or newer is installed, then try: open.');
}

/**
 * The server to talk to. With `start`, one is started when there is none. With `replace`, an older copy's
 * server makes way for this one's, and the board on its wall is put back. A command that only listens asks
 * for neither: it uses whatever is there.
 *
 * Returns `alive: null` when nothing is running and nothing was to be started. `replaced` says what the
 * older server had: how many pages were open on it, and which board.
 */
export async function ensureServer({ start = true, replace = true } = {}) {
  ensureHome();
  await settled();
  const look = async () => { const info = readJson(PATHS.server); return { info, alive: await health(info) }; };
  const now = await look();
  const older = (alive) => alive && replace && newer(ME, alive);
  if (now.alive ? !older(now.alive) : !start) return { info: now.alive ? now.info : null, alive: now.alive, started: false, replaced: null };
  return alone(async () => {
    // Another command may have done it while this one waited for its turn.
    const { info, alive } = await look();
    if (alive && !older(alive)) return { info, alive, started: false, replaced: null };
    if (alive) await end(alive.pid ?? info.pid, info);
    const up = await launch(alive ? alive.board : null);
    return { ...up, started: true, replaced: alive ? { pages: alive.pages || 0, board: alive.board || null } : null };
  });
}

/** Stops the server, whichever copy started it. Says whether there was one. */
export async function stopServer() {
  ensureHome();
  await settled();
  return alone(async () => {
    const info = readJson(PATHS.server);
    const alive = await health(info);
    if (alive) await end(alive.pid ?? info.pid, info);
    return !!alive;
  });
}
