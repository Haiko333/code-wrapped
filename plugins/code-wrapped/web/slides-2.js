// Slide bodies, part 2: rhythm → recap.
const DAY_MS = 864e5;
const VERSUS_ROWS = [
  ['unit.tokens', (x) => x.tokens?.total], ['unit.sessions', (x) => x.sessions], ['label.activeDays', (x) => x.activeDays],
  ['slide.streak', (x) => x.streak?.days], ['unit.lines', (x) => x.lines?.added], ['unit.prompts', (x) => x.prompts?.count],
];
const COVERAGE_GAP_DAYS = 30;

function yearDays(year) {
  const start = Date.UTC(year, 0, 1);
  const days = [];
  for (let d = start; new Date(d).getUTCFullYear() === year; d += DAY_MS) days.push(new Date(d).toISOString().slice(0, 10));
  return { days, offset: (new Date(start).getUTCDay() + 6) % 7 }; // rows start on Monday
}

// 53×7 grid of the year, revealed left to right. Returns the y below it.
function drawHeatmap(s, area) {
  const { ctx, L, pal, stats } = s;
  const map = stats.heatmap || {};
  const { days, offset } = yearDays(stats.year);
  const cols = Math.ceil((days.length + offset) / 7);
  const cell = (L.W - 2 * L.M) / cols;
  const gap = Math.max(2, cell * 0.18);
  const max = Math.max(1, ...Object.values(map));
  const reveal = prog(s.t, 0.3, 1) * cols;
  days.forEach((key, d) => {
    const col = Math.floor((d + offset) / 7);
    if (col > reveal) return;
    const v = map[key] || 0;
    ctx.fillStyle = v ? pal.accent : pal.ink;
    ctx.globalAlpha = v ? 0.35 + 0.65 * Math.sqrt(v / max) : 0.14;
    ctx.fillRect(L.M + col * cell, area.y + ((d + offset) % 7) * cell, cell - gap, cell - gap);
  });
  ctx.globalAlpha = 1;
  return area.y + 7 * cell;
}

// 24 hour bars, peak in accent, a few hour labels underneath.
function drawHours(s, y, bottom) {
  const { ctx, L, pal, stats } = s;
  const hours = stats.rhythm.byHour;
  const px = s.format === 'post' ? 26 : 36;
  const h = bottom - y - px * 1.3;
  const w = (L.W - 2 * L.M) / 24;
  const max = Math.max(1, ...hours);
  hours.forEach((v, i) => {
    const bh = Math.max(4, (h * v * prog(s.t, 0.5 + i * 0.02, 0.6)) / max);
    ctx.fillStyle = i === stats.rhythm.peakHour ? pal.accent : pal.ink;
    ctx.globalAlpha = i === stats.rhythm.peakHour ? 1 : 0.55;
    ctx.fillRect(L.M + i * w + 2, y + h - bh, w - 4, bh);
  });
  ctx.globalAlpha = 1;
  [0, 6, 12, 18].forEach((hr) => textLine(s, label(s, 'unit.hour', { h: hr }), y + h + px * 0.25, px, { font: CAP_FONT, x: L.M + hr * w, maxW: w * 5 }));
}

// Up to 3 lines, choosing the breaks that make the longest line shortest, so long persona names stay big.
function splitName(name) {
  const words = name.split(' ');
  const n = Math.min(3, words.length, Math.ceil(name.length / 12));
  const join = (from, to) => words.slice(from, to).join(' ');
  let best = [name];
  const score = (lines) => Math.max(...lines.map((l) => l.length));
  for (let i = 1; i < words.length && n > 1; i++) {
    if (n === 2) best = [best, [join(0, i), join(i)]].sort((a, b) => score(a) - score(b))[0];
    for (let j = i + 1; n === 3 && j < words.length; j++) {
      best = [best, [join(0, i), join(i, j), join(j)]].sort((a, b) => score(a) - score(b))[0];
    }
  }
  return best;
}

function drawArrow(ctx, x, y, size, up) {
  ctx.beginPath();
  ctx.moveTo(x, up ? y + size : y);
  ctx.lineTo(x + size, up ? y + size : y);
  ctx.lineTo(x + size / 2, up ? y : y + size);
  ctx.fill();
}

function drawVersus(s, area) {
  const { ctx, L, pal, stats, fmt } = s;
  const prev = stats.previous || {};
  const rows = VERSUS_ROWS.map(([key, get]) => ({ key, now: get(stats), before: get(prev) }))
    .filter((r) => r.now > 0).slice(0, s.format === 'post' ? 4 : 6);
  const [a, b] = [stats.coverage?.days, prev.coverage?.days];
  const note = Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) > COVERAGE_GAP_DAYS ? label(s, 'label.coverageDiff', { a, b }) : '';
  const notePx = s.format === 'post' ? 26 : 34;
  const rowH = (area.h - (note ? notePx * 1.6 : 0)) / Math.max(1, rows.length);
  const px = Math.min(44, Math.round(rowH * 0.5));
  const w = L.W - 2 * L.M;
  rows.forEach((r, i) => {
    const y = area.y + i * rowH;
    ctx.globalAlpha = prog(s.t, 0.3 + i * 0.08, 0.4);
    textLine(s, capFirst(label(s, r.key)), y, px, { font: CAP_FONT, maxW: w * 0.42 });
    textLine(s, fmt.big(r.now), y, px, { x: L.M + w * 0.45, maxW: w * 0.27 });
    if (!(r.before > 0)) return; // no previous value: no arrow, no ratio
    const up = r.now >= r.before;
    ctx.fillStyle = up ? pal.accent : pal.ink;
    drawArrow(ctx, L.M + w * 0.74, y + px * 0.1, px * 0.8, up);
    textLine(s, fmt.ratio(r.now / r.before), y, px, { x: L.M + w * 0.8, maxW: w * 0.2, align: 'right' });
  });
  ctx.globalAlpha = 1;
  if (note) textLine(s, note, area.y + area.h - notePx * 1.2, notePx, { font: CAP_FONT });
}

