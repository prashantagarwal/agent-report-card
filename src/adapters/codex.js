// Codex CLI writes one "rollout" JSONL per session under ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl
// (or $CODEX_HOME/sessions; older runs may sit in archived_sessions). Lines look like
// {timestamp, type: 'session_meta'|'turn_context'|'response_item'|'event_msg', payload:{...}}.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { walk, eachJsonLine, toMs, newSession, addTokens } from '../util.js';

export const id = 'codex';
export const label = 'Codex';

export function roots(env = process.env) {
  const base = env.CODEX_HOME || path.join(env.HOME || os.homedir(), '.codex');
  return ['sessions', 'archived_sessions'].map((d) => path.join(base, d)).filter((d) => fs.existsSync(d));
}

function exitCodeOf(output) {
  if (output == null) return null;
  if (typeof output === 'object') return output.metadata?.exit_code ?? output.exit_code ?? null;
  const s = String(output);
  try { const j = JSON.parse(s); return j?.metadata?.exit_code ?? j?.exit_code ?? null; } catch { /* plain text */ }
  const m = s.match(/(?:exit code|Exit code|exit_code)[:\s]+(-?\d+)/);
  return m ? Number(m[1]) : null;
}

function patchFiles(input) {
  const out = [];
  const re = /\*\*\* (?:Update|Add|Delete) File: (.+)/g;
  let m;
  while ((m = re.exec(String(input || '')))) out.push(m[1].trim());
  return out;
}

function isNoisePrompt(t) {
  const s = (t || '').trimStart();
  return !s || s.startsWith('<environment_context>') || s.startsWith('<user_instructions>') || s.startsWith('# AGENTS.md');
}

export async function load({ dirs } = {}) {
  const files = (dirs || roots()).flatMap((d) => walk(d, (n) => n.endsWith('.jsonl')));
  const sessions = new Map();
  for (const file of files) {
    let s = null;
    let model = null;
    let prevTotal = null;
    let sawUserEvent = false;
    const pendingUserItems = [];
    const calls = new Map();
    await eachJsonLine(file, (o) => {
      const p = o.payload || {};
      const ts = toMs(o.timestamp);
      if (!s) {
        const sid = (o.type === 'session_meta' && p.id) || path.basename(file, '.jsonl');
        if (sessions.has(sid)) { s = sessions.get(sid); } else { s = newSession(id, sid); sessions.set(sid, s); }
      }
      switch (o.type) {
        case 'session_meta':
          if (p.cwd) s.project = p.cwd;
          if (p.model) model = p.model;
          break;
        case 'turn_context':
          if (p.model) model = p.model;
          if (p.cwd && !s.project) s.project = p.cwd;
          break;
        case 'event_msg':
          if (p.type === 'user_message') {
            sawUserEvent = true;
            if (!isNoisePrompt(p.message)) s.events.push({ type: 'prompt', ts, text: p.message });
          } else if (p.type === 'turn_aborted') {
            if (!p.reason || /interrupt/i.test(p.reason)) s.events.push({ type: 'interrupt', ts });
          } else if (p.type === 'token_count' && p.info?.total_token_usage) {
            const t = p.info.total_token_usage;
            const tot = t.total_tokens ?? (t.input_tokens + t.output_tokens);
            if (prevTotal !== null && tot === prevTotal) break; // repeated emit
            const prev = prevTotal === null ? null : s._lastUsage;
            const d = (k) => (t[k] || 0) - (prev ? prev[k] || 0 : 0);
            // Codex input_tokens includes cached ones; keep them apart like Claude's numbers.
            addTokens(s, model, { input: d('input_tokens') - d('cached_input_tokens'), cacheRead: d('cached_input_tokens'), output: d('output_tokens') });
            s._lastUsage = t; prevTotal = tot;
          }
          break;
        case 'response_item':
          if (p.type === 'message' && p.role === 'assistant') {
            s.events.push({ type: 'reply', ts, model });
          } else if (p.type === 'message' && p.role === 'user') {
            // Older rollouts have no user_message events; keep these as a fallback.
            const text = (p.content || []).map((c) => c.text || '').join('\n');
            if (!isNoisePrompt(text)) pendingUserItems.push({ type: 'prompt', ts, text });
          } else if (p.type === 'function_call' || p.type === 'custom_tool_call' || p.type === 'local_shell_call') {
            const name = p.name || (p.type === 'local_shell_call' ? 'shell' : 'tool');
            const files = name === 'apply_patch' ? patchFiles(p.input ?? p.arguments) : [];
            const evs = (files.length ? files : [null]).map((file) => ({ type: 'tool', ts, name, model, file, error: false, rejected: false }));
            s.events.push(...evs);
            if (p.call_id) calls.set(p.call_id, evs);
          } else if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output') {
            const evs = calls.get(p.call_id);
            if (!evs) break;
            const out = p.output;
            const text = typeof out === 'string' ? out : JSON.stringify(out || '');
            const rejected = /rejected by user|user (?:denied|declined)|aborted by user/i.test(text);
            const code = exitCodeOf(out);
            for (const ev of evs) { if (rejected) ev.rejected = true; else if (code !== null && code !== 0) ev.error = true; }
          }
          break;
      }
    });
    if (s && !sawUserEvent) s.events.push(...pendingUserItems);
    if (s) delete s._lastUsage;
  }
  for (const s of sessions.values()) s.events.sort((a, b) => a.ts - b.ts);
  return [...sessions.values()].filter((s) => s.events.length);
}
