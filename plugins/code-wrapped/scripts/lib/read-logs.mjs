import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
// Slash commands, skills and plugin commands all carry <command-name>/x</command-name>, not always first.
const SLASH_RE = /<command-name>\/?([^<\s]+)<\/command-name>/;
const ARGS_RE = /<command-args>([\s\S]*?)<\/command-args>/;
const INTERRUPTED = '[Request interrupted';
const MCP_RE = /^mcp__(.+?)__/;

function* walk(dir) {
  if (!fs.existsSync(dir)) return; // fresh install: no projects dir yet
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.name.endsWith('.jsonl')) yield p;
  }
}

async function* lines(file) {
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    try { const o = JSON.parse(line); if (o && typeof o === 'object') yield o; } catch { /* truncated or corrupt line: skip */ }
  }
}

const num = (v) => (Number.isFinite(v) ? v : 0);
const union = (a, b) => [...new Set([...a, ...b])];

function usageRecord(o, file) {
  const m = o.message;
  const u = m.usage;
  const blocks = Array.isArray(m.content) ? m.content : [];
  const uses = blocks.filter((b) => b?.type === 'tool_use');
  const tools = uses.map((b) => b.name).filter(Boolean);
  const mcpName = tools.map((t) => MCP_RE.exec(t)?.[1]).find(Boolean) ?? null;
  const skillTool = uses.find((b) => b.name === 'Skill')?.input?.skill;
  return {
    kind: 'usage',
    ts: new Date(o.timestamp),
    sessionId: o.sessionId,
    cwd: o.cwd ?? null,
    branch: o.gitBranch ?? null,
    model: m.model ?? null,
    input: num(u.input_tokens),
    output: num(u.output_tokens),
    cacheWrite: num(u.cache_creation_input_tokens),
    cacheRead: num(u.cache_read_input_tokens),
    thinking: num(u.output_tokens_details?.thinking_tokens),
    tools,
    files: uses.filter((b) => EDIT_TOOLS.has(b.name) && b.input?.file_path).map((b) => b.input.file_path),
    skill: o.attributionSkill ?? skillTool ?? null,
    mcpServer: o.attributionMcpServer ?? mcpName,
    isSidechain: !!o.isSidechain,
  };
}

function mergeUsage(a, b) {
  return {
    ...a,
    ts: b.ts < a.ts ? b.ts : a.ts,
    branch: a.branch ?? b.branch,
    cwd: a.cwd ?? b.cwd,
    input: Math.max(a.input, b.input),
    output: Math.max(a.output, b.output),
    cacheWrite: Math.max(a.cacheWrite, b.cacheWrite),
    cacheRead: Math.max(a.cacheRead, b.cacheRead),
    thinking: Math.max(a.thinking, b.thinking),
    tools: union(a.tools, b.tools),
    files: union(a.files, b.files),
    skill: a.skill ?? b.skill,
    mcpServer: a.mcpServer ?? b.mcpServer,
    isSidechain: a.isSidechain && b.isSidechain,
  };
}

function promptRecord(o) {
  const c = o.message?.content;
  const text = typeof c === 'string' ? c
    : Array.isArray(c) ? c.filter((b) => b?.type === 'text').map((b) => b.text).join('\n') : '';
  const t = text.trim();
  if (!t || t.startsWith(INTERRUPTED)) return null;
  const slash = SLASH_RE.exec(t)?.[1] ?? null;
  if (!slash && t.startsWith('<')) return null;
  // a slash prompt keeps only its arguments, so command boilerplate never feeds favWord
  const body = slash ? (ARGS_RE.exec(t)?.[1] ?? '').trim() : t;
  return { kind: 'prompt', ts: new Date(o.timestamp), sessionId: o.sessionId, text: body, slash };
}

const inWindow = (ts, { from, to }) => ts >= from && ts <= to; // NaN dates compare false: dropped
// A file last written before the window only holds older lines; a file gone since the walk is skipped.
const isStale = (file, from) => !(fs.statSync(file, { throwIfNoEntry: false })?.mtime >= from);

export async function readRecords(projectsDir, win) {
  const usage = new Map();
  const prompts = new Map();
  const costs = new Map();

  for (const file of walk(projectsDir)) {
    if (isStale(file, win.from)) continue;
    for await (const o of lines(file)) {
      // '<synthetic>' = Claude Code's own placeholder replies (errors, "No response requested."), not API calls
      if (o.type === 'assistant' && o.message?.usage && o.message.model !== '<synthetic>') {
        const key = o.message.id && o.requestId ? `${o.message.id}:${o.requestId}` : `${file}:${o.uuid}`;
        const rec = usageRecord(o, file);
        usage.set(key, usage.has(key) ? mergeUsage(usage.get(key), rec) : rec);
      } else if (o.type === 'user') {
        if (o.isMeta || o.isSidechain || o.isCompactSummary || o.toolUseResult || !o.uuid || prompts.has(o.uuid)) continue;
        const rec = promptRecord(o);
        if (rec && inWindow(rec.ts, win)) prompts.set(o.uuid, rec);
      } else if (o.type === 'cost-state' && o.sessionId && Number.isFinite(o.totalCostUSD)) {
        // Cost and lines are cumulative per session, dated by session start: minimums, never split across years.
        if (!inWindow(new Date(o.startTime), win)) continue;
        const prev = costs.get(o.sessionId);
        if (!prev || o.totalCostUSD > prev.usd) {
          costs.set(o.sessionId, {
            kind: 'cost', sessionId: o.sessionId, ts: new Date(o.startTime), usd: o.totalCostUSD,
            linesAdded: num(o.totalLinesAdded), linesRemoved: num(o.totalLinesRemoved),
          });
        }
      }
    }
  }

  return [...usage.values(), ...prompts.values(), ...costs.values()]
    .filter((r) => inWindow(r.ts, win))
    .sort((a, b) => a.ts - b.ts);
}
