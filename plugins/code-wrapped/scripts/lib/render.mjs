import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultCaption, personaText, visibleSlides, labelsFor } from './i18n.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRIPTS = ['palettes.js', 'draw.js', 'slides.js', 'slides-2.js', 'player.js', 'export.js']; // missing files are skipped
const FONTS = [
  ['Archivo Black', 400, 'archivo-black-latin-400-normal.woff2'],
  ['Figtree', 400, 'figtree-latin-400-normal.woff2'],
  ['Figtree', 800, 'figtree-latin-800-normal.woff2'],
];

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function fontCss() {
  return FONTS.map(([family, weight, file]) => {
    const b64 = fs.readFileSync(path.join(ROOT, 'fonts', file)).toString('base64');
    return `@font-face{font-family:'${family}';font-weight:${weight};font-style:normal;font-display:block;src:url(data:font/woff2;base64,${b64}) format('woff2')}`;
  }).join('\n');
}

function scriptsJs() {
  return SCRIPTS.map((f) => path.join('web', f))
    .filter((f) => fs.existsSync(path.join(ROOT, f)))
    .map(read)
    .join('\n;\n');
}

export function mergeCaptions(stats, captions, lang) {
  const given = isObject(captions) ? captions : {};
  const slides = isObject(given.slides) ? given.slides : {};
  const persona = isObject(given.persona) ? given.persona : {};
  return {
    slides: Object.fromEntries(visibleSlides(stats).map((id) => [id, isText(slides[id]) ? slides[id] : defaultCaption(lang, id, stats)])),
    persona: isText(persona.name) && isText(persona.description)
      ? { name: persona.name, description: persona.description }
      : personaText(lang, stats.persona),
  };
}

export function renderPage(stats, captions, opts = {}) {
  const lang = opts.lang === 'fr' ? 'fr' : 'en';
  const year = Number.isInteger(+stats.year) ? Math.min(2100, Math.max(2000, Math.trunc(+stats.year))) : new Date().getFullYear();
  const data = { stats, captions: mergeCaptions(stats, captions, lang), labels: labelsFor(lang), slides: visibleSlides(stats) };
  const json = JSON.stringify(data).replace(/</g, '\\u003c'); // no </script in the page
  const parts = {
    __LANG__: lang,
    __TITLE__: labelsFor(lang)['page.title'].replace('{year}', year),
    '/*__FONTS__*/': fontCss(),
    '/*__DATA__*/': `window.WRAPPED = ${json};\n`,
    '/*__SCRIPTS__*/': scriptsJs(),
  };
  return read('web/template.html').replace(/__LANG__|__TITLE__|\/\*__(?:FONTS|DATA|SCRIPTS)__\*\//g, (m) => parts[m]);
}
