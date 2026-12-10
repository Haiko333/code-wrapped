import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { SLIDE_IDS } from '../plugins/claude-wrapped/scripts/lib/i18n.mjs';

const src = fs.readFileSync(new URL('../plugins/claude-wrapped/web/palettes.js', import.meta.url), 'utf8');
const sandbox = {};
vm.runInNewContext(src, sandbox);
const PALETTES = JSON.parse(JSON.stringify(sandbox.PALETTES)); // out of the vm realm for deepEqual

const channel = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('one palette per slide id', () => {
  assert.deepEqual(PALETTES.map((p) => p.id), SLIDE_IDS);
});

test('ink reaches 4.5:1 on the background and on both blobs, accent 3:1 on the background', () => {
  for (const p of PALETTES) {
    for (const c of [p.bg, p.ink, p.accent, p.blobA, p.blobB]) assert.match(c, /^#[0-9a-f]{6}$/, p.id);
    assert.ok(contrast(p.ink, p.bg) >= 4.5, `${p.id} ink/bg ${contrast(p.ink, p.bg).toFixed(2)}`);
    assert.ok(contrast(p.ink, p.blobA) >= 4.5, `${p.id} ink/blobA`);
    assert.ok(contrast(p.ink, p.blobB) >= 4.5, `${p.id} ink/blobB`);
    assert.ok(contrast(p.accent, p.bg) >= 3, `${p.id} accent/bg ${contrast(p.accent, p.bg).toFixed(2)}`);
  }
});

test('all 13 backgrounds are distinct', () => {
  assert.equal(new Set(PALETTES.map((p) => p.bg)).size, 13);
});
