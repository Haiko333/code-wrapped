import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRecords } from '../plugins/claude-wrapped/scripts/lib/read-logs.mjs';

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
