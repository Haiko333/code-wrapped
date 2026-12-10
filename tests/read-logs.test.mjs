import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRecords } from '../plugins/code-wrapped/scripts/lib/read-logs.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'projects');
const win = { from: new Date(2026, 0, 1), to: new Date(2026, 11, 31, 23, 59, 59, 999) };
const recs = await readRecords(dir, win);
const usage = recs.filter((r) => r.kind === 'usage');
const m1 = usage.find((r) => r.sessionId === 's1');

test('merges split response lines into one record', () => {
  assert.equal(m1.output, 448);
  assert.equal(m1.thinking, 120);
  assert.equal(m1.model, 'claude-opus-5-5');
  assert.equal(m1.branch, 'main');
});

test('dedupes the same response across files', () => {
  assert.equal(usage.filter((r) => r.sessionId === 's1').length, 1);
  assert.equal(usage.length, 2);
});

test('skips malformed lines', async () => {
  await assert.doesNotReject(readRecords(dir, win));
  // fixture holds a truncated line, `null` and `42`; neighbours must survive
  assert.equal(m1.output, 448);
  assert.ok(recs.some((r) => r.kind === 'prompt' && r.text === 'fix the bug please'));
  assert.equal(recs.filter((r) => r.kind === 'cost').length, 1);
});

test('returns empty array when projects dir is missing', async () => {
  assert.deepEqual(await readRecords(path.join(dir, 'nope'), win), []);
});

test('drops records outside the year window', () => {
  assert.ok(recs.every((r) => r.ts.getFullYear() === 2026));
});

test('keeps max cost-state per session', () => {
  const costs = recs.filter((r) => r.kind === 'cost');
  assert.equal(costs.length, 1);
  assert.equal(costs[0].usd, 0.25);
  assert.equal(costs[0].linesAdded, 10);
});

test('extracts prompts and slash commands, ignores tool results', () => {
  const prompts = recs.filter((r) => r.kind === 'prompt');
  assert.equal(prompts.length, 2);
  assert.equal(prompts.find((p) => p.slash).slash, 'mcp');
  assert.equal(prompts.find((p) => !p.slash).text, 'fix the bug please');
});

test('collects edited file paths and tool names', () => {
  assert.deepEqual(m1.files, ['/tmp/alpha/a.js']);
  assert.deepEqual([...m1.tools].sort(), ['Edit', 'mcp__github__list_prs']);
  assert.equal(m1.mcpServer, 'github');
  assert.equal(m1.isSidechain, false);
});

test('derives skill from attribution or Skill tool input', () => {
  const m2 = usage.find((r) => r.sessionId === 's2');
  assert.equal(m2.skill, 'brainstorm');
  assert.equal(m1.skill, null);
});

const writeLog = (lines, mtime) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-logs-'));
  const file = path.join(root, 'p', 's.jsonl');
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n'));
  if (mtime) fs.utimesSync(file, mtime, mtime);
  return root;
};
const user = (uuid, content, extra = {}) => ({ type: 'user', uuid, sessionId: 'x', timestamp: '2026-04-01T10:00:00.000Z', message: { role: 'user', content }, ...extra });

test('filters compact summaries, interruptions and slash boilerplate', async () => {
  const root = writeLog([
    user('c1', 'This session is being continued from a previous conversation, refactor everything', { isCompactSummary: true }),
    user('i1', [{ type: 'text', text: '[Request interrupted by user for tool use]' }]),
    user('k1', '<command-message>design is running…</command-message>\n<command-name>/design</command-name>\n<command-args>landing page hero</command-args>'),
    user('k2', '<command-message>clear</command-message>\n<command-name>/clear</command-name>\n<command-args></command-args>'),
    user('n1', 'normal prompt'),
  ]);
  const prompts = (await readRecords(root, win)).filter((r) => r.kind === 'prompt');
  assert.deepEqual(prompts.map((p) => [p.slash, p.text]), [['design', 'landing page hero'], ['clear', ''], [null, 'normal prompt']]);
});

test('skips files last written before the window and out-of-window prompts and costs', async () => {
  const old = [user('o1', 'old prompt', { timestamp: '2025-05-01T10:00:00.000Z' })];
  assert.deepEqual(await readRecords(writeLog([user('o2', 'in window')], new Date(2025, 5, 1)), win), []);
  const root = writeLog([...old, { type: 'cost-state', sessionId: 'x', totalCostUSD: 3, startTime: Date.UTC(2025, 4, 1) }, user('n2', 'kept')]);
  assert.deepEqual((await readRecords(root, win)).map((r) => r.text), ['kept']);
});

test('ignores synthetic assistant messages', () => {
  assert.ok(!usage.some((r) => r.model === '<synthetic>'));
});
