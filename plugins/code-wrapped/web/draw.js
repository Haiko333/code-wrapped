// Canvas primitives + drawSlide. Everything is drawn in logical units (1080 wide) and is a pure
// function of its arguments: no Math.random, no clock. Slide bodies live in slides.js / slides-2.js.
const NUM_FONT = "400 'Archivo Black', 'Arial Black', sans-serif";
const CAP_FONT = "800 Figtree, system-ui, sans-serif";
const SHADOW = '#14101f';
const BUBBLE_INK = '#14101f';
const COUNT_DELAY = 0.15;
const COUNT_DUR = 1.3;
const BUBBLE_DELAY = 0.45;
const SLIDE_DRAW = {}; // filled by slides.js and slides-2.js

const LAYOUTS = {
  story: {
    W: 1080, H: 1920, M: 72, top: 170, kickerPx: 64, heroY: 300, heroPx: 290, soloY: 600, soloPx: 340,
    unitPx: 64, vis: { y: 880, h: 540 }, capX: 150, capW: 840, capBottom: 1800, capPx: 50, capLines: 4,
    blobs: [[960, 1290, 470], [110, 1760, 300]], grid: { y: 300, h: 1110, cols: 2 },
  },
  post: {
    W: 1080, H: 1080, M: 72, top: 80, kickerPx: 52, heroY: 160, heroPx: 200, soloY: 240, soloPx: 250,
    unitPx: 48, vis: { y: 530, h: 240 }, capX: 150, capW: 840, capBottom: 1012, capPx: 38, capLines: 3,
    blobs: [[960, 640, 330], [110, 1010, 200]], grid: { y: 160, h: 610, cols: 4 },
  },
};

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const easeOut = (p) => 1 - (1 - clamp01(p)) ** 3;
// progress of an animation starting at `delay` lasting `dur` seconds, eased
const prog = (t, delay, dur) => easeOut((t - delay) / dur);

function setFont(ctx, font, px) {
  const i = font.indexOf(' ');
  ctx.font = `${font.slice(0, i)} ${px}px ${font.slice(i + 1)}`;
}

// Largest size <= maxPx at which `text` fits in maxW (sets ctx.font to it).
function fitText(ctx, text, maxW, maxPx, font) {
  setFont(ctx, font, maxPx);
  const w = ctx.measureText(text).width;
  const px = w > maxW ? Math.max(8, Math.floor((maxPx * maxW) / w)) : maxPx;
  setFont(ctx, font, px);
  return px;
}

// p = normalized progress (1 = done). Returns the final value exactly once p >= 1.
function countUp(value, p) {
  return p >= 1 ? value : value * easeOut(p);
}

// Splits a token wider than maxW by characters, so a long URL cannot overflow the bubble.
function hardWrap(ctx, word, maxW) {
  const parts = [];
  let cur = '';
  for (const ch of word) {
    if (cur && ctx.measureText(cur + ch).width > maxW) {
      parts.push(cur);
      cur = ch;
    } else cur += ch;
  }
  return cur ? [...parts, cur] : parts;
}

function wrapLines(ctx, text, maxW) {
  const lines = [];
  let cur = '';
  const words = String(text).split(/\s+/).filter(Boolean)
    .flatMap((w) => (ctx.measureText(w).width > maxW ? hardWrap(ctx, w, maxW) : [w]));
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && ctx.measureText(next).width > maxW) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  return cur ? [...lines, cur] : lines;
}

function formats(lang) {
  const nf = (o) => new Intl.NumberFormat(lang, o);
  const int = nf({ maximumFractionDigits: 0 });
  const compact = nf({ notation: 'compact', maximumFractionDigits: 1 });
  const usd = nf({ style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 });
  const pct = nf({ style: 'percent', maximumFractionDigits: 0 });
  const dec = nf({ maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return {
    int: (n) => int.format(Math.round(n || 0)),
    big: (n) => ((n || 0) >= 1e6 ? compact.format(n) : int.format(Math.round(n || 0))),
    usd: (n) => usd.format(n || 0),
    pct: (x) => pct.format(x || 0),
    ratio: (x) => `×${dec.format(x || 0)}`,
    date: (iso) => (iso ? date.format(new Date(`${iso}T00:00:00Z`)) : ''),
  };
}

const capFirst = (str) => str.charAt(0).toLocaleUpperCase() + str.slice(1);
const paletteFor = (id) => PALETTES.find((p) => p.id === id) || PALETTES[0];
const label = (s, key, vars = {}) => (s.labels[key] || key).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
const projectName = (s, i, name) => (s.publicMode ? label(s, 'label.project', { letter: String.fromCharCode(65 + i) }) : name);
const MAX_NAME = 28; // same clip as i18n.mjs toolName
const clip = (str) => (str.length > MAX_NAME ? `${str.slice(0, MAX_NAME - 1)}…` : str);
// mcp__server__tool -> "tool (server)", clipped
const toolLabel = (name = '') => {
  const m = /^mcp__(.+?)__(.+)$/.exec(name);
  return clip(m ? `${m[2]} (${m[1]})` : name);
};

function drawBackground(s) {
  const { ctx, L, pal, motionT: mt } = s;
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, L.W, L.H);
  const seed = PALETTES.indexOf(pal);
  const flip = seed % 2 ? -1 : 1;
  [pal.blobA, pal.blobB].forEach((color, i) => {
    const [bx, by, r] = L.blobs[i];
    const x = (flip > 0 ? bx : L.W - bx) + Math.sin(mt * 0.45 + seed + i * 2) * 46;
    const y = by + Math.cos(mt * 0.37 + seed * 1.7 + i) * 56;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r * (1 + Math.sin(mt * 0.6 + i) * 0.04), 0, Math.PI * 2);
    ctx.fill();
  });
}

