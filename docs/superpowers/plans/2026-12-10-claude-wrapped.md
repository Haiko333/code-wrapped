# Claude Code Wrapped Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public Claude Code plugin whose `/wrapped [year]` command turns local session logs into an animated, bilingual (fr/en) "stories" page with in-browser PNG and video export, plus a yearly snapshot for year-over-year comparison.

**Architecture:** Node scripts (zero deps) read `~/.claude/projects/**/*.jsonl`, compute `stats.json`, save a yearly snapshot; Claude writes `captions.json`; a render script inlines stats + captions + fonts + web player into one self-contained `index.html`. The web player draws every slide on a `<canvas>` with one `drawSlide(ctx, slide, t, format)` function, so screen, PNG export and video recording (`canvas.captureStream` + `MediaRecorder`) share one renderer.

**Tech Stack:** Node ≥ 18 (ESM, `node:test`, `node:fs`, `node:readline`), vanilla JS + Canvas 2D in the browser, OFL fonts embedded as base64 woff2.

**Spec:** `docs/superpowers/specs/2026-12-10-claude-wrapped-design.md`

## Global Constraints

- Zero npm dependencies (runtime and tests). Node ≥ 18. Tests: `node --test tests/`.
- Nothing leaves the machine; no system tools required (no Chrome, no ffmpeg).
- Config dir = `process.env.CLAUDE_CONFIG_DIR || ~/.claude`. Wrapped dir = `<configDir>/wrapped`. Default output = `<wrappedDir>/<year>/`. Snapshot = `<wrappedDir>/<year>.json`.
- Year window: Jan 1 00:00 → Dec 31 23:59:59.999, machine local time.
- All numbers come from scripts; Claude writes only text (`captions.json`). Captions never contain proper names (projects, clients, branches).
- Bilingual fr/en: every fixed label and default text exists in both; `--lang fr|en`, default `en`.
- Look "Pop": one vivid palette per slide, huge poster type for numbers, Figtree captions in a slightly rotated white bubble, slow-moving blobs, count-up numbers. No Spotify or Anthropic branding (no Spotify green, no logos). Text contrast ≥ AA (4.5:1 body, 3:1 for ≥ 24px).
- `prefers-reduced-motion`: no motion, all content visible (count-ups show final values, no auto-advance, no blob motion).
- Public mode (default ON for exports): projects → "Project A/B/C…" (fr "Projet A/B/C…") with volumes kept; branches, paths, favourite word hidden; skill/MCP/agent/slash names kept.
- Commits: `type: description` (English), on branch `feat/v1`, never `main`.

## Review Focus

1. Malformed / truncated JSONL lines (Claude Code killed mid-write) → skipped, never a crash (Task 2 test `skips malformed lines`).
2. A year with zero usage (wrong year, fresh install) → CLI prints `{ "error": "no-usage", ... }` and exit code 2, no files written (Task 5 test `stats exits 2 with no-usage error`).
3. Old logs lacking newer fields (`cost-state`, `attributionSkill`, `gitBranch`) → those stats are `null` and their slides are skipped, not shown as 0 (Task 3 test `missing optional fields yield null`).
4. Captions file missing, invalid JSON, or missing keys → render falls back per key to i18n defaults (Task 5 test `render falls back per missing caption key`).
5. Very large numbers and long words in huge type (e.g. 12 345 678 901 tokens, German-length project names) → text auto-shrinks to fit the safe area (Task 6 browser check on `--demo` which includes such values).

---

## File Structure

```
.claude-plugin/marketplace.json          marketplace (repo root)
package.json                             "type":"module", "scripts":{"test":"node --test tests/"} — no deps
README.md  LICENSE (MIT)  .gitignore     (.superpowers/, node_modules/, wrapped-out/)
plugins/claude-wrapped/
  .claude-plugin/plugin.json
  hooks/hooks.json                       SessionStart → retention-check
  skills/wrapped/SKILL.md
  scripts/wrapped.mjs                    CLI: `stats` and `render` subcommands
  scripts/retention-check.mjs            hook entry
  scripts/lib/paths.mjs                  config/wrapped/out dirs
  scripts/lib/retention.mjs              read cleanupPeriodDays
  scripts/lib/read-logs.mjs              jsonl → normalized records (deduped)
  scripts/lib/stats.mjs                  records → Stats
  scripts/lib/persona.mjs                Stats → persona id
  scripts/lib/snapshot.mjs               save/load/guard + compare
  scripts/lib/demo.mjs                   demo Stats
  scripts/lib/i18n.mjs                   fr/en labels, default captions, persona texts
  scripts/lib/render.mjs                 build index.html
  web/template.html  web/player.js  web/draw.js  web/slides.js  web/export.js
  fonts/*.woff2  fonts/OFL-*.txt
tests/fixtures/…  tests/*.test.mjs
```

