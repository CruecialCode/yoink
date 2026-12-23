// Phrases that say nothing about why. Removed before asking whether anything is left.
export const STOCK_PHRASES = [
  'intentional', 'intentionally', 'intended', 'as intended', 'deliberate', 'deliberately', 'on purpose',
  'by design', 'design choice', 'design decision', 'designer choice', 'design call', 'stylistic choice',
  'looks better', 'look better', 'looks nicer', 'looks good', 'looks fine', 'better looking', 'cleaner', 'nicer',
  'not needed', 'no need', 'not necessary', 'unnecessary', 'needless', 'not required',
  'not applicable', 'not relevant', 'irrelevant', 'n/a', 'n.a.', 'na', 'none', 'nothing', 'nil',
  'out of scope', 'out-of-scope', 'outside scope', 'outside the scope', 'not in scope', 'beyond scope',
  'skip', 'skipped', 'later', 'tbd', 'todo', 'fine', 'ok', 'okay', 'whatever', 'same as above', 'see above',
];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const STOCK_RE = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${[...STOCK_PHRASES].sort((a, b) => b.length - a.length).map((p) => escapeRe(p).replace(/\\? /g, '[\\s_-]+')).join('|')})(?![\\p{L}\\p{N}])`,
  'giu',
);

// null when the reason says something; otherwise why it does not.
export function checkReason(text, { requireLetter = false } = {}) {
  if (typeof text !== 'string' || text.trim() === '') return 'no reason given';
  const t = text.trim().replace(/\s+/g, ' ');
  const rest = t.replace(STOCK_RE, ' ').replace(/\b(?:a|the|this|it|is|was|here|for|now|at|all|that|way|so|by|and|choice)\b/gi, '');
  if (!(requireLetter ? /\p{L}/u : /[\p{L}\p{N}]/u).test(rest)) return `"${t.length > 80 ? t.slice(0, 79) + '…' : t}" is a stock phrase. Give the specific reason.`;
  return null;
}
