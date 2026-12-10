import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LABELS, PERSONAS, CAPTIONS } from '../plugins/claude-wrapped/scripts/lib/i18n-texts.mjs';
import { SLIDE_IDS, visibleSlides, defaultCaption, personaText, equivalence, t } from '../plugins/claude-wrapped/scripts/lib/i18n.mjs';
import { renderPage } from '../plugins/claude-wrapped/scripts/lib/render.mjs';
import { demoStats } from '../plugins/claude-wrapped/scripts/lib/demo.mjs';

const wrapped = (html) => JSON.parse(/window\.WRAPPED = (.*?);\n/s.exec(html)[1]);
const keys = (o) => Object.keys(o).sort();

test('every i18n key exists in fr and en', () => {
  assert.deepEqual(keys(LABELS.fr), keys(LABELS.en));
  assert.deepEqual(keys(PERSONAS.fr), keys(PERSONAS.en));
  assert.deepEqual(keys(CAPTIONS.fr), keys(CAPTIONS.en));
  assert.deepEqual(keys(CAPTIONS.en), keys(Object.fromEntries(SLIDE_IDS.map((i) => [i, 1]))));
  for (const lang of ['fr', 'en']) assert.equal(Object.keys(PERSONAS[lang]).length, 7);
});

test('default captions are short and never leak project names', () => {
  const stats = demoStats(2026, 'en');
  const names = stats.projects.map((p) => p.name);
  for (const lang of ['fr', 'en']) {
    for (const id of SLIDE_IDS) {
      const c = defaultCaption(lang, id, stats);
      assert.ok(c.length > 0 && c.length <= 90, `${lang}/${id}: ${c.length} chars`);
      assert.ok(!/undefined|NaN/.test(c), `${lang}/${id}: ${c}`);
      for (const n of names) assert.ok(!c.includes(n));
    }
  }
});

test('t substitutes variables and equivalence mentions the book', () => {
  assert.equal(t('fr', 'unit.hour', { h: 3 }), '3 h');
  assert.match(equivalence('en', 7_800_000), /War and Peace.*10/);
  assert.equal(personaText('fr', 'unknown').name, personaText('fr', 'balanced').name);
});

test('visibleSlides drops versus without previous and cost when null', () => {
  const stats = { ...demoStats(2026, 'en'), previous: null, cost: null };
  const slides = visibleSlides(stats);
  assert.ok(!slides.includes('versus') && !slides.includes('cost'));
  assert.ok(slides.includes('code') && slides.includes('prompts'));
  assert.ok(!visibleSlides({ ...stats, lines: null, prompts: { count: 0 } }).some((s) => s === 'code' || s === 'prompts'));
  assert.equal(visibleSlides(demoStats(2026, 'en')).length, SLIDE_IDS.length);
});

test('render falls back per missing caption key', () => {
  const stats = demoStats(2026, 'en');
  const html = renderPage(stats, { slides: { tokens: 'custom!', cost: '  ', intro: 5 } }, { lang: 'en' });
  const w = wrapped(html);
  assert.equal(w.captions.slides.tokens, 'custom!');
  assert.equal(w.captions.slides.cost, defaultCaption('en', 'cost', stats));
  assert.equal(w.captions.slides.intro, defaultCaption('en', 'intro', stats));
  assert.deepEqual(w.captions.persona, personaText('en', stats.persona));
  assert.deepEqual(w.slides, visibleSlides(stats));
});

test('persona caption needs both name and description', () => {
  const stats = demoStats(2026, 'fr');
  const half = wrapped(renderPage(stats, { persona: { name: 'X' } }, { lang: 'fr' }));
  assert.deepEqual(half.captions.persona, personaText('fr', stats.persona));
  const full = wrapped(renderPage(stats, { persona: { name: 'X', description: 'Y' } }, { lang: 'fr' }));
  assert.deepEqual(full.captions.persona, { name: 'X', description: 'Y' });
});

test('render ignores invalid captions.json', () => {
  const stats = demoStats(2026, 'en');
  for (const bad of [null, 'oops', 42, [], { slides: 'x' }, { slides: null, persona: 7 }]) {
    const w = wrapped(renderPage(stats, bad, { lang: 'en' }));
    assert.equal(w.captions.slides.tokens, defaultCaption('en', 'tokens', stats));
  }
});

test('page is self-contained', () => {
  const html = renderPage(demoStats(2026, 'fr'), null, { lang: 'fr' });
  assert.ok(!/(src|href)\s*=\s*["']?https?:\/\//i.test(html));
  assert.match(html, /@font-face/);
  assert.match(html, /data:font\/woff2;base64,/);
  assert.match(html, /<canvas id="stage"/);
  assert.ok(!html.includes('/*__'), 'all slots replaced');
});

test('script-closing sequences in captions are escaped', () => {
  const html = renderPage(demoStats(2026, 'en'), { slides: { tokens: '</script><b>' } }, { lang: 'en' });
  assert.ok(!html.includes('</script><b>'));
  assert.equal(wrapped(html).captions.slides.tokens, '</script><b>');
});
