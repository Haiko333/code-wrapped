# Claude Code Wrapped

Your year with Claude Code as animated, shareable stories, in English or French. Tokens burned, what it would have cost, lines of code, top projects, favourite model and tools, your rhythm, your longest streak and a dev persona, with PNG and video export.

![Four demo stories: tokens, code, persona and recap](docs/preview.png)

Everything runs locally. The plugin reads your Claude Code logs, computes the numbers with a script (no number is ever made up by the model), and Claude only writes the short captions. No server, no account, no dependency, no Chrome or ffmpeg needed. Node.js 18 or newer is required.

## Install

```
/plugin marketplace add Haiko333/code-wrapped
/plugin install code-wrapped@code-wrapped
```

To try it from a clone without installing:

```
claude --plugin-dir ./plugins/code-wrapped
```

Then run:

```
/code-wrapped:wrapped            # current year
/code-wrapped:wrapped 2025
/code-wrapped:wrapped --demo     # fictional data, to see what it looks like
```

Claude writes the captions in the language of your session, then prints the headline numbers and the path of the page (`~/.claude/wrapped/<year>/index.html`). It opens the page if a display is available.

## Options

| Option | Meaning |
|---|---|
| `[year]` | Year to cover (default: the current year) |
| `--lang fr\|en` | Force the language (default: the language of the session) |
| `--demo` | Fictional data; no snapshot is saved, and the page goes to `~/.claude/wrapped/<year>-demo/` so your real page is never overwritten |
| `--force` | Overwrite the saved yearly snapshot even if the new run covers less |
| `--out DIR` | Output folder (default `~/.claude/wrapped/<year>/`) |
| `--json` | Print the stats as JSON only (script-level option) |

The page has buttons to export every slide as PNG (1080x1920 story and 1080x1080 post) and the stories as a vertical video (MP4 or WebM, depending on your browser). A **public mode** switch, on by default for exports, replaces project names with "Project A/B/C", and hides branches, paths and your favourite word. Skill, MCP server, agent and slash command names are kept.

## Privacy

- No third-party service, nothing uploaded by the plugin: logs are read from `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR`), output is a single local HTML file.
- To write the captions, Claude reads `stats.json` in your session like any other file, so its content goes to your model provider as session context. Claude is told never to name a project, client, branch or path.
- Cost and lines of code are minimums (only sessions that recorded a total count) and belong to the year each session started.
- A yearly snapshot is saved to `~/.claude/wrapped/<year>.json` so next year's edition can compare with it. A re-run that covers fewer days or tokens does not overwrite it unless you pass `--force`.

## Keep a full year of logs

Claude Code deletes old session logs after `cleanupPeriodDays` (30 days by default), so a Wrapped generated in December would only cover the last month. Set it in `~/.claude/settings.json`:

```json
{ "cleanupPeriodDays": 400 }
```

A small `SessionStart` hook warns you once per session when it is lower, and `/code-wrapped:wrapped` offers to set it for you (only if you say yes). If the logs start after January 1st, the page says so and nothing is extrapolated.

## En français

Installation :

```
/plugin marketplace add Haiko333/code-wrapped
/plugin install code-wrapped@code-wrapped
```

Utilisation : `/code-wrapped:wrapped` (année en cours), `/code-wrapped:wrapped 2025`, ou `--demo` pour voir un exemple avec des données fictives. Les textes sont écrits dans la langue de ta session (`--lang fr` pour forcer). Tout reste local : la page est un seul fichier HTML dans `~/.claude/wrapped/<année>/`, avec export PNG et vidéo et un mode public qui masque les noms de projets.

Conseil : Claude Code supprime les logs après 30 jours par défaut. Mets `"cleanupPeriodDays": 400` dans `~/.claude/settings.json` pour garder l'année entière.

## Credits

- Fonts [Archivo Black](https://fonts.google.com/specimen/Archivo+Black) and [Figtree](https://fonts.google.com/specimen/Figtree), under the SIL Open Font License 1.1 (files and licenses in `plugins/code-wrapped/fonts/`).
- Inspired by [claude-code-wrapped](https://github.com/raoufb3n/claude-code-wrapped) by raoufb3n; this plugin is an independent implementation.
- Not affiliated with Spotify or Anthropic.

MIT licensed.