function recapCells(s) {
  const { stats: st, fmt } = s;
  const days = `${label(s, 'slide.streak')} (${label(s, 'unit.days')})`;
  return [
    [fmt.big(st.tokens.total), label(s, 'unit.tokens')],
    [fmt.int(st.sessions), label(s, 'unit.sessions')],
    [fmt.int(st.activeDays), label(s, 'label.activeDays')],
    [fmt.int(st.streak?.days), days],
    st.lines && [`+${fmt.big(st.lines.added)}`, label(s, 'unit.lines')],
    st.prompts?.count && [fmt.int(st.prompts.count), label(s, 'unit.prompts')],
    st.cost && [fmt.usd(st.cost.usd), label(s, 'slide.cost')],
    [s.captions.persona.name, label(s, 'slide.persona')],
  ].filter(Boolean).map(([value, name]) => [value, capFirst(name)]);
}

function drawRecapCell(s, [value, name], x, y, w, h, i) {
  const { ctx } = s;
  const p = prog(s.t, 0.15 + i * 0.06, 0.4);
  const pad = Math.round(Math.min(w, h) * 0.12);
  ctx.save();
  ctx.globalAlpha = p;
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(((i % 2 ? 1.2 : -1.5) * Math.PI) / 180);
  ctx.scale(0.9 + 0.1 * p, 0.9 + 0.1 * p);
  ctx.translate(-w / 2, -h / 2);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 24);
  ctx.fill();
  ctx.fillStyle = BUBBLE_INK;
  const labelPx = fitText(ctx, name, w - 2 * pad, Math.min(40, Math.round(h * 0.15)), CAP_FONT);
  const numPx = fitText(ctx, value, w - 2 * pad, Math.round(h * 0.42), NUM_FONT);
  const top = (h - numPx * 1.1 - labelPx) / 2; // centre the block vertically
  ctx.fillText(value, pad, top);
  setFont(ctx, CAP_FONT, labelPx);
  ctx.fillText(name, pad, top + numPx * 1.1);
  ctx.restore();
}

Object.assign(SLIDE_DRAW, {
  rhythm(s) {
    const r = s.stats.rhythm;
    chartSlide(s, {
      kicker: label(s, 'slide.rhythm'),
      hero: label(s, 'unit.hour', { h: r.peakHour }),
      unit: `${label(s, 'label.peak')} · ${label(s, `weekday.${r.favWeekday}`)}`,
    }, (area) => {
      const y = drawHeatmap(s, area);
      drawHours(s, y + (s.format === 'post' ? 20 : 56), area.y + area.h);
    });
  },
  streak(s) {
    const st = s.stats.streak;
    soloSlide(s, {
      kicker: label(s, 'slide.streak'),
      ...counted(s, st.days, s.fmt.int),
      unit: label(s, 'unit.days'),
      sub: st.from ? `${s.fmt.date(st.from)} – ${s.fmt.date(st.to)}` : '',
    });
  },
  persona(s) {
    const { L, captions } = s;
    drawKicker(s, label(s, 'slide.persona'));
    drawHero(s, splitName(captions.persona.name.toLocaleUpperCase(s.lang)), L.soloY, L.soloPx * 0.8);
    drawCaption(s, captions.persona.description);
  },
  prompts(s) {
    const { fmt, stats } = s;
    const p = stats.prompts;
    const quote = s.lang === 'fr' ? (w) => `« ${w} »` : (w) => `“${w}”`;
    chartSlide(s, { kicker: label(s, 'slide.prompts'), ...counted(s, p.count, fmt.int), unit: label(s, 'unit.prompts') }, (area) => {
      let y = area.y;
      const sep = s.lang === 'fr' ? ' : ' : ': ';
      if (!s.publicMode && p.favWord) y = textLine(s, `${label(s, 'label.favWord')}${sep}${quote(p.favWord)}`, y, s.L.unitPx * 0.75, { font: CAP_FONT }) + 16;
      const slash = (p.topSlash || []).slice(0, 3);
      if (slash.length) drawBars(s, slash.map((x) => ({ name: `/${String(x.name).replace(/^\/+/, '')}`, value: x.count, text: fmt.int(x.count) })), { y, h: area.y + area.h - y });
    });
  },
  versus(s) {
    const { stats, fmt } = s;
    const prevTotal = stats.previous?.tokens?.total;
    chartSlide(s, {
      kicker: label(s, 'slide.versus'),
      ...(prevTotal > 0 ? counted(s, stats.tokens.total / prevTotal, fmt.ratio) : { hero: '' }),
      unit: label(s, 'unit.tokens'),
    }, (area) => drawVersus(s, area));
  },
  recap(s) {
    const { L, format } = s;
    drawKicker(s, `${label(s, 'slide.recap')} ${s.stats.year}`);
    const cells = recapCells(s);
    const cols = format === 'post' ? (cells.length > 6 ? 4 : 3) : L.grid.cols;
    const rows = Math.ceil(cells.length / cols);
    const gap = 24;
    const w = (L.W - 2 * L.M - (cols - 1) * gap) / cols;
    const h = (L.grid.h - (rows - 1) * gap) / rows;
    cells.forEach((c, i) => drawRecapCell(s, c, L.M + (i % cols) * (w + gap), L.grid.y + Math.floor(i / cols) * (h + gap), w, h, i));
    drawCaption(s, s.captions.slides.recap);
  },
});
