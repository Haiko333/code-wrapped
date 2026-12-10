import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CLI = path.resolve('plugins/code-wrapped/scripts/wrapped.mjs');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-cli-'));
const run = (args, configDir = tmp()) =>
  spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: configDir } });

test('stats exits 2 with no-usage error', () => {
  const cfg = tmp();
  const out = path.join(tmp(), 'o');
  const r = run(['stats', '2026', '--out', out], cfg);
  assert.equal(r.status, 2);
  assert.deepEqual(JSON.parse(r.stdout), { error: 'no-usage', year: 2026 });
  assert.ok(!fs.existsSync(out));
  assert.ok(!fs.existsSync(path.join(cfg, 'wrapped')));
});

test('stats --demo then render writes index.html', () => {
  const cfg = tmp();
  const out = path.join(tmp(), 'o');
  const s = run(['stats', '2026', '--demo', '--lang', 'fr', '--out', out], cfg);
  assert.equal(s.status, 0, s.stderr);
  const res = JSON.parse(s.stdout);
  assert.equal(res.lang, 'fr');
  assert.equal(res.year, 2026);
  assert.deepEqual(res.snapshot, { saved: false, reason: 'demo' });
  assert.ok(fs.existsSync(path.join(out, 'stats.json')));
  assert.ok(!fs.existsSync(path.join(cfg, 'wrapped')), 'demo never saves a snapshot');
  const r = run(['render', out, '--lang', 'fr'], cfg);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).page, path.join(out, 'index.html'));
  assert.match(fs.readFileSync(path.join(out, 'index.html'), 'utf8'), /window\.WRAPPED/);
});

test('stats on real logs saves a snapshot and links the previous year', () => {
  const cfg = tmp();
  fs.cpSync(path.resolve('tests/fixtures/projects'), path.join(cfg, 'projects'), { recursive: true });
  const year = new Date(JSON.parse(fs.readFileSync(path.join(cfg, 'projects/-tmp-alpha/s1.jsonl'), 'utf8').split('\n')[0]).timestamp).getFullYear();
  const out = path.join(tmp(), 'o');
  const r = run(['stats', String(year), '--out', out], cfg);
  assert.equal(r.status, 0, r.stderr);
  const res = JSON.parse(r.stdout);
  assert.equal(res.snapshot.saved, true);
  assert.ok(fs.existsSync(path.join(cfg, 'wrapped', `${year}.json`)));
  assert.ok(res.summary.tokens > 0);
});

test('stats --json prints stats and writes nothing', () => {
  const out = path.join(tmp(), 'o');
  const r = run(['stats', '2026', '--demo', '--json', '--out', out]);
  assert.equal(JSON.parse(r.stdout).schema, 1);
  assert.ok(!fs.existsSync(out));
});

test('bad year and unknown flags are rejected', () => {
  const y = run(['stats', 'abc']);
  assert.equal(y.status, 1);
  assert.deepEqual(JSON.parse(y.stdout), { error: 'bad-year' });
  const a = run(['stats', '2026', '--nope']);
  assert.equal(a.status, 1);
  assert.deepEqual(JSON.parse(a.stdout), { error: 'bad-arg', arg: '--nope' });
  assert.equal(JSON.parse(run(['stats', '2026', '--lang', 'de']).stdout).error, 'bad-arg');
});

test('flag values starting with -- and out-of-range years are rejected', () => {
  assert.deepEqual(JSON.parse(run(['stats', '2026', '--out', '--demo']).stdout), { error: 'bad-arg', arg: '--out' });
  assert.deepEqual(JSON.parse(run(['stats', '2026', '--lang']).stdout), { error: 'bad-arg', arg: '--lang' });
  for (const y of ['1999', '2101']) assert.deepEqual(JSON.parse(run(['stats', y]).stdout), { error: 'bad-year' });
});

test('render uses a real captions.json and reports no-stats', () => {
  const out = path.join(tmp(), 'o');
  run(['stats', '2026', '--demo', '--out', out]);
  fs.writeFileSync(path.join(out, 'captions.json'), JSON.stringify({ slides: { tokens: 'hello tokens' }, persona: { name: 'N', description: 'D' } }));
  assert.equal(run(['render', out]).status, 0);
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.match(html, /hello tokens/);
  assert.match(html, /"persona":\{"name":"N","description":"D"\}/);
  const empty = run(['render', tmp()]);
  assert.equal(empty.status, 1);
  assert.equal(JSON.parse(empty.stdout).error, 'no-stats');
});

test('demo without --out writes to <year>-demo', () => {
  const cfg = tmp();
  const s = run(['stats', '2026', '--demo'], cfg);
  assert.equal(s.status, 0, s.stderr);
  assert.equal(JSON.parse(s.stdout).out, path.join(cfg, 'wrapped', '2026-demo'));
  assert.ok(fs.existsSync(path.join(cfg, 'wrapped', '2026-demo', 'stats.json')));
  assert.ok(!fs.existsSync(path.join(cfg, 'wrapped', '2026')));
});
