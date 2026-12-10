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
  'about would there which pourquoi comment faire alors quand avoir cette votre notre aussi toujours encore ' +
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

// Session -> launch directory = cwd of its earliest usage record, so a mid-session `cd` stays in one project.
function launchDirs(usage) {
  const first = new Map();
  for (const r of usage) {
    const cur = first.get(r.sessionId);
    if (r.cwd && (!cur || r.ts < cur.ts)) first.set(r.sessionId, r);
  }
  return new Map([...first].map(([id, r]) => [id, r.cwd]));
}

function accumulate(usage) {
  const acc = {
    launch: launchDirs(usage),
    tokens: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, thinking: 0, total: 0 },
    byHour: Array(24).fill(0), byWeekday: Array(7).fill(0), heatmap: {},
    sessions: new Set(), files: new Set(), projects: new Map(), models: new Map(),
    tools: new Map(), skills: new Map(), mcp: new Map(), agents: 0, webSearches: 0, night: 0,
  };
  for (const r of usage) addUsage(acc, r);
  return acc;
}

function addUsage(acc, r) {
  for (const k of ['input', 'output', 'cacheWrite', 'cacheRead', 'thinking']) acc.tokens[k] += r[k];
  const t = total(r);
  acc.tokens.total += t;
  const hour = r.ts.getHours();
  acc.byHour[hour]++;
  acc.byWeekday[(r.ts.getDay() + 6) % 7]++;
  if (hour <= NIGHT_END_HOUR) acc.night++;
  const day = dayKey(r.ts);
  acc.heatmap[day] = (acc.heatmap[day] ?? 0) + t;
  acc.sessions.add(r.sessionId);
  r.files.forEach((f) => acc.files.add(f));
  if (r.model) bump(acc.models, r.model, t);
  const dir = acc.launch.get(r.sessionId);
  if (dir) {
    const p = acc.projects.get(dir) ?? { dir, tokens: 0, sessions: new Set() };
    p.tokens += t;
    p.sessions.add(r.sessionId);
    acc.projects.set(dir, p);
  }
  const servers = new Set(r.tools.map((n) => MCP_RE.exec(n)?.[1]).filter(Boolean));
  if (r.mcpServer) servers.add(r.mcpServer);
  servers.forEach((s) => bump(acc.mcp, s));
  if (r.skill) bump(acc.skills, r.skill);
  for (const name of r.tools) {
    bump(acc.tools, name);
    if (name === 'Agent' || name === 'Task') acc.agents++;
    if (name === 'WebSearch') acc.webSearches++;
  }
}

function coverageOf(days, year) {
  if (!days.length) return null;
  const [from, to] = [days[0], days.at(-1)];
  return { from, to, days: dayNum(to) - dayNum(from) + 1, partial: from > `${year}-01-${pad(PARTIAL_AFTER_DAY)}` };
}

// Cost and lines come from per-session cost-state totals: minimums (not every session writes one),
// attributed to the year the session started.
function costAndLines(costs, sessions) {
  if (!costs.length) return { cost: null, lines: null };
  const sum = (k) => costs.reduce((a, c) => a + c[k], 0);
  const covered = new Set(costs.map((c) => c.sessionId).filter((id) => sessions.has(id)));
  return {
    cost: { usd: sum('usd'), sessionsCovered: covered.size, sessionsTotal: sessions.size },
    lines: { added: sum('linesAdded'), removed: sum('linesRemoved') },
  };
}

function promptStats(prompts) {
  const slash = new Map();
  for (const p of prompts) if (p.slash) bump(slash, p.slash);
  return { count: prompts.length, topSlash: topCounts(slash), favWord: favWord(prompts) };
}

// basename, or "parent/basename" when two launch dirs share a basename
function projectNamer(dirs) {
  const counts = new Map();
  dirs.forEach((d) => bump(counts, path.basename(d)));
  return (d) => (counts.get(path.basename(d)) > 1 ? `${path.basename(path.dirname(d))}/${path.basename(d)}` : path.basename(d));
}

function topProjects(projects) {
  const name = projectNamer([...projects.keys()]);
  return [...projects.values()]
    .map((p) => ({ name: name(p.dir), tokens: p.tokens, sessions: p.sessions.size }))
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, TOP_PROJECTS);
}

function modelShares(models, totalTokens) {
  return [...models]
    .filter(([, t]) => t > 0) // zero-token entries (imports, placeholders) are not models you used
    .map(([name, t]) => ({ name, tokens: t, share: totalTokens ? t / totalTokens : 0 }))
    .sort((a, b) => b.tokens - a.tokens);
}

export function computeStats(records, { year, lang, now }) {
  const usage = records.filter((r) => r.kind === 'usage');
  const acc = accumulate(usage);
  const days = Object.keys(acc.heatmap).sort();

  const stats = {
    schema: 1,
    year,
    lang,
    generatedAt: (now ?? new Date()).toISOString(),
    coverage: coverageOf(days, year),
    activeDays: days.length,
    sessions: acc.sessions.size,
    tokens: acc.tokens,
    ...costAndLines(records.filter((r) => r.kind === 'cost'), acc.sessions),
    filesTouched: acc.files.size,
    projects: topProjects(acc.projects),
    models: modelShares(acc.models, acc.tokens.total),
    tools: topCounts(acc.tools),
    skills: acc.skills.size ? topCounts(acc.skills) : null,
    mcpServers: acc.mcp.size ? topCounts(acc.mcp) : null,
    agents: acc.agents,
    webSearches: acc.webSearches,
    rhythm: {
      byHour: acc.byHour,
      byWeekday: acc.byWeekday,
      peakHour: argmax(acc.byHour),
      favWeekday: argmax(acc.byWeekday),
      nightShare: usage.length ? acc.night / usage.length : 0,
    },
    heatmap: acc.heatmap,
    streak: longestStreak(days),
    prompts: promptStats(records.filter((r) => r.kind === 'prompt')),
    persona: 'balanced',
    previous: null,
  };
  return { ...stats, persona: pickPersona(stats) };
}
