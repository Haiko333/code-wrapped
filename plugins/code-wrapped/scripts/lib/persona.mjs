// Thresholds are a starting point; first matching rule wins (see pickPersona).
export const NIGHT_SHARE_MIN = 0.25;
export const AGENTS_PER_SESSION_MIN = 1;
export const SEARCHES_PER_SESSION_MIN = 2;
export const LINES_ADDED_MIN = 50_000;
export const MCP_SERVERS_MIN = 5;
export const STREAK_DAYS_MIN = 30;

export function pickPersona(stats) {
  const sessions = Math.max(stats.sessions, 1);
  if (stats.rhythm.nightShare >= NIGHT_SHARE_MIN) return 'night-owl';
  if (stats.agents / sessions >= AGENTS_PER_SESSION_MIN) return 'delegator';
  if (stats.webSearches / sessions >= SEARCHES_PER_SESSION_MIN) return 'explorer';
  if ((stats.lines?.added ?? 0) >= LINES_ADDED_MIN) return 'builder';
  if ((stats.mcpServers?.length ?? 0) >= MCP_SERVERS_MIN) return 'tool-wizard';
  if (stats.streak.days >= STREAK_DAYS_MIN) return 'marathoner';
  return 'balanced';
}
