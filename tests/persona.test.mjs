import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickPersona } from '../plugins/claude-wrapped/scripts/lib/persona.mjs';

const base = {
  sessions: 10, agents: 0, webSearches: 0, lines: null, mcpServers: null,
  streak: { days: 1 }, rhythm: { nightShare: 0 },
};
const p = (o) => pickPersona({ ...base, ...o });

test('night-owl when nightShare >= 0.25', () => assert.equal(p({ rhythm: { nightShare: 0.25 } }), 'night-owl'));
test('delegator when agents per session >= 1', () => assert.equal(p({ agents: 10 }), 'delegator'));
test('explorer when web searches per session >= 2', () => assert.equal(p({ webSearches: 20 }), 'explorer'));
test('builder when 50k lines added', () => assert.equal(p({ lines: { added: 50000, removed: 0 } }), 'builder'));
test('tool-wizard with 5 MCP servers', () =>
  assert.equal(p({ mcpServers: [1, 2, 3, 4, 5].map((n) => ({ name: `m${n}`, count: 1 })) }), 'tool-wizard'));
test('marathoner with a 30-day streak', () => assert.equal(p({ streak: { days: 30 } }), 'marathoner'));
test('balanced otherwise', () => assert.equal(p({}), 'balanced'));
test('first match wins', () => assert.equal(p({ rhythm: { nightShare: 0.5 }, agents: 99 }), 'night-owl'));
