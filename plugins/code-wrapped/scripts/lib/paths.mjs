import os from 'node:os';
import path from 'node:path';

export const configDir = (env = process.env) =>
  env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

export const wrappedDir = (env = process.env) => path.join(configDir(env), 'wrapped');

export const outDir = (year, env = process.env) => path.join(wrappedDir(env), String(year));
