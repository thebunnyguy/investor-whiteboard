// What the newer tests share: Brightleaf Tea, the made-up company, with its numbers table filled
// in, and a way to run the command-line tool against a throwaway board. None of the figures is real.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { checkMap, newBoard, putMap, putSources } from '../skills/whiteboard/scripts/lib/model.mjs';
import { checkNumbers, mergeNumbers } from '../skills/whiteboard/scripts/lib/sums.mjs';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'whiteboard', 'scripts');
export const sample = JSON.parse(fs.readFileSync(path.join(scripts, 'sample.json'), 'utf8'));
export const copy = (v) => JSON.parse(JSON.stringify(v));

export const AR = ['ar25'];
export const yearly = (id, points, extra = {}) => ({ id, unit: 'Rs crore', every: 'year', points: Object.entries(points).map(([period, value]) => ({ period, value, source: AR })), ...extra });
export const point = (id, period, value, unit = 'Rs crore', source = AR, extra = {}) => ({ id, unit, every: 'point', points: [{ period, value, source }], ...extra });
export const NUMBERS = {
  sources: [{ id: 'px', title: 'Sample Exchange closing prices (sample)', url: 'https://example.com/prices', type: 'exchange', date: '2025-07-01' }],
  figures: [
    yearly('sales', { '2022-03': 1800, '2023-03': 1960, '2024-03': 2180, '2025-03': 2400 }),
    yearly('op-profit', { '2025-03': 384 }), yearly('profit', { '2025-03': 288 }),
    point('cash', '2025-03-31', 300), point('debt', '2025-03-31', 150),
    point('price', '2025-07-01', 480, 'Rs', ['px']), point('shares', '2025-03-31', 12.5, 'crore')
  ]
};
export const ASSUMED = { method: 'business', return: 12, years: 10, after: 5, margin: 16, tax: 25, invest: 40 };

/** Puts readings into a board's numbers table the way the tool does, checks and all. */
/** The tests set their own "today", sometimes years ahead. A reading is refused when its period has not ended, so the table is filled as of a day later than any of them. */
export const LATER = new Date('2029-12-31T12:00:00');
export function putNumbers(board, input, today = LATER) {
  assert.deepEqual(checkNumbers(input, board, today).errors, []);
  putSources(board, input.sources);
  board.figures = mergeNumbers(board.figures, input).figures;
  return board;
}
/** Brightleaf with all six maps, the numbers table, and a few results calls to cite. */
export function brightleaf(numbers = NUMBERS) {
  const board = newBoard({ name: 'Brightleaf Tea', line: 'Sells tea.' });
  for (const m of sample.maps) putMap(board, copy(m));
  putSources(board, [
    { id: 'call23', title: 'Results call, May 2023 (sample)', url: 'https://example.com/call23', type: 'company', date: '2023-05-18' },
    { id: 'call24', title: 'Results call, May 2024 (sample)', url: 'https://example.com/call24', type: 'company', date: '2024-05-20' },
    { id: 'paper', title: 'A newspaper story (sample)', url: 'https://example.com/story', type: 'news', date: '2025-05-02' }
  ]);
  return putNumbers(board, copy(numbers));
}
/** The JSON example under one heading of the format guide, exactly as the assistant reads it. */
export function example(heading, n = 0) {
  const guide = fs.readFileSync(path.join(scripts, '..', 'references', 'format.md'), 'utf8');
  return JSON.parse(guide.split(`\n## ${heading}\n`)[1].split('\n## ')[0].split('```json\n')[n + 1].split('\n```')[0]);
}
export const instructions = () => fs.readFileSync(path.join(scripts, '..', 'SKILL.md'), 'utf8');
export const toolCheck = (board, map) => checkMap(map, { sources: board.sources, tool: true });
/** Everything a map says, in one string. */
export const wordsOf = (map) => [map.title, map.question, map.summary, ...map.columns, ...map.nodes.flatMap((n) => [n.label, n.value, n.sub, n.detail]), ...map.edges.map((e) => e.label), ...map.walkthrough.flatMap((s) => [s.title, s.text])].filter(Boolean).join('\n');
/** Words that would turn an explanation into advice. */
export const ADVICE = /undervalued|overvalued|fair value|target price|price target|upside|downside|\bcheap\b|\bexpensive\b|\bbuy\b|\bsell\b|\bshould\b/i;

/** The command-line tool and its server, on their own port with their own empty storage. */
export function sandbox(port) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), `whiteboard-${port}-`));
  const env = { ...process.env, WHITEBOARD_HOME: home, WHITEBOARD_PORT: String(port), WHITEBOARD_NO_BROWSER: '1', WHITEBOARD_AGENT: 'claude' };
  const run = promisify(execFile);
  const wb = async (args, input) => {
    const child = run(process.execPath, [path.join(scripts, 'wb.mjs'), ...args], { env });
    child.child.stdin.end(input === undefined ? '' : JSON.stringify(input));
    try { const r = await child; return { code: 0, out: r.stdout, err: r.stderr }; } catch (e) { return { code: e.code, out: e.stdout, err: e.stderr }; }
  };
  const ok = async (args, input) => { const r = await wb(args, input); assert.equal(r.code, 0, `wb ${args.join(' ')} failed: ${r.err}`); return r.out; };
  const refused = async (args, input, expected) => { const r = await wb(args, input); assert.notEqual(r.code, 0, `wb ${args.join(' ')} should have been refused`); assert.match(r.err, expected); };
  const at = () => `http://127.0.0.1:${JSON.parse(fs.readFileSync(path.join(home, 'server.json'), 'utf8')).port}`;
  const state = async () => (await fetch(`${at()}/api/state`)).json();
  return {
    home, wb, ok, refused, state,
    async start() {
      await ok(['open']);
      await ok(['new', 'Brightleaf Tea', '--line', 'Sells tea.', '--ticker', 'BLEAF']);
      for (const m of sample.maps) await ok(['map', '-'], m);
      await ok(['numbers', '-'], NUMBERS);
    },
    async stop() { await wb(['stop']); fs.rmSync(home, { recursive: true, force: true }); }
  };
}
