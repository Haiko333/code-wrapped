import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkRetention } from '../plugins/claude-wrapped/scripts/lib/retention.mjs';
import { configDir, outDir } from '../plugins/claude-wrapped/scripts/lib/paths.mjs';

function settingsWith(content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-ret-'));
  const file = path.join(dir, 'settings.json');
  if (content !== undefined) fs.writeFileSync(file, content);
  return file;
}

test('ok when cleanupPeriodDays >= 400', () => {
  const f = settingsWith(JSON.stringify({ cleanupPeriodDays: 400 }));
  assert.deepEqual(checkRetention(f), { ok: true, current: 400 });
});

test('not ok when cleanupPeriodDays missing', () => {
  const f = settingsWith('{}');
  assert.deepEqual(checkRetention(f), { ok: false, current: null });
});

test('not ok when cleanupPeriodDays is 30', () => {
  const f = settingsWith(JSON.stringify({ cleanupPeriodDays: 30 }));
  assert.deepEqual(checkRetention(f), { ok: false, current: 30 });
});

test('not ok and no throw when settings.json is missing or invalid JSON', () => {
  assert.deepEqual(checkRetention(settingsWith(undefined)), { ok: false, current: null });
  assert.deepEqual(checkRetention(settingsWith('{not json')), { ok: false, current: null });
});

test('configDir honors CLAUDE_CONFIG_DIR', () => {
  assert.equal(configDir({ CLAUDE_CONFIG_DIR: '/x' }), '/x');
  assert.equal(outDir(2026, { CLAUDE_CONFIG_DIR: '/x' }), '/x/wrapped/2026');
});
