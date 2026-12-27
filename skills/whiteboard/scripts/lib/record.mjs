// What the board's two kinds of record (promises, and outside forces) check in the same way: that
// words are plain and short enough, that dates are dates that have happened, and that everything
// names the document it comes from.
import { checkSources, given, jargonIn, list, str } from './model.mjs';
import { isPeriod, monthOf } from './sums.mjs';

/** Today on this computer's own calendar, as YYYY-MM-DD. */
export const dayOf = (d) => `${monthOf(d)}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Words that turn a record into advice, or into a verdict on people. The board repeats what is recorded here in the assistant's own words,
 * so the plainest of both are refused at the door. It cannot judge every sentence: this catches the phrases, not the intent. Each phrase is
 * about a share or about people, so plain facts pass: "missed its market share target", "the plant was lying idle", "flats take longer to sell".
 */
const ADVISES = new RegExp([
  "\\b(you|investors?) should\\b",
  "\\b(shareholders?|stockholders?|holders|owners) should (buy|sell|hold|exit|avoid|stay|wait|get out|cash out|take (some )?profits?|book (some )?profits?)\\b",
  "\\bshould (buy|sell|hold|exit|avoid) (the |this |these |its |their |your |more )?(shares?|stock)\\b",
  "(^|[.!?:;]\\s+|\\b(so|then|now) )(buy|sell|hold|exit|avoid|accumulate|dump) (the|this|these|your) (shares?|stock)\\b",
  // "Hold more stock than a year ago" is about a shop's shelves, not about shares.
  "(^|[.!?:;]\\s+|\\b(so|then|now) )(buy|sell|accumulate) more (shares|stock)\\b(?! (than|for|before|to|from|in|on|at)\\b)",
  "\\b(a|this|the) (share|stock) (is one )?to (buy|sell|hold|avoid|exit)\\b",
  "\\b(this|now) is (the|a good|a bad|the right|the wrong) time to (buy|sell|exit)\\b",
  "\\bprice target\\b",
  // A government can set a target price for leaf or wheat. It is advice only where shares or those who rate them are named beside it.
  "\\btarget price\\b(?=[^.!?]*\\b(shares?|stock|analysts?|brokers?|brokerages?|upside|downside)\\b)", "\\b(shares?|stock|analysts?|brokers?|brokerages?)\\b[^.!?]*\\btarget price\\b",
  "\\b(fair|intrinsic|true) value\\b[^.!?]*\\b(a|per|each) share\\b", "\\b(shares?|stock) (is|are|would be|should be) worth\\b",
  "\\b(shares?|stock|company|it) (is|are|looks?|seems?|remains?) (\\w+ )?(under|over)valued\\b", "\\b(under|over)valued (shares?|stock|company)\\b",
  "\\b(shares?|stock) (is|are|looks?|seems?|remains?) (\\w+ )?(cheap|expensive)\\b",
  "\\b(is|as|it) a (strong )?(buy|sell)\\b(?![\\w-])"
].join('|'), 'i');
const JUDGES = /\b(lied|liars?|lying (about|to)|(dis)?honest(ly|y)?|crooks?|crooked|fraudsters?|cheats|cheated (its |the )?(investors|shareholders|owners)|(misled|deceived|duped|conned|misleading|deceiving) (its |the |their |his |her )?(investors|shareholders|owners|holders|the market)|(un)?trustworthy|(cannot|can't|can not) be trusted|incompetent|clueless)\b/i;
/** "Honest" is also a brand, as in "the Honest Company". Followed by another name, it is not a verdict on anyone. */
const BRANDS = /\bHonest(?=\s+\p{Lu})/gu;
/** What a court or a regulator has found is a fact to record, in its words. */
const RULED = /\b([Cc]ourts?|[Jj]udges?|[Tt]ribunals?|[Rr]egulators?|SEBI|SEC|RBI|FCA|FTC|[Ff]ined|[Rr]uled|[Cc]onvicted|[Aa]lleged|[Aa]lleges?)\b/;

/**
 * The checks for one batch of changes. Everything found goes into `errors` and `warnings`.
 * `source` is the document a reconciliation is about: used wherever no other is named.
 */
export function checker(input, board, { today = new Date(), source = '' } = {}) {
  const errors = [];
  const warnings = [];
  const src = checkSources(input.sources, board.sources);
  errors.push(...src.errors);
  warnings.push(...src.warnings);
  const typeOf = new Map([...list(board.sources), ...list(input.sources).filter(Boolean)].map((s) => [s.id, s.type || '']));
  return {
    errors, warnings,
    /** Refuses a part that does not exist, so a misspelt one is never silently left out. */
    parts(names, nothing) {
      for (const k of Object.keys(input)) if (![...names, 'sources'].includes(k)) errors.push(`"${k}" is not something this takes. It takes: ${names.join(', ')} and sources.`);
      if (!names.some((k) => list(input[k]).length)) errors.push(nothing);
    },
    text(v, where, field, min, max, needed = true) {
      const t = str(v);
      if (!t && needed) errors.push(`${where}: "${field}" is missing.`);
      else if (t && t.length < min) errors.push(`${where}: "${field}" is too short. Say it in plain words (${min} characters or more).`);
      else if (t.length > max) errors.push(`${where}: "${field}" is ${t.length} characters; keep it to ${max} or fewer.`);
      for (const w of jargonIn(t)) warnings.push(`${where}: "${w}" in ${field}. Say it in everyday words, or explain it in the same sentence.`);
      return t;
    },
    /** Words the board will repeat as its own: no advice in them, and (where `people` is set) no verdict on the people who run the company. */
    own(t, where, field, people = false) {
      const a = t.match(ADVISES);
      if (a) errors.push(`${where}: "${field}" says what to do or what a share is worth ("${a[0].trim()}"). Record what is happening, or what was said and done. What to do about it is the investor's to decide.`);
      const j = people && !RULED.test(t) && t.replace(BRANDS, '').match(JUDGES);
      if (j) errors.push(`${where}: "${field}" passes judgement on people ("${j[0]}"). Record what they said they would do and what happened. The reader draws the conclusion.`);
      return t;
    },
    /** A month or a day that has already come. */
    day(v, where, field, what) {
      const t = str(v);
      if (!isPeriod(t)) { errors.push(`${where}: "${field}" must be ${what}, as YYYY-MM-DD or YYYY-MM. Got ${JSON.stringify(v)}.`); return ''; }
      if (t > dayOf(today).slice(0, t.length)) { errors.push(`${where}: "${field}" is ${t}, which has not come yet.`); return ''; }
      return t;
    },
    /** The documents something rests on. `news` says what to look for when only news is cited. */
    cited(x, where, what, news) {
      const ids = given(x.source) && list(x.source).length ? list(x.source) : source ? [source] : [];
      if (!ids.length) errors.push(`${where}: "source" is missing: the document ${what}.`);
      for (const s of ids) if (!typeOf.has(s)) errors.push(`${where}: source "${s}" isn't on the board. Add it under "sources" here, or cite one a map already defined.`);
      if (news && ids.length && ids.every((s) => ['news', 'other'].includes(typeOf.get(s)))) warnings.push(`${where}: this rests only on news. ${news}`);
      return ids;
    }
  };
}

/** The next free id in a list: p1, p2 and so on. An id is never used twice, even after something is taken off. */
export const nextId = (items, letter) => { let k = items.length + 1; while (items.some((x) => x.id === `${letter}${k}`)) k++; return `${letter}${k}`; };
export const copy = (v) => JSON.parse(JSON.stringify(v));
