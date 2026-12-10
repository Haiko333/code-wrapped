import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const sandbox = {};
vm.runInNewContext(fs.readFileSync(new URL('../plugins/code-wrapped/web/draw.js', import.meta.url), 'utf8'), sandbox);
const ctx = { measureText: (str) => ({ width: str.length * 10 }) }; // 10 units per char

test('wrapLines keeps words whole and hard-wraps a token wider than the bubble', () => {
  assert.deepEqual([...sandbox.wrapLines(ctx, 'ab cd ef', 50)], ['ab cd', 'ef']);
  const lines = [...sandbox.wrapLines(ctx, `see https://${'x'.repeat(20)}.dev now`, 100)];
  assert.ok(lines.every((ln) => ln.length * 10 <= 100), JSON.stringify(lines));
  assert.equal(lines.join('').replace(/ /g, ''), `seehttps://${'x'.repeat(20)}.devnow`);
});
