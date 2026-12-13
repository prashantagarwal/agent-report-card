// Claude Code keeps one JSONL transcript per session under ~/.claude/projects/<encoded-cwd>/<session>.jsonl
// (or $CLAUDE_CONFIG_DIR/projects, or ~/.config/claude/projects on some installs).
// Each line is an event: user / assistant / system / summary. We read only what we need for counts.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { walk, eachJsonLine, toMs, newSession, addTokens } from '../util.js';

export const id = 'claude-code';
export const label = 'Claude Code';

export function roots(env = process.env) {
  const home = env.HOME || os.homedir();
  const dirs = [];
  if (env.CLAUDE_CONFIG_DIR) for (const d of env.CLAUDE_CONFIG_DIR.split(',')) dirs.push(path.join(d.trim(), 'projects'));
  dirs.push(path.join(home, '.claude', 'projects'), path.join(home, '.config', 'claude', 'projects'));
  return [...new Set(dirs)].filter((d) => fs.existsSync(d));
}

const REJECTED = /user doesn't want to proceed with this tool use|tool use was rejected|user rejected/i;
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

function isNoisePrompt(text) {
  const t = text.trimStart();
  return !t || t.startsWith('<command-') || t.startsWith('<local-command') || t.startsWith('Caveat:') ||
    t.startsWith('<system-reminder>') || t.startsWith('<bash-') || t.startsWith('<user-memory-input>');
}

export async function load({ dirs } = {}) {
  const files = (dirs || roots()).flatMap((d) => walk(d, (n) => n.endsWith('.jsonl')));
  const sessions = new Map();   // sessionId -> session
  const seen = new Set();       // line uuids, so a resumed session copied into a new file counts once
  const usageSeen = new Set();  // message.id: one API reply can be split over several lines
  const toolById = new Map();

  for (const file of files) {
    await eachJsonLine(file, (o) => {
      if (o.uuid) { if (seen.has(o.uuid)) return; seen.add(o.uuid); }
      // A message you type while the agent is busy is stored as a queued_command attachment, not a user line.
      const queued = o.type === 'attachment' && o.attachment?.type === 'queued_command' && typeof o.attachment.prompt === 'string';
      if (o.type !== 'user' && o.type !== 'assistant' && !queued) return;
      const sid = o.sessionId || path.basename(file, '.jsonl');
      let s = sessions.get(sid);
      if (!s) { s = newSession(id, sid); sessions.set(sid, s); }
      if (!s.project && o.cwd) s.project = o.cwd;
      const ts = toMs(o.timestamp);
      const msg = o.message || {};
      const side = !!o.isSidechain; // sub-agent traffic: its "user" turns are written by the main agent
      if (queued) { if (!side && !isNoisePrompt(o.attachment.prompt)) s.events.push({ type: 'prompt', ts, text: o.attachment.prompt }); return; }
      if (o.isApiErrorMessage) return;

      if (o.type === 'assistant') {
        const model = msg.model && msg.model !== '<synthetic>' ? msg.model : null;
        const mid = msg.id || o.requestId || o.uuid;
        if (model && msg.usage && !usageSeen.has(mid)) {
          usageSeen.add(mid);
          const u = msg.usage;
          addTokens(s, model, { input: u.input_tokens, output: u.output_tokens, cacheRead: u.cache_read_input_tokens, cacheWrite: u.cache_creation_input_tokens });
        }
        const blocks = Array.isArray(msg.content) ? msg.content : [];
        if (model && !side && blocks.some((b) => b.type === 'text')) s.events.push({ type: 'reply', ts, model });
        for (const b of blocks) {
          if (b.type !== 'tool_use') continue;
          const inp = b.input || {};
          const ev = { type: 'tool', ts, name: b.name, model, file: EDIT_TOOLS.has(b.name) ? (inp.file_path || inp.notebook_path || null) : null, error: false, rejected: false, sub: side };
          s.events.push(ev);
          if (b.id) toolById.set(b.id, ev);
        }
        return;
      }

      // user line: a typed prompt, an interrupt marker, or tool results
      if (o.isMeta || o.isCompactSummary) return;
      const content = msg.content;
      const texts = [];
      if (typeof content === 'string') texts.push(content);
      else if (Array.isArray(content)) {
        for (const b of content) {
          if (b.type === 'tool_result') {
            const ev = toolById.get(b.tool_use_id);
            if (!ev) continue;
            const body = typeof b.content === 'string' ? b.content : Array.isArray(b.content) ? b.content.map((c) => c.text || '').join(' ') : '';
            if (REJECTED.test(body)) ev.rejected = true;
            else if (b.is_error) ev.error = true;
          } else if (b.type === 'text' && b.text) texts.push(b.text);
        }
      }
      if (side) return;
      for (const t of texts) {
        if (t.startsWith('[Request interrupted by user')) s.events.push({ type: 'interrupt', ts });
        else if (!isNoisePrompt(t)) s.events.push({ type: 'prompt', ts, text: t });
      }
    });
  }
  for (const s of sessions.values()) s.events.sort((a, b) => a.ts - b.ts);
  return [...sessions.values()].filter((s) => s.events.length);
}
