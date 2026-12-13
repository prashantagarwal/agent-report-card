import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

/** Recursively list files under dir whose name passes `test`. Missing dirs give []. */
export function walk(dir, test, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, test, out);
    else if (e.isFile() && test(e.name)) out.push(p);
  }
  return out;
}

/** Stream a JSONL file, calling fn(obj) per parseable line. Bad lines are skipped. */
export async function eachJsonLine(file, fn) {
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line || line[0] !== '{') continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    fn(obj);
  }
}

export function toMs(ts) {
  if (ts == null) return NaN;
  if (typeof ts === 'number') return ts < 1e12 ? ts * 1000 : ts;
  return Date.parse(ts);
}

/** A new, empty normalized session. Every adapter produces these. */
export function newSession(harness, id) {
  return {
    harness,          // 'claude-code' | 'codex' | 'cursor' | ...
    id,
    project: null,    // local path; never written to the card unless --show-projects
    events: [],       // chronological: {type:'prompt'|'reply'|'interrupt'|'tool', ts, ...}
    tokens: {},       // model -> {input, output, cacheRead, cacheWrite}
  };
}

export function addTokens(session, model, t) {
  const m = model || 'unknown';
  const cur = session.tokens[m] || (session.tokens[m] = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
  cur.input += t.input || 0;
  cur.output += t.output || 0;
  cur.cacheRead += t.cacheRead || 0;
  cur.cacheWrite += t.cacheWrite || 0;
}

/** Make model ids short and readable: "claude-opus-4-5-20251101" -> "Opus 4.5", "gpt-5.1-codex" -> "GPT-5.1 Codex". */
export function prettyModel(m) {
  if (!m) return 'Unknown';
  const s = String(m).toLowerCase();
  const claude = s.match(/claude-(?:(\d+)(?:-(\d+))?-)?(opus|sonnet|haiku|fable)(?:-(\d{1,2})(?!\d)(?:-(\d{1,2})(?!\d))?)?/);
  if (claude) {
    const fam = claude[3][0].toUpperCase() + claude[3].slice(1);
    const major = claude[4] ?? claude[1];
    const minor = claude[4] ? claude[5] : claude[2];
    return major ? `${fam} ${major}${minor ? '.' + minor : ''}` : fam;
  }
  if (s.startsWith('gpt')) {
    return s.replace(/^gpt-?/, 'GPT-').replace(/-codex/, ' Codex').replace(/-(mini|max|high|low|medium)/g, (_, x) => ' ' + x[0].toUpperCase() + x.slice(1));
  }
  return String(m);
}

export const HARNESS_NAMES = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  cursor: 'Cursor',
};
