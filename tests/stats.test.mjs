import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeStats } from '../plugins/code-wrapped/scripts/lib/stats.mjs';

const OPTS = { year: 2026, lang: 'en', now: new Date('2026-12-10T10:00:00Z') };
const u = (iso, o = {}) => ({
  kind: 'usage', ts: new Date(iso), sessionId: 's1', cwd: '/w/alpha', branch: null, model: 'opus',
  input: 1, output: 2, cacheWrite: 3, cacheRead: 4, thinking: 5, tools: [], files: [],
  skill: null, mcpServer: null, isSidechain: false, ...o,
});
const p = (iso, text, slash = null) => ({ kind: 'prompt', ts: new Date(iso), sessionId: 's1', text, slash });
const L = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString(); // local time

test('totals tokens across all four types plus thinking separately', () => {
  const s = computeStats([u(L(2026, 3, 1)), u(L(2026, 3, 1, 13))], OPTS);
  assert.deepEqual(s.tokens, { input: 2, output: 4, cacheWrite: 6, cacheRead: 8, thinking: 10, total: 20 });
  assert.equal(s.schema, 1);
  assert.equal(s.previous, null);
  assert.equal(s.lang, 'en');
  assert.equal(s.generatedAt, OPTS.now.toISOString());
});

test('computes longest streak across a month boundary', () => {
  const recs = [[1, 30], [1, 31], [2, 1], [2, 3]].map(([m, d]) => u(L(2026, m, d)));
  const s = computeStats(recs, OPTS);
  assert.deepEqual(s.streak, { days: 3, from: '2026-01-30', to: '2026-02-01' });
  assert.equal(s.activeDays, 4);
});

test('keeps the earliest streak on ties', () => {
  const recs = [[1, 1], [1, 2], [3, 1], [3, 2]].map(([m, d]) => u(L(2026, m, d)));
  assert.equal(computeStats(recs, OPTS).streak.from, '2026-01-01');
});

test('marks coverage partial when logs start in October', () => {
  const s = computeStats([u(L(2026, 10, 5)), u(L(2026, 10, 7))], OPTS);
  assert.deepEqual(s.coverage, { from: '2026-10-05', to: '2026-10-07', days: 3, partial: true });
  const full = computeStats([u(L(2026, 1, 7)), u(L(2026, 1, 8))], OPTS);
  assert.equal(full.coverage.partial, false);
});

test('ranks top 5 projects by tokens using cwd basename', () => {
  const recs = 'abcdefg'.split('').map((c, i) => u(L(2026, 2, 1), { cwd: `/x/p-${c}`, sessionId: `s${i}`, input: (i + 1) * 100 }));
  const s = computeStats(recs, OPTS);
  assert.equal(s.projects.length, 5);
  assert.equal(s.projects[0].name, 'p-g');
  assert.equal(s.projects[0].sessions, 1);
  assert.ok(s.projects[0].tokens > s.projects[4].tokens);
});

test('model shares sum to 1', () => {
  const s = computeStats([u(L(2026, 2, 1), { model: 'a' }), u(L(2026, 2, 1), { model: 'b', input: 50 })], OPTS);
  assert.equal(s.models[0].name, 'b');
  assert.ok(Math.abs(s.models.reduce((a, m) => a + m.share, 0) - 1) < 1e-9);
});

test('missing optional fields yield null', () => {
  const s = computeStats([u(L(2026, 2, 1))], OPTS);
  assert.equal(s.cost, null);
  assert.equal(s.lines, null);
  assert.equal(s.skills, null);
  assert.equal(s.mcpServers, null);
});

test('aggregates cost, lines, skills, mcp, agents, web searches and files', () => {
  const recs = [
    u(L(2026, 2, 1), { tools: ['Agent', 'Task', 'WebSearch', 'Edit'], files: ['/a', '/b'], skill: 'tdd', mcpServer: 'obsidian' }),
    u(L(2026, 2, 1), { sessionId: 's2', tools: ['mcp__github__list', 'Edit'], files: ['/a'], isSidechain: true }),
    { kind: 'cost', sessionId: 's1', ts: new Date(L(2026, 2, 1)), usd: 1.5, linesAdded: 10, linesRemoved: 2 },
  ];
  const s = computeStats(recs, OPTS);
  assert.deepEqual(s.cost, { usd: 1.5, sessionsCovered: 1, sessionsTotal: 2 });
  assert.deepEqual(s.lines, { added: 10, removed: 2 });
  assert.equal(s.filesTouched, 2);
  assert.equal(s.agents, 2);
  assert.equal(s.webSearches, 1);
  assert.equal(s.sessions, 2);
  assert.deepEqual(s.skills, [{ name: 'tdd', count: 1 }]);
  assert.deepEqual(s.mcpServers.map((m) => m.name).sort(), ['github', 'obsidian']);
  assert.equal(s.tools[0].name, 'Edit');
});

