// Small numbers as words, and lists the way a person would say them. Shared by everything that
// writes a sentence on the board.
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
export const word = (n) => (n >= 0 && n < 10 ? WORDS[n] : String(n));
/** "two new links", "one box": small numbers as words. */
export const count = (n, one, many = `${one}s`) => `${word(n)} ${n === 1 ? one : many}`;
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const joinAnd = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
