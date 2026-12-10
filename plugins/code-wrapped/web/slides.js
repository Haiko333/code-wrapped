// Slide bodies, part 1: intro → tools. Each receives the scene `s` built by drawSlide (draw.js).

// Big number alone in the frame (no chart): kicker, hero, unit, optional sub line, caption.
function soloSlide(s, { kicker, hero, unit, sub, heroFinal = hero }) {
  const { L } = s;
  drawKicker(s, kicker);
  let y = drawHero(s, [hero], L.soloY, L.soloPx, [heroFinal]);
  if (unit) y = textLine(s, unit, y, L.unitPx);
  if (sub) textLine(s, sub, y + L.unitPx * 0.2, Math.round(L.unitPx * 0.7));
  drawCaption(s, s.captions.slides[s.id]);
}

// Hero + unit at the top, a chart in the visual area below.
function chartSlide(s, { kicker, hero, unit, heroFinal = hero }, drawChart) {
  const { L } = s;
  drawKicker(s, kicker);
  const y = drawHero(s, [hero], L.heroY, L.heroPx, [heroFinal]);
  if (unit) textLine(s, unit, y, L.unitPx);
  drawChart(L.vis);
  drawCaption(s, s.captions.slides[s.id]);
}

// Count-up hero: animated text plus the final text used for sizing.
const counted = (s, value, format) => ({ hero: format(s.count(value)), heroFinal: format(value) });

const topN = (s, list) => list.slice(0, s.format === 'post' ? 4 : 5);

// "N agents · top skill X · top MCP Y", each part only when present; '' when none.
function toolsExtra(s) {
  const { stats, fmt } = s;
  return [
    stats.agents > 0 && label(s, 'label.agents', { n: fmt.int(stats.agents) }),
    stats.skills?.[0] && label(s, 'label.topSkill', { name: clip(stats.skills[0].name) }),
    stats.mcpServers?.[0] && label(s, 'label.topMcp', { name: clip(stats.mcpServers[0].name) }),
  ].filter(Boolean).join(' · ');
}

Object.assign(SLIDE_DRAW, {
  intro(s) {
    const { stats, fmt } = s;
    const cov = stats.coverage || {};
    soloSlide(s, {
      kicker: label(s, 'slide.intro'),
      hero: String(stats.year),
      unit: 'Claude Code Wrapped',
      sub: cov.partial ? label(s, 'label.coverage', { from: fmt.date(cov.from), to: fmt.date(cov.to) }) : '',
    });
  },
  tokens(s) {
    soloSlide(s, { kicker: label(s, 'slide.tokens'), ...counted(s, s.stats.tokens.total, s.fmt.int), unit: label(s, 'unit.tokens') });
  },
  cost(s) {
    const c = s.stats.cost;
    soloSlide(s, {
      kicker: label(s, 'slide.cost'),
      ...counted(s, c.usd, s.fmt.usd),
      unit: label(s, 'label.minimum'),
      sub: `${s.fmt.int(c.sessionsCovered)} / ${s.fmt.int(c.sessionsTotal)} ${label(s, 'unit.sessions')}`,
    });
  },
  code(s) {
    const { stats, fmt } = s;
    soloSlide(s, {
      kicker: label(s, 'slide.code'),
      ...counted(s, stats.lines.added, (n) => `+${fmt.int(n)}`),
      unit: label(s, 'unit.lines'),
      sub: `−${fmt.int(stats.lines.removed)} · ${fmt.int(stats.filesTouched)} ${label(s, 'unit.files')}`,
    });
  },
  projects(s) {
    const { stats, fmt } = s;
    const list = stats.projects;
    const share = stats.tokens.total ? list[0].tokens / stats.tokens.total : 0;
    chartSlide(s, { kicker: label(s, 'slide.projects'), ...counted(s, share, fmt.pct), unit: projectName(s, 0, list[0].name) }, (area) =>
      drawBars(s, topN(s, list).map((p, i) => ({ name: projectName(s, i, p.name), value: p.tokens, text: fmt.big(p.tokens) })), area));
  },
  model(s) {
    const { fmt } = s;
    const list = s.stats.models;
    chartSlide(s, { kicker: label(s, 'slide.model'), ...counted(s, list[0].share, fmt.pct), unit: list[0].name }, (area) =>
      drawBars(s, topN(s, list).map((m) => ({ name: m.name, value: m.share, text: fmt.pct(m.share) })), area));
  },
  tools(s) {
    const { fmt } = s;
    const list = s.stats.tools;
    const extra = toolsExtra(s);
    chartSlide(s, { kicker: label(s, 'slide.tools'), ...counted(s, list[0].count, fmt.int), unit: toolLabel(list[0].name) }, (area) => {
      const px = Math.round(s.L.unitPx * 0.7);
      const barsH = extra ? area.h - px * 1.6 : area.h;
      const items = list.slice(0, s.format === 'post' && extra ? 3 : topN(s, list).length);
      drawBars(s, items.map((x) => ({ name: toolLabel(x.name), value: x.count, text: fmt.big(x.count) })), { y: area.y, h: barsH });
      if (extra) textLine(s, extra, area.y + area.h - px * 1.1, px, { font: CAP_FONT });
    });
  },
});
