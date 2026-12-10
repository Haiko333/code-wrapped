import { toSnapshot } from './snapshot.mjs';

const TOTAL = 12_345_678_901;
const DAY_MS = 864e5;
const STREAK_FROM = '03-01';
const STREAK_TO = '04-03';
const LONG_NAME = 'super-long-project-name-2026';
const share = (n) => Math.round(TOTAL * n);

// Deterministic: ~200 active days of Jan 1..Dec 15, plus a fixed streak, weights spread the total.
function buildHeatmap(year) {
  const start = Date.UTC(year, 0, 1);
  const days = [];
  for (let i = 0; i < 349; i++) {
    const key = new Date(start + i * DAY_MS).toISOString().slice(0, 10);
    const inStreak = key.slice(5) >= STREAK_FROM && key.slice(5) <= STREAK_TO;
    if (inStreak || (i * 7) % 11 < 5) days.push(key);
  }
  const weights = days.map((_, i) => 1 + ((i * 13) % 7));
  const sum = weights.reduce((a, b) => a + b, 0);
  const heatmap = Object.fromEntries(days.map((d, i) => [d, Math.floor((TOTAL * weights[i]) / sum)]));
  const rest = TOTAL - Object.values(heatmap).reduce((a, b) => a + b, 0);
  heatmap[days.at(-1)] += rest;
  return heatmap;
}

function demoPrevious(year) {
  const prev = demoBase(year - 1);
  return toSnapshot({
    ...prev,
    coverage: { from: `${year - 1}-02-10`, to: `${year - 1}-12-31`, days: 325, partial: false },
    activeDays: 120, sessions: 640,
    tokens: { input: 2_100_000, output: 9_800_000, cacheWrite: 410_000_000, cacheRead: 2_900_000_000, thinking: 31_000_000, total: 3_321_900_000 },
    lines: { added: 41_200, removed: 18_900 }, streak: { days: 12, from: `${year - 1}-05-02`, to: `${year - 1}-05-13` },
    prompts: { count: 5400, topSlash: [], favWord: null }, persona: 'builder',
  });
}

function demoBase(year, lang = 'en') {
  const heatmap = buildHeatmap(year);
  return {
    schema: 1, year, lang, generatedAt: `${year}-12-15T12:00:00Z`,
    coverage: { from: `${year}-01-01`, to: `${year}-12-15`, days: 349, partial: false },
    activeDays: Object.keys(heatmap).length,
    sessions: 1873,
    tokens: { input: 5_400_000, output: 38_000_000, cacheWrite: 1_240_000_000, cacheRead: 11_030_000_000, thinking: 96_000_000, total: TOTAL },
    cost: { usd: 4321.5, sessionsCovered: 1600, sessionsTotal: 1873 },
    lines: { added: 182_340, removed: 74_120 },
    filesTouched: 3412,
    projects: [
      { name: LONG_NAME, tokens: share(0.38), sessions: 640 },
      { name: 'pixel-garden', tokens: share(0.22), sessions: 410 },
      { name: 'tiny-cli', tokens: share(0.15), sessions: 300 },
      { name: 'moon-api', tokens: share(0.1), sessions: 280 },
      { name: 'notes-app', tokens: share(0.06), sessions: 243 },
    ],
    models: [
      { name: 'claude-opus-4-5', tokens: share(0.7), share: 0.7 },
      { name: 'claude-sonnet-4-5', tokens: share(0.25), share: 0.25 },
      { name: 'claude-haiku-4-5', tokens: share(0.05), share: 0.05 },
    ],
    tools: [{ name: 'Bash', count: 48_210 }, { name: 'Read', count: 41_980 }, { name: 'Edit', count: 22_340 },
      { name: 'Grep', count: 15_870 }, { name: 'Write', count: 6_410 }, { name: 'Agent', count: 2_950 }],
    skills: [{ name: 'brainstorming', count: 210 }, { name: 'commit', count: 175 }, { name: 'debugging', count: 96 }],
    mcpServers: [{ name: 'github', count: 820 }, { name: 'obsidian', count: 540 }, { name: 'playwright', count: 310 }],
    agents: 2950,
    webSearches: 1240,
    rhythm: {
      byHour: [310, 280, 240, 170, 90, 20, 10, 40, 120, 260, 420, 480, 380, 360, 450, 500, 470, 410, 330, 300, 340, 380, 360, 330],
      byWeekday: [5200, 5600, 5900, 5400, 4800, 2100, 1700],
      peakHour: 15, favWeekday: 2, nightShare: 0.31,
    },
    heatmap,
    streak: { days: 34, from: `${year}-${STREAK_FROM}`, to: `${year}-${STREAK_TO}` },
    prompts: { count: 9120, topSlash: [{ name: '/commit', count: 420 }, { name: '/clear', count: 380 }, { name: '/review', count: 140 }], favWord: 'refactor' },
    persona: 'night-owl',
    previous: null,
  };
}

export function demoStats(year, lang) {
  return { ...demoBase(year, lang), previous: demoPrevious(year) };
}
