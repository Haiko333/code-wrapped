import fs from 'node:fs';

export const RETENTION_MIN_DAYS = 400;

// Never throws: a missing or unreadable settings file just means "not configured".
export function checkRetention(settingsPath) {
  let current = null;
  try {
    const value = JSON.parse(fs.readFileSync(settingsPath, 'utf8')).cleanupPeriodDays;
    if (typeof value === 'number' && Number.isFinite(value)) current = value;
  } catch {
    // missing file or invalid JSON
  }
  return { ok: current !== null && current >= RETENTION_MIN_DAYS, current };
}