Shared data shapes (defined once, used by Tasks 2–7):

```js
// Record (read-logs output, one per deduped assistant response or human prompt)
{ kind: 'usage', ts: Date, sessionId, cwd, branch|null, model, input, output, cacheWrite, cacheRead, thinking,
  tools: string[] /* tool_use names */, files: string[] /* Edit/Write/MultiEdit/NotebookEdit file_path */,
  skill: string|null /* attributionSkill or Skill tool input.skill */, mcpServer: string|null, isSidechain: bool }
{ kind: 'prompt', ts: Date, sessionId, text: string, slash: string|null }
{ kind: 'cost', sessionId, ts: Date, usd: number, linesAdded: number, linesRemoved: number }  // from cost-state
```

```js
// Stats (stats.json) — schema 1
{ schema: 1, year, lang, generatedAt,
  coverage: { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD', days, partial: bool },
  activeDays, sessions,
  tokens: { input, output, cacheWrite, cacheRead, thinking, total },
  cost: { usd, sessionsCovered, sessionsTotal } | null,        // usd is a minimum
  lines: { added, removed } | null, filesTouched,
  projects: [{ name, tokens, sessions }],                       // top 5 by tokens, name = basename(cwd)
  models: [{ name, tokens, share }],                            // share in 0..1
  tools: [{ name, count }], skills: [{ name, count }] | null, mcpServers: [{ name, count }] | null,
  agents, webSearches,
  rhythm: { byHour: number[24], byWeekday: number[7] /* 0=Mon */, peakHour, favWeekday, nightShare /* 0..1, hours 0–4 */ },
  heatmap: { 'YYYY-MM-DD': tokens },
  streak: { days, from, to },
  prompts: { count, topSlash: [{ name, count }], favWord: string|null },
  persona: 'night-owl'|'delegator'|'explorer'|'builder'|'tool-wizard'|'marathoner'|'balanced',
  previous: Snapshot | null }
```

---

### Task 1: Repo scaffold, manifests, paths and retention hook

**Files:**
- Create: `.claude-plugin/marketplace.json`, `package.json`, `.gitignore`, `LICENSE`, `plugins/claude-wrapped/.claude-plugin/plugin.json`, `plugins/claude-wrapped/hooks/hooks.json`, `plugins/claude-wrapped/scripts/lib/paths.mjs`, `plugins/claude-wrapped/scripts/lib/retention.mjs`, `plugins/claude-wrapped/scripts/retention-check.mjs`
- Test: `tests/retention.test.mjs`

**Interfaces:**
- Produces: `configDir(env = process.env): string`, `wrappedDir(env): string`, `outDir(year: number, env): string` (paths.mjs); `RETENTION_MIN_DAYS = 400`; `checkRetention(settingsPath: string): { ok: boolean, current: number|null }` (retention.mjs).

- [ ] **Step 1:** `git init`, `git checkout -b feat/v1`. Marketplace: `{ "name": "claude-wrapped", "owner": { "name": "Haiko333" }, "plugins": [{ "name": "claude-wrapped", "source": "./plugins/claude-wrapped", "description": "Your year in Claude Code as animated stories, with PNG and video export (fr/en)" }] }`. plugin.json: name `claude-wrapped`, version `0.1.0`, license MIT, repository `https://github.com/Haiko333/claude-wrapped`. hooks.json: `SessionStart` → `node "${CLAUDE_PLUGIN_ROOT}/scripts/retention-check.mjs"`.
- [ ] **Step 2: Write failing tests** in `tests/retention.test.mjs` (temp dirs via `fs.mkdtempSync`):
  - `ok when cleanupPeriodDays >= 400` → `{ ok: true, current: 400 }`
  - `not ok when cleanupPeriodDays missing` → `{ ok: false, current: null }`
  - `not ok when cleanupPeriodDays is 30` → `{ ok: false, current: 30 }`
  - `not ok and no throw when settings.json is missing or invalid JSON` → `{ ok: false, current: null }`
  - `configDir honors CLAUDE_CONFIG_DIR` → `configDir({ CLAUDE_CONFIG_DIR: '/x' }) === '/x'`; `outDir(2026, {CLAUDE_CONFIG_DIR:'/x'}) === '/x/wrapped/2026'`