test('peak hour and weekday use local time', () => {
  // 2026-03-02 is a Monday, 2026-03-03 a Tuesday
  const recs = [u(L(2026, 3, 2, 23)), u(L(2026, 3, 3, 14)), u(L(2026, 3, 3, 14)), u(L(2026, 3, 3, 2))];
  const s = computeStats(recs, OPTS);
  assert.equal(s.rhythm.peakHour, 14);
  assert.equal(s.rhythm.favWeekday, 1);
  assert.equal(s.rhythm.byWeekday[0], 1);
  assert.equal(s.rhythm.byHour.length, 24);
  assert.equal(s.rhythm.nightShare, 0.25);
  assert.equal(s.heatmap['2026-03-02'], 10);
});

test('favWord ignores stopwords and rare words', () => {
  const prompts = [
    'please refactor the parser', 'refactor this module please', 'could you refactor it',
    'pourquoi faire ça', 'pourquoi pas', 'pourquoi donc', 'unique-ish zebra',
    'migration migration migration migration',
  ].map((t) => p(L(2026, 2, 1), t));
  const s = computeStats([u(L(2026, 2, 1)), ...prompts], OPTS);
  assert.equal(s.prompts.count, 8);
  assert.equal(s.prompts.favWord, 'refactor'); // migration is in 1 prompt only
  assert.equal(computeStats([u(L(2026, 2, 1)), p(L(2026, 2, 1), 'hello')], OPTS).prompts.favWord, null);
});

test('counts slash commands and does not mutate input', () => {
  const recs = [u(L(2026, 2, 1)), p(L(2026, 2, 1), '/x', 'x'), p(L(2026, 2, 1), '/x', 'x')];
  const copy = structuredClone(recs);
  const s = computeStats(recs, OPTS);
  assert.deepEqual(s.prompts.topSlash, [{ name: 'x', count: 2 }]);
  assert.deepEqual(recs, copy);
});

test('returns empty stats for no records', () => {
  const s = computeStats([], OPTS);
  assert.equal(s.coverage, null);
  assert.equal(s.streak.days, 0);
  assert.equal(s.sessions, 0);
  assert.equal(s.persona, 'balanced');
});

test('partial boundary: Jan 7 not partial, Jan 8 partial', () => {
  assert.equal(computeStats([u(L(2026, 1, 7))], OPTS).coverage.partial, false);
  assert.equal(computeStats([u(L(2026, 1, 8))], OPTS).coverage.partial, true);
});

test('cost sessionsCovered ignores cost sessions without usage', () => {
  const c = (id) => ({ kind: 'cost', sessionId: id, ts: new Date(L(2026, 2, 1)), usd: 1, linesAdded: 0, linesRemoved: 0 });
  const s = computeStats([u(L(2026, 2, 1)), c('s1'), c('ghost')], OPTS);
  assert.deepEqual(s.cost, { usd: 2, sessionsCovered: 1, sessionsTotal: 1 });
});

test('attributes each session to its launch dir and disambiguates same-named dirs', () => {
  const recs = [
    u(L(2026, 2, 1, 10), { sessionId: 'a', cwd: '/w/Acme/api', input: 100 }),
    u(L(2026, 2, 1, 11), { sessionId: 'a', cwd: '/w/Acme/api/sub', input: 100 }), // `cd` mid-session
    u(L(2026, 2, 1, 9), { sessionId: 'b', cwd: '/w/Other/api', input: 50 }),
    u(L(2026, 2, 1, 9), { sessionId: 'c', cwd: '/w/alpha', input: 10 }),
  ];
  const s = computeStats([...recs].reverse(), OPTS); // order must not matter
  assert.deepEqual(s.projects.map((x) => x.name), ['Acme/api', 'Other/api', 'alpha']);
  assert.equal(s.projects[0].tokens, 2 * (100 + 2 + 3 + 4)); // both records, subdir included
  assert.equal(s.projects[0].sessions, 1);
});

test('models with zero tokens are left out', () => {
  const zero = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, thinking: 0 };
  const s = computeStats([u(L(2026, 2, 1), { model: 'a' }), u(L(2026, 2, 1), { model: 'cursor-import', ...zero })], OPTS);
  assert.deepEqual(s.models.map((m) => m.name), ['a']);
});