// One line of text, fitted to the safe width. Returns the y below it.
function textLine(s, text, y, maxPx, opts = {}) {
  const { ctx, L } = s;
  const x = opts.x ?? L.M;
  const px = fitText(ctx, text, opts.maxW ?? L.W - x - L.M, maxPx, opts.font || NUM_FONT);
  ctx.fillStyle = opts.color || s.pal.ink;
  ctx.textAlign = opts.align || 'left';
  ctx.fillText(text, opts.align === 'right' ? x + (opts.maxW ?? 0) : x, y);
  ctx.textAlign = 'left';
  return y + px * 1.18;
}

function drawKicker(s, text) {
  return textLine(s, text.toLocaleUpperCase(s.lang), s.L.top, s.L.kickerPx);
}

// Huge poster text with a hard offset shadow. `lines` = 1 or 2 strings; `fitLines` = what to size for
// (the final value during a count-up, so the size does not jump). Returns the y below it.
function drawHero(s, lines, y, maxPx, fitLines = lines) {
  const { ctx, L, pal } = s;
  const maxW = L.W - 2 * L.M - maxPx * 0.06;
  const px = Math.min(...fitLines.map((ln) => fitText(ctx, ln, maxW, maxPx, NUM_FONT)));
  setFont(ctx, NUM_FONT, px);
  const off = Math.max(4, Math.round(px * 0.05));
  lines.forEach((ln, i) => {
    const ly = y + i * px * 0.95;
    ctx.fillStyle = SHADOW;
    ctx.fillText(ln, L.M + off, ly + off);
    ctx.fillStyle = pal.accent;
    ctx.fillText(ln, L.M, ly);
  });
  return y + lines.length * px * 0.95 + off + px * 0.08;
}

function bubbleLayout(ctx, text, L) {
  const pad = Math.round(L.capPx * 0.72);
  for (let px = L.capPx; ; px -= 3) {
    setFont(ctx, CAP_FONT, px);
    const lines = wrapLines(ctx, text, L.capW - 2 * pad);
    if (lines.length <= L.capLines || px <= 24) return { px, lines, pad };
  }
}

// White rotated bubble anchored at the bottom of the frame. Pops in with ease-out.
function drawCaption(s, text) {
  if (!text) return;
  const { ctx, L } = s;
  const { px, lines, pad } = bubbleLayout(ctx, text, L);
  const lh = Math.round(px * 1.24);
  const h = lines.length * lh + 2 * pad - (lh - px);
  const cx = L.capX + L.capW / 2;
  const cy = L.capBottom - h / 2;
  const p = prog(s.t, BUBBLE_DELAY, 0.35);
  ctx.save();
  ctx.globalAlpha = p;
  ctx.translate(cx, cy);
  ctx.rotate((-3 * Math.PI) / 180);
  ctx.scale(0.9 + 0.1 * p, 0.9 + 0.1 * p);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(-L.capW / 2, -h / 2, L.capW, h, 28);
  ctx.fill();
  ctx.fillStyle = BUBBLE_INK;
  ctx.textBaseline = 'top';
  lines.forEach((ln, i) => ctx.fillText(ln, -L.capW / 2 + pad, -h / 2 + pad + i * lh));
  ctx.restore();
}

// Horizontal bars: name + value above each bar. items = [{ name, value, text }]
function drawBars(s, items, area) {
  const { ctx, L, pal, t } = s;
  const max = Math.max(...items.map((it) => it.value), 1);
  const rowH = area.h / items.length;
  const px = Math.min(42, Math.round(rowH * 0.42));
  const barH = Math.max(8, Math.round(rowH * 0.24));
  const w = L.W - 2 * L.M;
  items.forEach((it, i) => {
    const y = area.y + i * rowH;
    setFont(ctx, CAP_FONT, px);
    const valW = ctx.measureText(it.text).width;
    textLine(s, it.name, y, px, { font: CAP_FONT, maxW: w - valW - 24 });
    textLine(s, it.text, y, px, { font: CAP_FONT, maxW: w, align: 'right' });
    const by = y + px * 1.2;
    ctx.fillStyle = pal.ink;
    ctx.globalAlpha = 0.18;
    ctx.beginPath();
    ctx.roundRect(L.M, by, w, barH, barH / 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = i === 0 ? pal.accent : pal.ink;
    ctx.beginPath();
    ctx.roundRect(L.M, by, Math.max(barH, (w * it.value * prog(t, 0.3 + i * 0.08, 0.8)) / max), barH, barH / 2);
    ctx.fill();
  });
}

function drawSlide(ctx, slideId, t, format, opts = {}) {
  const W = window.WRAPPED;
  const reduced = !!opts.reducedMotion;
  const time = Number.isFinite(t) ? Math.max(0, t) : 0;
  const lang = opts.lang || W.stats.lang || 'en';
  const s = {
    ctx, id: slideId, format, lang, stats: W.stats, labels: W.labels, captions: W.captions,
    L: LAYOUTS[format] || LAYOUTS.story, pal: paletteFor(slideId),
    t: reduced || t === Infinity ? Infinity : time, motionT: reduced ? 0 : time,
    publicMode: !!opts.publicMode, fmt: formats(lang),
  };
  s.count = (value) => countUp(value, (s.t - COUNT_DELAY) / COUNT_DUR);
  ctx.save();
  ctx.textBaseline = 'top';
  drawBackground(s);
  (SLIDE_DRAW[slideId] || SLIDE_DRAW.intro)(s);
  ctx.restore();
}
