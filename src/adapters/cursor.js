// EXPERIMENTAL. Cursor keeps agent ("composer") chats in a SQLite file, state.vscdb, in its globalStorage
// folder. Table cursorDiskKV holds JSON values under keys like composerData:<chatId> and
// bubbleId:<chatId>:<bubbleId> (type 1 = you, type 2 = the agent). The layout is undocumented and
// changes between Cursor versions, so every field here is read defensively.
// Needs node:sqlite (Node 22.13+, or 22.5+ with --experimental-sqlite). Without it, Cursor is skipped.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { newSession, addTokens, toMs } from '../util.js';

export const id = 'cursor';
export const label = 'Cursor';
export const experimental = true;

export function roots(env = process.env) {
  const home = env.HOME || os.homedir();
  const candidates = [
    env.CURSOR_STATE_DB,
    path.join(home, 'Library', 'Application Support', 'Cursor', 'User', 'globalStorage', 'state.vscdb'),
    path.join(home, '.config', 'Cursor', 'User', 'globalStorage', 'state.vscdb'),
    env.APPDATA && path.join(env.APPDATA, 'Cursor', 'User', 'globalStorage', 'state.vscdb'),
  ];
  return candidates.filter((p) => p && fs.existsSync(p));
}

const REJECT = /reject|declin|cancel/i;
const ERROR = /error|fail/i;
const EDIT_TOOLS = /edit|write|create_file|apply|replace|delete_file|search_replace/i;

async function openDb(file) {
  let sqlite;
  try { sqlite = await import('node:sqlite'); } catch { return { error: 'needs Node 22.13 or newer to read Cursor' }; }
  // Copy first, so a running Cursor never sees us holding its file.
  const tmp = path.join(os.tmpdir(), `arc-cursor-${process.pid}-${Date.now()}.vscdb`);
  fs.copyFileSync(file, tmp);
  for (const ext of ['-wal', '-shm']) if (fs.existsSync(file + ext)) fs.copyFileSync(file + ext, tmp + ext);
  const db = new sqlite.DatabaseSync(tmp, { readOnly: true });
  return { db, cleanup: () => { try { db.close(); } catch {} for (const e of ['', '-wal', '-shm']) fs.rmSync(tmp + e, { force: true }); } };
}

export async function load({ dirs } = {}) {
  const out = [];
  const notes = [];
  for (const file of dirs || roots()) {
    const h = await openDb(file);
    if (h.error) { notes.push(h.error); continue; }
    try {
      const get = (key) => {
        const r = h.db.prepare('SELECT value FROM cursorDiskKV WHERE key = ?').get(key);
        if (!r) return null;
        try { return JSON.parse(typeof r.value === 'string' ? r.value : Buffer.from(r.value).toString('utf8')); } catch { return null; }
      };
      const rows = h.db.prepare("SELECT key, value FROM cursorDiskKV WHERE key LIKE 'composerData:%'").all();
      for (const row of rows) {
        let c;
        try { c = JSON.parse(typeof row.value === 'string' ? row.value : Buffer.from(row.value).toString('utf8')); } catch { continue; }
        if (!c) continue;
        const cid = c.composerId || row.key.slice('composerData:'.length);
        const s = newSession(id, cid);
        const start = toMs(c.createdAt);
        const end = toMs(c.lastUpdatedAt) || start;
        const chatModel = c.modelConfig?.modelName || null;
        // Newer builds list bubble ids in the chat record; older ones embed the bubbles as `conversation`.
        let bubbles = Array.isArray(c.conversation) && c.conversation.length ? c.conversation : null;
        if (!bubbles && Array.isArray(c.fullConversationHeadersOnly)) {
          bubbles = c.fullConversationHeadersOnly.map((hd) => get(`bubbleId:${cid}:${hd.bubbleId}`)).filter(Boolean);
        }
        if (!bubbles || !bubbles.length) continue;
        bubbles.forEach((b, i) => {
          // Many bubbles carry no time; spread them across the chat's lifetime in order.
          const ts = toMs(b.createdAt) || toMs(b.timingInfo?.clientStartTime) || (start + ((end - start) * i) / Math.max(1, bubbles.length - 1));
          const model = b.modelInfo?.modelName || chatModel || 'cursor';
          if (b.type === 1) {
            if (b.text && b.text.trim()) s.events.push({ type: 'prompt', ts, text: b.text });
          } else if (b.type === 2) {
            const tool = b.toolFormerData;
            if (tool && (tool.name || tool.tool)) {
              const status = String(tool.status || '') + ' ' + String(tool.userDecision || '');
              const rejected = REJECT.test(status);
              let file = null;
              const name = tool.name || String(tool.tool);
              if (EDIT_TOOLS.test(name)) {
                try { const a = typeof tool.rawArgs === 'string' ? JSON.parse(tool.rawArgs) : tool.rawArgs || tool.params || {}; file = a.target_file || a.file_path || a.relativeWorkspacePath || null; } catch {}
              }
              s.events.push({ type: 'tool', ts, name, model, file, rejected, error: !rejected && ERROR.test(String(tool.status || '')) });
            } else if (b.text && b.text.trim()) {
              s.events.push({ type: 'reply', ts, model });
            }
            if (b.tokenCount) addTokens(s, model, { input: b.tokenCount.inputTokens, output: b.tokenCount.outputTokens });
          }
        });
        s.events.sort((a, b) => a.ts - b.ts);
        if (s.events.length) out.push(s);
      }
    } catch (e) {
      notes.push(`could not read Cursor history (${e.message})`);
    } finally { h.cleanup(); }
  }
  out.notes = notes;
  return out;
}
