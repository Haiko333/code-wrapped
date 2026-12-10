import path from 'node:path';
import { pickPersona } from './persona.mjs';

const TOP_PROJECTS = 5;
const TOP_LIST = 10;
const NIGHT_END_HOUR = 4; // hours 0..4 count as night
const PARTIAL_AFTER_DAY = 7; // logs starting after Jan 7 = partial year
const FAV_WORD_MIN_PROMPTS = 3;
const FAV_WORD_MIN_LEN = 5;
const MCP_RE = /^mcp__(.+?)__/;
const WORD_RE = /\p{L}+/gu;
const STOPWORDS = new Set((
  'about would there which pourquoi comment faire alors est-ce quand avoir cette votre notre aussi toujours encore ' +
  'maintenant please could should their these those where while after before because fichier file files ' +
  'again being cannot other through really thing things using still doing think though dans pour avec sans sont ' +
  'plus vous nous elle elles leur leurs mais donc ainsi depuis entre très tout tous toute toutes faut peut ' +
  'être fait faites voir veux voudrais peux pouvez merci'
).split(/\s+/));

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayNum = (key) => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const argmax = (arr) => arr.indexOf(Math.max(...arr));
const total = (r) => r.input + r.output + r.cacheWrite + r.cacheRead;
const bump = (map, k, n = 1) => map.set(k, (map.get(k) ?? 0) + n);
const topCounts = (map, n = TOP_LIST) =>
  [...map].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, n);

function longestStreak(days) {
  let best = { days: 0, from: null, to: null };
  let start = 0;
  for (let i = 1; i <= days.length; i++) {
    if (i < days.length && dayNum(days[i]) - dayNum(days[i - 1]) === 1) continue;
    const len = i - start;
    if (len > best.days) best = { days: len, from: days[start], to: days[i - 1] };
    start = i;
  }
  return best;
}

function favWord(prompts) {
  const freq = new Map();
  const docs = new Map();
  for (const p of prompts) {
    const words = p.text.toLowerCase().match(WORD_RE) ?? [];
    for (const w of words) {
      if (w.length < FAV_WORD_MIN_LEN || STOPWORDS.has(w)) continue;
      bump(freq, w);
    }
    for (const w of new Set(words)) bump(docs, w);
  }
  let best = null;
  for (const [w, n] of freq) {
    if (docs.get(w) < FAV_WORD_MIN_PROMPTS) continue;
    if (!best || n > freq.get(best)) best = w;
  }
  return best;
}

export function computeStats(records, { year, lang, now }) {
  const usage = records.filter((r) => r.kind === 'usage');
  const prompts = records.filter((r) => r.kind === 'prompt');
  const costs = records.filter((r) => r.kind === 'cost');

  const tokens = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, thinking: 0, total: 0 };
  const byHour = Array(24).fill(0);
  const byWeekday = Array(7).fill(0);
  const heatmap = {};
  const sessions = new Set();
  const files = new Set();
  const projects = new Map();
  const models = new Map();
  const tools = new Map();
  const skills = new Map();
  const mcp = new Map();
  let agents = 0;
  let webSearches = 0;
  let night = 0;

  for (const r of usage) {
    for (const k of ['input', 'output', 'cacheWrite', 'cacheRead', 'thinking']) tokens[k] += r[k];
    const t = total(r);
    tokens.total += t;
    const hour = r.ts.getHours();
    byHour[hour]++;
    byWeekday[(r.ts.getDay() + 6) % 7]++;
    if (hour <= NIGHT_END_HOUR) night++;
    const day = dayKey(r.ts);
    heatmap[day] = (heatmap[day] ?? 0) + t;
    sessions.add(r.sessionId);
    r.files.forEach((f) => files.add(f));
    if (r.model) bump(models, r.model, t);
    if (r.cwd) {
      const name = path.basename(r.cwd);
      const p = projects.get(name) ?? { name, tokens: 0, sessions: new Set() };
      p.tokens += t;
      p.sessions.add(r.sessionId);
      projects.set(name, p);
    }
    const servers = new Set(r.tools.map((n) => MCP_RE.exec(n)?.[1]).filter(Boolean));
    if (r.mcpServer) servers.add(r.mcpServer);
    servers.forEach((s) => bump(mcp, s));
    if (r.skill) bump(skills, r.skill);
    for (const name of r.tools) {
      bump(tools, name);
      if (name === 'Agent' || name === 'Task') agents++;
      if (name === 'WebSearch') webSearches++;
    }
  }

  const days = Object.keys(heatmap).sort();
  const first = days[0] ?? null;
  const last = days.at(-1) ?? null;
  const costSessions = new Set(costs.map((c) => c.sessionId));

  const stats = {
    schema: 1,
    year,
    lang,
    generatedAt: (now ?? new Date()).toISOString(),
    coverage: first && {
      from: first,
      to: last,
      days: dayNum(last) - dayNum(first) + 1,
      partial: first > `${year}-01-${pad(PARTIAL_AFTER_DAY)}`,
    },
    activeDays: days.length,
    sessions: sessions.size,
    tokens,
    cost: costs.length
      ? { usd: costs.reduce((a, c) => a + c.usd, 0), sessionsCovered: costSessions.size, sessionsTotal: sessions.size }
      : null,
    lines: costs.length
      ? { added: costs.reduce((a, c) => a + c.linesAdded, 0), removed: costs.reduce((a, c) => a + c.linesRemoved, 0) }
      : null,
    filesTouched: files.size,
    projects: [...projects.values()]
      .map((p) => ({ name: p.name, tokens: p.tokens, sessions: p.sessions.size }))
      .sort((a, b) => b.tokens - a.tokens)
      .slice(0, TOP_PROJECTS),
    models: [...models]
      .map(([name, t]) => ({ name, tokens: t, share: tokens.total ? t / tokens.total : 0 }))
      .sort((a, b) => b.tokens - a.tokens),
    tools: topCounts(tools),
    skills: skills.size ? topCounts(skills) : null,
    mcpServers: mcp.size ? topCounts(mcp) : null,
    agents,
    webSearches,
    rhythm: {
      byHour,
      byWeekday,
      peakHour: argmax(byHour),
      favWeekday: argmax(byWeekday),
      nightShare: usage.length ? night / usage.length : 0,
    },
    heatmap,
    streak: longestStreak(days),
    prompts: {
      count: prompts.length,
      topSlash: topCounts(prompts.reduce((m, p) => (p.slash && bump(m, p.slash), m), new Map())),
      favWord: favWord(prompts),
    },
    persona: 'balanced',
    previous: null,
  };
  return { ...stats, persona: pickPersona(stats) };
}