- [ ] **Step 3:** Run `node --test tests/retention.test.mjs` → FAIL (module not found).
- [ ] **Step 4:** Implement paths.mjs, retention.mjs. `retention-check.mjs` prints nothing when ok; otherwise prints one JSON line `{"systemMessage": "<en text>"}` saying logs are deleted after N days (default 30) and to set `"cleanupPeriodDays": 400` in settings.json for a full-year Wrapped. Always exit 0.
- [ ] **Step 5:** `node --test tests/` → PASS. Run `node plugins/claude-wrapped/scripts/retention-check.mjs` → prints the warning on this machine (no cleanupPeriodDays set).
- [ ] **Step 6:** Commit `chore: scaffold plugin, marketplace and retention check`.

### Task 2: Log reader with dedup

**Files:**
- Create: `plugins/claude-wrapped/scripts/lib/read-logs.mjs`, `tests/fixtures/projects/-tmp-alpha/s1.jsonl`, `tests/fixtures/projects/-tmp-alpha/s1/subagents/agent-1.jsonl`, `tests/fixtures/projects/-tmp-beta/s2.jsonl`
- Test: `tests/read-logs.test.mjs`

**Interfaces:**
- Consumes: `configDir` (Task 1).
- Produces: `async readRecords(projectsDir: string, { from: Date, to: Date }): Promise<Record[]>` (shapes above).

Rules the tests pin:
- Files: every `*.jsonl` under `projectsDir`, recursive (subagents included).
- Usage: `type === 'assistant'` with `message.usage`. Key = `${message.id}:${requestId}`; lines sharing a key merge into one record (max of each token field, union of tools/files), even across files. Missing id/requestId → key `${file}:${uuid}`.
- `thinking` = `usage.output_tokens_details?.thinking_tokens ?? 0`.
- Prompt: `type === 'user'`, not `isMeta`, not `isSidechain`, no `toolUseResult`, content is a string or text blocks not starting with `<` except `<command-name>/x</command-name>` which yields `slash: 'x'`. Dedupe prompts by `uuid`.
- Cost: `type === 'cost-state'` → per `sessionId` keep the entry with max `totalCostUSD` (cumulative).
- Records outside `[from, to]` dropped.

- [ ] **Step 1: Write fixtures** covering: one response split over 3 lines (same id/requestId, output 10/10/448 → 448), the same response duplicated in the subagent file, a malformed last line (`{"type":"assi`), a 2025 record, a `cost-state` pair (0.10 then 0.25 for same session), a human prompt, a `<command-name>/mcp</command-name>` prompt, a tool_result user line, an Edit tool_use with `file_path`.
- [ ] **Step 2: Write failing tests:**
  - `merges split response lines into one record` → one usage record with `output === 448`
  - `dedupes the same response across files` → usage count for that key is 1
  - `skips malformed lines` → resolves, no throw
  - `drops records outside the year window` → no record with year 2025
  - `keeps max cost-state per session` → one cost record, `usd === 0.25`
  - `extracts prompts and slash commands, ignores tool results` → 2 prompts, one with `slash === 'mcp'`
  - `collects edited file paths and tool names`
- [ ] **Step 3:** Run `node --test tests/read-logs.test.mjs` → FAIL.
- [ ] **Step 4:** Implement with `readline` streaming per file (logs total several GB; never `readFileSync` whole tree into memory at once).
- [ ] **Step 5:** Tests PASS. Sanity run on real data: `node -e "import('./plugins/claude-wrapped/scripts/lib/read-logs.mjs').then(async m=>console.log((await m.readRecords(process.env.HOME+'/.claude/projects',{from:new Date(2026,0,1),to:new Date(2026,11,31,23,59,59)})).length))"` → a positive number within ~1 min.
- [ ] **Step 6:** Commit `feat: read and dedupe session logs`.

### Task 3: Stats aggregation and persona

**Files:**
- Create: `plugins/claude-wrapped/scripts/lib/stats.mjs`, `plugins/claude-wrapped/scripts/lib/persona.mjs`
- Test: `tests/stats.test.mjs`, `tests/persona.test.mjs`

