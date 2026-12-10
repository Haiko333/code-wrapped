import { LABELS, PERSONAS, CAPTIONS } from './i18n-texts.mjs';

export const SLIDE_IDS = ['intro', 'tokens', 'cost', 'code', 'projects', 'model', 'tools', 'rhythm', 'streak', 'persona', 'prompts', 'versus', 'recap'];
const WAR_AND_PEACE_TOKENS = 780_000; // shortcut: rough constant, refine if someone complains
const norm = (lang) => (lang === 'fr' ? 'fr' : 'en');

export function t(lang, key, vars = {}) {
  const raw = LABELS[norm(lang)][key] ?? LABELS.en[key] ?? key;
  return raw.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

export const labelsFor = (lang) => ({ ...LABELS[norm(lang)] });

export function personaText(lang, id) {
  const table = PERSONAS[norm(lang)];
  return table[id] ?? table.balanced;
}

export function equivalence(lang, tokens) {
  const n = new Intl.NumberFormat(norm(lang), { notation: 'compact', maximumFractionDigits: 1 }).format(tokens / WAR_AND_PEACE_TOKENS);
  const book = t(lang, 'equiv.book');
  return norm(lang) === 'fr' ? `Soit ${n} fois ${book}.` : `That's ${book}, ${n} times over.`;
}

function formatters(lang, stats) {
  const compact = new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 });
  const plain = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
  const dec = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  return {
    big: (n) => compact.format(n ?? 0),
    int: (n) => plain.format(n ?? 0),
    pct: (x) => `${plain.format((x || 0) * 100)}${lang === 'fr' ? ' %' : '%'}`,
    hour: (h) => t(lang, 'unit.hour', { h }),
    ratio: (a, b) => `×${dec.format(b ? a / b : 0)}`,
    equiv: (n) => equivalence(lang, n),
    persona: personaText(lang, stats.persona),
  };
}

export function defaultCaption(lang, slideId, stats) {
  const l = norm(lang);
  return CAPTIONS[l][slideId](stats, formatters(l, stats));
}

export function visibleSlides(stats) {
  const hidden = new Set();
  if (!stats.cost) hidden.add('cost');
  if (!stats.lines) hidden.add('code');
  if (!stats.previous) hidden.add('versus');
  if (!stats.prompts?.count) hidden.add('prompts');
  return SLIDE_IDS.filter((id) => !hidden.has(id));
}
