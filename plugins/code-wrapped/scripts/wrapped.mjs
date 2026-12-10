#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { configDir, wrappedDir, outDir } from './lib/paths.mjs';
import { readRecords } from './lib/read-logs.mjs';
import { computeStats } from './lib/stats.mjs';
import { loadSnapshot, saveSnapshot } from './lib/snapshot.mjs';
import { demoStats } from './lib/demo.mjs';
import { renderPage } from './lib/render.mjs';

const FLAGS = { '--lang': true, '--out': true, '--demo': false, '--force': false, '--json': false };
const print = (obj) => console.log(JSON.stringify(obj, null, 2));
const fail = (obj, code = 1) => { print(obj); process.exit(code); };

function parseArgs(argv) {
  const opts = { positional: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { opts.positional.push(a); continue; }
    if (!(a in FLAGS)) fail({ error: 'bad-arg', arg: a });
    const value = FLAGS[a] ? argv[++i] : true;
    if (value === undefined || (FLAGS[a] && value.startsWith('--'))) fail({ error: 'bad-arg', arg: a });
    opts[a.slice(2)] = value;
  }
  if (opts.lang !== undefined && !['fr', 'en'].includes(opts.lang)) fail({ error: 'bad-arg', arg: `--lang ${opts.lang}` });
  return opts;
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

async function buildStats(year, lang, demo) {
  if (demo) return demoStats(year, lang);
  const from = new Date(year, 0, 1);
  const to = new Date(year, 11, 31, 23, 59, 59, 999);
  const records = await readRecords(path.join(configDir(), 'projects'), { from, to });
  if (!records.some((r) => r.kind === 'usage')) fail({ error: 'no-usage', year }, 2);
  return { ...computeStats(records, { year, lang }), previous: loadSnapshot(wrappedDir(), year - 1) };
}

async function runStats(opts) {
  const arg = opts.positional[1];
  if (arg !== undefined && !(/^\d{4}$/.test(arg) && arg >= 2000 && arg <= 2100)) fail({ error: 'bad-year' });
  const year = arg === undefined ? new Date().getFullYear() : Number(arg);
  const lang = opts.lang ?? 'en';
  const stats = await buildStats(year, lang, opts.demo);
  if (opts.json) return print(stats);

  const out = path.resolve(opts.out ?? outDir(opts.demo ? `${year}-demo` : year));
  fs.mkdirSync(out, { recursive: true });
  const statsPath = path.join(out, 'stats.json');
  writeAtomic(statsPath, JSON.stringify(stats, null, 2));
  const snapshot = opts.demo ? { saved: false, reason: 'demo' } : saveSnapshot(wrappedDir(), stats, { force: Boolean(opts.force) });
  print({
    out, statsPath, captionsPath: path.join(out, 'captions.json'), lang, year,
    summary: {
      tokens: stats.tokens.total, sessions: stats.sessions, activeDays: stats.activeDays,
      streak: stats.streak.days, topModel: stats.models[0]?.name ?? null, persona: stats.persona,
    },
    coverage: stats.coverage, snapshot,
  });
}

function runRender(opts) {
  const dir = opts.positional[1];
  const stats = dir && readJson(path.join(path.resolve(dir), 'stats.json'));
  if (!stats) fail({ error: 'no-stats', out: dir ?? null });
  const page = path.join(path.resolve(dir), 'index.html');
  const captions = readJson(path.join(path.resolve(dir), 'captions.json'));
  writeAtomic(page, renderPage(stats, captions, { lang: opts.lang ?? stats.lang ?? 'en' }));
  print({ page });
}

const opts = parseArgs(process.argv.slice(2));
const commands = { stats: runStats, render: runRender };
const run = commands[opts.positional[0]];
if (!run) fail({ error: 'bad-arg', arg: opts.positional[0] ?? '' });
await run(opts);
