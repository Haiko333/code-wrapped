import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = 1;
const COMPARE_KEYS = ['tokens.total', 'sessions', 'activeDays', 'streak.days', 'lines.added', 'prompts.count'];
const get = (obj, dotted) => dotted.split('.').reduce((o, k) => o?.[k], obj) ?? null;

export function toSnapshot(stats) {
  const { year, coverage, activeDays, sessions, tokens, cost, lines, filesTouched, streak, prompts, persona } = stats;
  return {
    schema: SCHEMA, year, coverage, activeDays, sessions, tokens, cost, lines, filesTouched,
    topProject: stats.projects[0]?.name ?? null,
    topModel: stats.models[0]?.name ?? null,
    streak, prompts: { count: prompts.count }, persona,
  };
}

export function loadSnapshot(dir, year) {
  try {
    const snap = JSON.parse(fs.readFileSync(path.join(dir, `${year}.json`), 'utf8'));
    return Number.isInteger(snap?.schema) && snap.schema >= 1 ? snap : null; // newer schemas: read tolerantly
  } catch {
    return null;
  }
}

export function saveSnapshot(dir, stats, { force = false } = {}) {
  const next = toSnapshot(stats);
  const old = force ? null : loadSnapshot(dir, stats.year);
  if (old?.schema > SCHEMA) return { saved: false, reason: 'newer-schema' };
  if (old && (old.coverage?.days > next.coverage?.days || old.tokens?.total > next.tokens?.total)) {
    return { saved: false, reason: 'less-coverage' };
  }
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${stats.year}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
  fs.renameSync(tmp, file);
  return { saved: true };
}

export function compare(stats, prev) {
  return COMPARE_KEYS.flatMap((key) => {
    const current = get(stats, key);
    const previous = get(prev, key);
    if (current === null || previous === null || previous === 0) return [];
    return [{ key, current, previous, delta: current / previous }];
  });
}
