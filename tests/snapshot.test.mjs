import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { toSnapshot, loadSnapshot, saveSnapshot, compare } from '../plugins/code-wrapped/scripts/lib/snapshot.mjs';
import { demoStats } from '../plugins/code-wrapped/scripts/lib/demo.mjs';
import { computeStats } from '../plugins/code-wrapped/scripts/lib/stats.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-snap-'));
const withUsage = (s, days, total) => ({ ...s, coverage: { ...s.coverage, days }, tokens: { ...s.tokens, total } });

test('saves then loads a snapshot', () => {
  const dir = path.join(tmp(), 'nested');
  const stats = demoStats(2026, 'en');
  assert.deepEqual(saveSnapshot(dir, stats), { saved: true });
  const snap = loadSnapshot(dir, 2026);
  assert.deepEqual(snap, toSnapshot(stats));
  assert.equal(snap.schema, 1);
  assert.equal(snap.topProject, stats.projects[0].name);
  assert.equal(snap.topModel, stats.models[0].name);
  assert.deepEqual(snap.prompts, { count: stats.prompts.count });
});

test('refuses to overwrite a snapshot with fewer days or tokens', () => {
  const dir = tmp();
  const base = demoStats(2026, 'en');
  saveSnapshot(dir, base);
  const file = path.join(dir, '2026.json');
  const before = fs.readFileSync(file, 'utf8');
  for (const worse of [withUsage(base, base.coverage.days - 1, base.tokens.total), withUsage(base, base.coverage.days, base.tokens.total - 1)]) {
    assert.deepEqual(saveSnapshot(dir, worse), { saved: false, reason: 'less-coverage' });
  }
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  assert.deepEqual(saveSnapshot(dir, base), { saved: true }); // equal is allowed
});

test('force overwrites', () => {
  const dir = tmp();
  const base = demoStats(2026, 'en');
  saveSnapshot(dir, base);
  const worse = withUsage(base, 1, 1);
  assert.deepEqual(saveSnapshot(dir, worse, { force: true }), { saved: true });
  assert.equal(loadSnapshot(dir, 2026).tokens.total, 1);
});

test('overwrites an invalid existing file', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, '2026.json'), '{nope');
  assert.deepEqual(saveSnapshot(dir, demoStats(2026, 'en')), { saved: true });
});

test('loadSnapshot returns null for missing or invalid file', () => {
  const dir = tmp();
  assert.equal(loadSnapshot(dir, 2026), null);
  fs.writeFileSync(path.join(dir, '2026.json'), '{nope');
  assert.equal(loadSnapshot(dir, 2026), null);
  fs.writeFileSync(path.join(dir, '2026.json'), JSON.stringify({ schema: 0 }));
  assert.equal(loadSnapshot(dir, 2026), null);
});

test('loads newer schemas tolerantly and refuses to overwrite them without force', () => {
  const dir = tmp();
  const file = path.join(dir, '2026.json');
  fs.writeFileSync(file, JSON.stringify({ schema: 2, tokens: { total: 1 } }));
  assert.equal(loadSnapshot(dir, 2026).schema, 2);
  assert.deepEqual(saveSnapshot(dir, demoStats(2026, 'en')), { saved: false, reason: 'newer-schema' });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).schema, 2);
  assert.deepEqual(saveSnapshot(dir, demoStats(2026, 'en'), { force: true }), { saved: true });
});

test('compare computes ratios and skips null or zero previous', () => {
  const stats = demoStats(2026, 'en');
  const prev = { ...toSnapshot(stats), sessions: 0, lines: null, activeDays: stats.activeDays / 2, tokens: { ...stats.tokens, total: stats.tokens.total / 4 } };
  const out = compare(stats, prev);
  assert.deepEqual(out.map((r) => r.key), ['tokens.total', 'activeDays', 'streak.days', 'prompts.count']);
  assert.equal(out[0].delta, 4);
  assert.equal(out[1].delta, 2);
  assert.equal(out[0].current, stats.tokens.total);
});

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
function shape(a, b, p = '') {
  assert.equal(typeOf(a), typeOf(b), `type of ${p}`);
  if (typeOf(a) !== 'object' || p === 'heatmap') return;
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), `keys of ${p || 'root'}`);
  for (const k of Object.keys(a)) if (k !== 'previous') shape(a[k], b[k], `${p}${p ? '.' : ''}${k}`);
}

test('demoStats passes the same shape checks as computeStats output', () => {
  const rec = (o) => ({ kind: 'usage', ts: new Date(2026, 2, 1, 2), sessionId: 's', cwd: '/w/a', branch: null, model: 'opus',
    input: 1, output: 1, cacheWrite: 1, cacheRead: 1, thinking: 1, tools: ['Agent'], files: ['/f'], skill: 'x', mcpServer: 'm', isSidechain: false, ...o });
  const prompt = { kind: 'prompt', ts: new Date(2026, 2, 1), sessionId: 's', text: 'refactor please', slash: '/x' };
  const real = computeStats([rec({}), prompt, prompt, prompt,
    { kind: 'cost', sessionId: 's', ts: new Date(2026, 2, 1), usd: 1, linesAdded: 2, linesRemoved: 1 }], { year: 2026, lang: 'en' });
  const demo = demoStats(2026, 'fr');
  shape(real, demo);
  assert.equal(demo.lang, 'fr');
  assert.equal(demo.previous.year, 2025);
  assert.equal(demo.previous.schema, 1);
  assert.equal(demo.tokens.total, 12_345_678_901);
  assert.equal(demo.projects[0].name.length, 28);
  assert.equal(demo.persona, 'night-owl');
  assert.equal(Object.keys(demo.heatmap).length, demo.activeDays);
  assert.deepEqual(demoStats(2026, 'fr'), demo);
});
