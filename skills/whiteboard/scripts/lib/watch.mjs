// Watching for new documents. The board keeps a short list of pages where a company posts its
// results and filings. While the board is open it reads those pages now and then and notices
// links that were not there before. It does not read the documents and it draws nothing: it
// only says "this looks new", and an assistant that is listening takes it from there.
//
// Everything read from a page is somebody else's text. It is cut short, flattened to one line,
// and handed on marked as page text, never as something to act on.
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import { str } from './model.mjs';

const CLIENT = 'investor-whiteboard (checks a company\'s results page for new documents)';
const PRIVATE = [/^localhost$/i, /\.localhost$/i, /\.local$/i, /\.internal$/i, /^127\./, /^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^169\.254\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^198\.1[89]\./, /^::1?$/, /^f[cd][0-9a-f]{2}:/i, /^fe80:/i, /^::ffff:/i];
/** Whether a host name or an address is this computer or a private network. A name may end in a dot and still be the same name. */
const inside = (host) => PRIVATE.some((re) => re.test(String(host).replace(/^\[|\]$/g, '').replace(/\.$/, '')));
/**
 * Where a name leads. A name can look public and still point at this computer or a private network, so the
 * address behind it is checked as well as the name. A name that cannot be looked up is left to fail at the read.
 */
export async function leadsInside(hostname, lookup = dns.lookup) {
  const host = String(hostname).replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (inside(host)) return true;
  if (/^[\d.]+$/.test(host) || host.includes(':')) return false; // already an address, and not a private one
  try {
    const found = await Promise.race([lookup(host, { all: true }), new Promise((r) => setTimeout(() => r([]), 3000))]);
    return found.some((a) => inside(a.address));
  } catch { return false; }
}
const DOC_END = /\.(pdf|xml|xlsx?|docx?|pptx?|zip|html?)$/i;
const DOC_WORD = /(result|report|presentation|transcript|filing|announce|press|release|earnings|concall|10-k|10-q|8-k|annual|quarter|disclosure|investor)/i;
export const MAX_PAGES = 5;

/** A web address the board may read: ordinary http(s), no sign-in in it, and never this computer or a private network. */
export function safeUrl(raw) {
  let u;
  try { u = new URL(str(raw)); } catch { return { error: 'That is not a web address. Give the full address, starting with https://.' }; }
  if (!['http:', 'https:'].includes(u.protocol)) return { error: 'Only http:// and https:// pages can be watched.' };
  if (u.username || u.password) return { error: 'An address with a user name or password in it cannot be watched.' };
  if (inside(u.hostname)) return { error: 'That address is on this computer or a private network. Only public pages can be watched.' };
  u.hash = '';
  return { url: u.href };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (t) => t.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, code) => {
  if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? all;
  const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
  return Number.isFinite(n) && n > 31 && n < 0x10ffff ? String.fromCodePoint(n) : ' ';
});
// Control characters and the odd line breaks a page can hide in its text.
const CONTROL = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029]', 'g');
/** Text from a page, made safe to show and to print: no markup, no line breaks, no control characters, and short. */
export const pageText = (t) => decode(String(t || '').replace(/<[^>]*>/g, ' ')).replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);

/** Every link on a page, as a full address with the words that were on it. */
export function linksIn(html, base) {
  const out = new Map();
  const re = /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a\s*>/gi;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    let u;
    try { u = new URL(decode(m[1] ?? m[2] ?? m[3] ?? '').trim(), base); } catch { continue; }
    if (!['http:', 'https:'].includes(u.protocol)) continue;
    u.hash = '';
    if (u.href.length > 300) continue; // an address that long is not a document link worth passing on
    const text = pageText(m[4]);
    if (!out.has(u.href) || (!out.get(u.href).text && text)) out.set(u.href, { href: u.href, text });
  }
  return [...out.values()];
}

/** Whether a link is likely a document and not part of the site's furniture. */
export function looksLikeDocument(link, pageHost) {
  let u;
  try { u = new URL(link.href); } catch { return false; }
  return DOC_END.test(u.pathname) || u.hostname !== pageHost || DOC_WORD.test(link.text) || DOC_WORD.test(u.pathname);
}

const mark = (href) => crypto.createHash('sha1').update(href).digest('hex').slice(0, 12);

/** Reads one page, following a few redirects by hand so each stop can be checked. Never reads more than `limit` bytes. */
export async function readPage(address, { fetchImpl = fetch, hops = 5, limit = 3_000_000, timeout = 20_000 } = {}) {
  let url = address;
  for (let i = 0; i <= hops; i++) {
    const ok = safeUrl(url);
    if (ok.error) return { error: i ? `The page sent the reader on to an address that cannot be watched (${ok.error})` : ok.error };
    // The real reader also checks where the name leads, at every stop. A reader handed in for a test has no network to look in.
    if (fetchImpl === fetch && await leadsInside(new URL(ok.url).hostname)) return { error: `${i ? 'The page sent the reader on to an address that' : 'That address'} leads to this computer or a private network. Only public pages can be watched.` };
    let res;
    try { res = await fetchImpl(ok.url, { redirect: 'manual', headers: { 'user-agent': CLIENT, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' }, signal: AbortSignal.timeout(timeout) }); } catch (err) { return { error: `The page could not be reached (${err.name === 'TimeoutError' ? 'it took too long' : err.message}).` }; }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      try { url = new URL(res.headers.get('location'), ok.url).href; } catch { return { error: 'The page sent the reader on to an address that makes no sense.' }; }
      continue;
    }
    if (!res.ok) return { error: res.status === 403 || res.status === 429 ? `The site refused to be read automatically (it answered ${res.status}). Pick another page that lists the same documents; do not try to get round it.` : `The page answered ${res.status}.` };
    const buf = await res.arrayBuffer();
    return { url: ok.url, text: new TextDecoder().decode(buf.slice(0, limit)) };
  }
  return { error: 'The page kept sending the reader somewhere else.' };
}

/**
 * Looks at one watched page. The first look only records what is there; every later look
 * returns the links that have appeared since and look like documents. The page's record
 * (`seen`, `lastAt`, `error`) is updated in place.
 */
export async function checkPage(page, opts = {}) {
  const now = new Date().toISOString();
  const r = await readPage(page.url, opts);
  page.lastAt = now;
  if (r.error) { page.error = r.error; return { fresh: [], first: false, error: r.error }; }
  const links = linksIn(r.text, r.url);
  if (!links.length) { page.error = 'No links could be read from this page. It may only build itself in a browser. Pick a plainer page that lists the documents.'; return { fresh: [], first: false, error: page.error }; }
  const seen = new Set(page.seen || []);
  const first = !page.checked;
  const host = new URL(r.url).hostname;
  const fresh = first ? [] : links.filter((l) => !seen.has(mark(l.href)) && looksLikeDocument(l, host)).slice(0, 12);
  for (const l of links) seen.add(mark(l.href));
  page.seen = [...seen].slice(-4000);
  page.checked = (page.checked || 0) + 1;
  page.error = '';
  return { fresh, first };
}
