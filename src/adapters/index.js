// Adapter registry. To add a harness (Gemini CLI, OpenCode, Aider, ...), write a module that exports
// { id, label, roots(env) -> string[], load({dirs}) -> Session[] } producing the normalized session
// shape from util.js, and add it here. Metrics and the card never look at raw logs.
import * as claudeCode from './claude-code.js';
import * as codex from './codex.js';
import * as cursor from './cursor.js';

export const adapters = [claudeCode, codex, cursor];

const ALIASES = { claude: 'claude-code', 'claude-code': 'claude-code', claudecode: 'claude-code', cc: 'claude-code', codex: 'codex', 'codex-cli': 'codex', cursor: 'cursor' };

/** Turn "claude,codex" or ["Claude Code"] into adapter ids. Throws on a name it doesn't know. */
export function resolveHarnesses(input) {
  if (input == null) return null;
  const parts = (Array.isArray(input) ? input : String(input).split(',')).map((x) => String(x).trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean);
  if (!parts.length || parts.includes('all')) return null;
  const ids = [];
  for (const x of parts) {
    const id = ALIASES[x];
    if (!id) throw new Error(`Unknown harness "${x}". Use ${adapters.map((a) => a.id).join(', ')}.`);
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

export async function loadAll({ only, overrides = {} } = {}) {
  const sessions = [];
  const found = [];
  const notes = [];
  for (const a of adapters) {
    if (only && !only.includes(a.id)) continue;
    const dirs = overrides[a.id] ? [overrides[a.id]] : a.roots();
    if (!dirs.length) continue;
    try {
      const got = await a.load({ dirs });
      if (got.notes) notes.push(...got.notes.map((n) => `${a.label}: ${n}`));
      if (got.length) { sessions.push(...got); found.push(a.id); }
    } catch (e) {
      notes.push(`${a.label}: skipped (${e.message})`);
    }
  }
  return { sessions, found, notes };
}
