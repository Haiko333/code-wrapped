---
name: wrapped
description: Year-in-review of your Claude Code usage as animated stories with PNG/video export, in French or English. Bilan annuel de ton usage de Claude Code en stories animées.
argument-hint: "[year] [--lang fr|en] [--demo] [--force]"
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/../../scripts/wrapped.mjs" *), Write
---

Generate the user's Claude Code Wrapped. The script computes every number; you only write short texts.

## 1. Compute the stats

Pick the language of this conversation (`fr` or `en`) and run, unless the arguments already contain `--lang`:

```
node "${CLAUDE_SKILL_DIR}/../../scripts/wrapped.mjs" stats $ARGUMENTS --lang <fr|en>
```

- Command not found / Node missing: say Node 18 or newer is required, then stop.
- `"error": "no-usage"`: say there is no Claude Code usage for that year, suggest `--demo`, then stop.
- Any other `"error"` (`bad-arg`, `bad-year`, `no-stats`): tell the user what went wrong and the accepted arguments (`[year]` as four digits, `--lang fr|en`, `--out DIR`, `--demo`, `--force`), then stop.
- If the arguments contain `--json`: the output is the full stats object. Give a short summary of it (tokens, sessions, active days, streak, top model, persona) and stop: no captions, no render.
- Otherwise the JSON output gives `out`, `statsPath`, `captionsPath`, `summary`, `coverage` and `snapshot`.

## 2. Write the captions

Read `statsPath` (`stats.json`) and write `captionsPath` (`captions.json`, next to it) in the chosen language:

```json
{
  "slides": { "intro": "...", "tokens": "...", "cost": "...", "code": "...", "projects": "...", "model": "...", "tools": "...", "rhythm": "...", "streak": "...", "persona": "...", "prompts": "...", "versus": "...", "recap": "..." },
  "persona": { "name": "...", "description": "..." }
}
```

- Write all 13 slide ids (unused ones are ignored). One line each: short, funny, kind, at most 90 characters.
- `persona`: a fun profile that fits `stats.persona` and the numbers. `name` at most 24 characters, `description` one or two short sentences.
- Never name a project, client, branch or path. Tool, skill, MCP server and model names are fine.
- Never quote `prompts.favWord`, any `projects[].name`, `previous.topProject`, a branch or a path, even when it looks like an ordinary word: captions end up in public exports.
- Never invent numbers: reuse only values present in `stats.json`, exactly as they are, formatted for the language (fr: `1 234`, `12 %`; en: `1,234`, `12%`).

## 3. Render the page

```
node "${CLAUDE_SKILL_DIR}/../../scripts/wrapped.mjs" render <out> --lang <fr|en>
```

It prints `{ "page": "<path>/index.html" }`.

## 4. Reply

- Give the headline numbers from `summary` (tokens, sessions, active days, streak, top model, persona) and the page path.
- If `coverage.partial` is true: explain that Claude Code deletes old logs after `cleanupPeriodDays` (30 days by default) so earlier months are missing, and **offer** to set it to 400 in the Claude config dir's `settings.json` (`$CLAUDE_CONFIG_DIR` or `~/.claude`). Change it only after a yes, keeping all other keys.
- If `snapshot.saved` is false with reason `less-coverage`: explain that a fresh run covering less than the saved snapshot does not overwrite it, and that `--force` does.
- If the reason is `newer-schema`: explain that the saved snapshot was written by a newer version of the plugin and is kept; update the plugin, or pass `--force` to overwrite it anyway.
- Open the page with `xdg-open` (Linux, only if `$DISPLAY` or `$WAYLAND_DISPLAY` is set), `open` (macOS) or `start` (Windows). With no display, just give the path.