**Interfaces:**
- Consumes: `Record[]` (Task 2).
- Produces: `computeStats(records: Record[], { year: number, lang: 'fr'|'en', now?: Date }): Stats` (with `previous: null`, `persona` filled); `pickPersona(stats: Stats): string`.

Rules: sessions = distinct sessionId over usage records (sidechain included under parent session id). Active day = local date with ≥ 1 usage record. Coverage `from` = first active day, `partial = from > Jan 1 + 6 days`. `filesTouched` = distinct file paths. `agents` = count of `Agent`/`Task` tool uses. `webSearches` = count of `WebSearch` tool uses. `skills` from `skill` field (null if no record has one, ditto `mcpServer`; MCP server also derivable from `mcp__<server>__<tool>` names). `cost`/`lines` null when no cost record. `nightShare` = usage records with local hour 0–4 / all. favWord: most frequent lowercase word ≥ 5 letters in prompt texts excluding a fr+en stopword list and words seen in fewer than 3 prompts; null if none.

Persona rules (first match wins; thresholds are the builder's starting point, keep them as named constants):
`nightShare ≥ 0.25` → night-owl · `agents / sessions ≥ 1` → delegator · `webSearches / sessions ≥ 2` → explorer · `lines.added ≥ 50_000` → builder · `(mcpServers?.length ?? 0) ≥ 5` → tool-wizard · `streak.days ≥ 30` → marathoner · else balanced.

- [ ] **Step 1: Write failing tests** with hand-built records:
  - `totals tokens across all four types plus thinking separately` (total = input+output+cacheWrite+cacheRead)
  - `computes longest streak across a month boundary` (Jan 30, 31, Feb 1, Feb 3 → `{ days: 3, from: '2026-01-30', to: '2026-02-01' }`)
  - `marks coverage partial when logs start in October`
  - `ranks top 5 projects by tokens using cwd basename`
  - `model shares sum to 1`
  - `missing optional fields yield null` (no cost/skill/mcp → `cost === null`, `lines === null`, `skills === null`)
  - `peak hour and weekday use local time` (weekday 0 = Monday)
  - `favWord ignores stopwords and rare words`
  - persona: one test per rule + `balanced` fallback
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: compute yearly stats and persona`.

### Task 4: Snapshot and demo data

**Files:**
- Create: `plugins/claude-wrapped/scripts/lib/snapshot.mjs`, `plugins/claude-wrapped/scripts/lib/demo.mjs`
- Test: `tests/snapshot.test.mjs`

**Interfaces:**
- Produces: `toSnapshot(stats): Snapshot` (= `{ schema: 1, year, coverage, activeDays, sessions, tokens, cost, lines, filesTouched, topProject: projects[0]?.name ?? null, topModel, streak, prompts: { count }, persona }`); `loadSnapshot(dir, year): Snapshot|null`; `saveSnapshot(dir, stats, { force }): { saved: boolean, reason?: 'less-coverage' }`; `compare(stats, prev: Snapshot): { key, current, previous, delta /* ratio, e.g. 1.8 = +180% */ }[]` for keys `tokens.total, sessions, activeDays, streak.days, lines.added, prompts.count` (skip pairs where either side is null or previous is 0); `demoStats(year, lang): Stats` (includes `previous`, a 12-digit token total, a 28-char project name, all optional fields present).

- [ ] **Step 1: Write failing tests:**
  - `saves then loads a snapshot`
  - `refuses to overwrite a snapshot with fewer days or tokens` → `{ saved: false, reason: 'less-coverage' }`, file unchanged
  - `force overwrites`
  - `loadSnapshot returns null for missing or invalid file`
  - `compare computes ratios and skips null or zero previous`
  - `demoStats passes the same shape checks as computeStats output` (every Stats key present)
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (write via temp file + rename). **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: yearly snapshot with overwrite guard, demo stats`.

### Task 5: i18n, render and CLI

**Files:**
- Create: `plugins/claude-wrapped/scripts/lib/i18n.mjs`, `plugins/claude-wrapped/scripts/lib/render.mjs`, `plugins/claude-wrapped/scripts/wrapped.mjs`, `plugins/claude-wrapped/web/template.html` (placeholder `/*__DATA__*/`, `/*__FONTS__*/`, `/*__SCRIPTS__*/`), `plugins/claude-wrapped/fonts/` (Archivo Black 400 and Figtree 400/800 latin woff2 from `https://cdn.jsdelivr.net/npm/@fontsource/<font>@<pinned>/files/…`, plus OFL texts)
- Test: `tests/render.test.mjs`, `tests/cli.test.mjs`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces:
  - `SLIDE_IDS = ['intro','tokens','cost','code','projects','model','tools','rhythm','streak','persona','prompts','versus','recap']`
  - `t(lang, key, vars?): string` — labels (slide titles, buttons `images|video|public|play|pause`, units, weekday/month names) and `defaultCaption(lang, slideId, stats): string`, `personaText(lang, id): { name, description }`, `equivalence(lang, tokens): string` (War and Peace ≈ 780 000 tokens — `// shortcut: rough constant, refine if someone complains`).
  - `visibleSlides(stats): string[]` — drops `cost`/`code` when null, `versus` when `previous` null, `prompts` when `count === 0`.
  - `renderPage(stats, captions|null, { lang }): string` — full HTML; injects `window.WRAPPED = { stats, captions /* merged with defaults per key */, labels, slides: visibleSlides(stats) }`.
  - CLI: `node wrapped.mjs stats [year] [--lang fr|en] [--out DIR] [--demo] [--force] [--json]` → writes `<out>/stats.json`, saves snapshot (not with `--demo`), prints `{ out, statsPath, captionsPath, lang, year, summary: {...}, coverage, snapshot: {saved, reason?} }`; no usage → prints `{ "error": "no-usage", year }`, exit 2, writes nothing. `--json` prints stats only, writes nothing.
    `node wrapped.mjs render <out> [--lang fr|en]` → reads `stats.json` + optional `captions.json`, writes `<out>/index.html`, prints `{ page }`.
  - captions.json shape: `{ "slides": { "<slideId>": "text" }, "persona": { "name": "…", "description": "…" } }`.

- [ ] **Step 1: Write failing tests:**
  - `every i18n key exists in fr and en` (walk both tables, same key sets)
  - `render falls back per missing caption key` (captions with only `tokens` → `WRAPPED.captions.slides.cost` equals default)
  - `render ignores invalid captions.json`
  - `visibleSlides drops versus without previous and cost when null`
  - `page is self-contained` (no `http://`/`https://` `src=` or `href=` in output; contains `@font-face` with `data:font/woff2;base64,`)
  - `stats exits 2 with no-usage error` (spawn CLI with `CLAUDE_CONFIG_DIR` → empty temp dir)
  - `stats --demo then render writes index.html` (temp `--out`)
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement; `template.html` holds only the canvas, the control bar and the inlined script slots. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: bilingual render pipeline and CLI`.

### Task 6: Web player — engine, palettes and the 13 slides

**Files:**
- Create: `plugins/claude-wrapped/web/draw.js`, `plugins/claude-wrapped/web/slides.js`, `plugins/claude-wrapped/web/player.js`
- Modify: `plugins/claude-wrapped/scripts/lib/render.mjs` (inline the three files in order draw → slides → player → export)

**Interfaces:**
- Consumes: `window.WRAPPED` (Task 5).
- Produces (globals, browser): `PALETTES: { bg, accent, blobA, blobB, ink }[]` (13 entries, one per slide id, AA-checked); `fitText(ctx, text, maxW, maxPx, font): number`; `countUp(value, t): number` (eased, returns final when `t ≥ 1` or reduced motion); `drawSlide(ctx, slideId, t /* seconds since slide start */, format /* 'story'|'post' */, opts /* { publicMode, reducedMotion, lang } */): void` — pure w.r.t. inputs (same args → same pixels), required by Task 7.
- Player: canvas sized to 9:16 fitted to viewport (post preview not needed on screen); segmented progress bar; tap right/left half or →/← to navigate; hold/space to pause; 6 s per slide auto-advance (off in reduced motion); control bar: Public toggle, Images, Video, language shown read-only.

- [ ] **Step 1:** Implement draw.js primitives, then slides.js one draw function per slide id following the spec's slide list (heatmap on `rhythm`, bars for `projects`/`model`, delta arrows on `versus` (plus a "different coverage" note when `coverage.days` differs from `previous.coverage.days` by > 30), grid summary on `recap`, coverage line on `intro` when `coverage.partial`). Public mode substitutions from Global Constraints happen inside `drawSlide`.
- [ ] **Step 2:** `node plugins/claude-wrapped/scripts/wrapped.mjs stats 2026 --demo --lang fr --out /tmp/…/demo && … render …` then open the page with the T3 preview tools (`preview_open` on the file, `preview_resize` 390×844 and 1440×900, light and dark appearance, `preview_snapshot`). Check: every slide readable, long project name and 12-digit number fit, no overlap with progress bar, palettes differ per slide.
- [ ] **Step 3:** Toggle reduced motion (`preview_set_appearance` / emulate) → final values shown, no auto-advance.
- [ ] **Step 4:** Repeat Step 2 with `--lang en` and with real data (no `--demo`).
- [ ] **Step 5:** Commit `feat: canvas story player with 13 pop slides`.

### Task 7: Exports (PNG story/post, video) and public mode

**Files:**
- Create: `plugins/claude-wrapped/web/export.js`

**Interfaces:**
- Consumes: `drawSlide` (Task 6), `WRAPPED.slides`.
- Produces: `exportImages(format: 'story'|'post'|'both')` — renders each visible slide at `t = 999` (final state) on an offscreen canvas 1080×1920 or 1080×1080 and downloads `wrapped-<year>-<nn>-<slideId>-<format>.png` via `canvas.toBlob` + object URL; `exportVideo()` — offscreen 1080×1920 canvas, `captureStream(30)`, `MediaRecorder` with first supported of `video/mp4;codecs=avc1`, `video/webm;codecs=vp9`, `video/webm`; plays all slides at 4 s each; downloads `wrapped-<year>.mp4|webm`; shows progress and a cancel button. Both respect the Public toggle (ON by default).

- [ ] **Step 1:** Implement; disable buttons while an export runs; show an explanatory message if `MediaRecorder` is unavailable.
- [ ] **Step 2:** In the preview browser: click Images (both) → 2 × N files; check one story and one post PNG visually (post is recomposed, not cropped). Click Video → file plays to the end, vertical 1080×1920.
- [ ] **Step 3:** Public ON: project names read "Projet A…", no branch/path/favourite word on any slide or PNG; Public OFF: real names.
- [ ] **Step 4:** Commit `feat: in-browser PNG and video export with public mode`.

### Task 8: Skill, README, end-to-end

**Files:**
- Create: `plugins/claude-wrapped/skills/wrapped/SKILL.md`, `README.md` (+ `docs/preview.png` from a demo PNG)

**Interfaces:**
- Consumes: CLI (Task 5).

SKILL.md frontmatter: `name: wrapped`, `description` (fr/en year-in-review of Claude Code usage), `argument-hint: "[year] [--lang fr|en] [--demo] [--force]"`, `disable-model-invocation: true`, `allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/../../scripts/wrapped.mjs" *)`, Write. Body, in order:
1. Detect session language → pass `--lang`. Run `stats $ARGUMENTS`. Node missing → say Node ≥ 18 is required, stop. `error: no-usage` → say so, suggest `--demo`.
2. Read `stats.json`; write `captions.json` next to it: one short, funny, kind line per visible slide id and a persona `{name, description}` for `stats.persona`; **never name a project, client, branch or path**; never invent numbers — only reuse values present in stats.
3. Run `render <out> --lang …`.
4. Reply: headline numbers, page path; if `coverage.partial`, explain `cleanupPeriodDays` and **offer** to set it to 400 in `settings.json` (change only on yes, keep other keys); if `snapshot.saved === false`, explain the guard and `--force`; open the page with `xdg-open`/`open`/`start` only if a display is available (`$DISPLAY`/`$WAYLAND_DISPLAY` on Linux), otherwise give the path.

- [ ] **Step 1:** Write SKILL.md and README (install via `/plugin marketplace add Haiko333/claude-wrapped` + `/plugin install claude-wrapped@claude-wrapped`, local test via `claude --plugin-dir ./plugins/claude-wrapped`, options table, privacy note, retention tip, credits/OFL, "not affiliated with Spotify or Anthropic").
- [ ] **Step 2:** `claude plugin validate .` (if available) → no errors. `node --test tests/` → all PASS.
- [ ] **Step 3:** End-to-end in a real session: `claude --plugin-dir ./plugins/claude-wrapped`, run `/claude-wrapped:wrapped 2026`, confirm captions.json written without proper names, page opens/renders, snapshot `~/.claude/wrapped/2026.json` exists; run again → guard behaves.
- [ ] **Step 4:** Commit `docs: skill, README and preview`. Publishing (GitHub repo creation, push) only after the user says so.
