#!/usr/bin/env node
import path from 'node:path';
import { configDir } from './lib/paths.mjs';
import { checkRetention, RETENTION_MIN_DAYS } from './lib/retention.mjs';

const DEFAULT_DAYS = 30;

try {
  const { ok, current } = checkRetention(path.join(configDir(), 'settings.json'));
  if (!ok) {
    const days = current ?? DEFAULT_DAYS;
    const systemMessage =
      `Claude Wrapped: Claude Code deletes session logs after ${days} days${current === null ? ' (default)' : ''}, ` +
      `so a yearly Wrapped would be incomplete. Set "cleanupPeriodDays": ${RETENTION_MIN_DAYS} in settings.json to keep a full year.`;
    console.log(JSON.stringify({ systemMessage }));
  }
} catch {
  // a hook must never break session start
}
process.exit(0);
