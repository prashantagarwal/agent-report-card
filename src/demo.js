// Writes made-up but realistically shaped logs for Claude Code, Codex and (if node:sqlite exists) Cursor,
// so `--demo` and the tests exercise the real parsers. Nothing here touches your real history.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const ASKS = [
  'Add retry with backoff to the fetch helper', 'Why is the login test flaky?', 'Refactor the billing service into smaller modules',
  'Write tests for the date parser', 'Make the sidebar collapsible on mobile', 'Bump the SDK and fix what breaks',
  'Explain what this migration does', 'Add pagination to the users endpoint', 'Find where we leak the db connection',
  'Port this script from bash to python', 'Clean up the eslint warnings in src/', 'Add a dark mode toggle',
  'Set up CI to run the e2e tests', 'Rename the config keys and update usages', 'Speed up the search query, it takes 4s',
];
const CORRECTIONS = [
  "No, that's not what I asked. Keep the old API.", 'That broke the build', 'still failing with the same error', 'why did you delete the tests?',
  'revert that, I only wanted the header changed', 'Not working, try again', 'you missed the second call site', 'I said use the existing helper',
];
const FOLLOWUPS = ['Nice. Now add docs for it', 'Great, commit this please', 'ok next: handle the empty state', 'thanks! can you also update the README', 'Looks good. Run the full test suite'];

// How each made-up agent behaves. The numbers only shape the demo; real grades come from your logs.
const PROFILES = {
  'claude-code': { sessions: 240, miss: 0.1, interrupt: 0.04, toolErr: 0.05, reject: 0.003, steps: 9, repeat: 0.15, models: [['claude-opus-4-5-20251101', 0.7], ['claude-sonnet-4-5-20250929', 0.3]] },
  codex: { sessions: 110, miss: 0.2, interrupt: 0.07, toolErr: 0.11, reject: 0, steps: 6, repeat: 0.28, models: [['gpt-5.1-codex', 0.8], ['gpt-5.1-codex-mini', 0.2]] },
  cursor: { sessions: 70, miss: 0.2, interrupt: 0.05, toolErr: 0.04, reject: 0.008, steps: 4, repeat: 0.3, models: [['claude-4.5-sonnet', 0.5], ['composer-1', 0.5]] },
};

function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }
function pickModel(r, models) { let x = r(); for (const [m, p] of models) { if ((x -= p) <= 0) return m; } return models[0][0]; }
function poisson(r, mean) { let l = Math.exp(-mean), k = 0, p = 1; do { k++; p *= r(); } while (p > l); return Math.max(0, k - 1); }

/** Plans sessions as a neutral script; each writer turns it into that harness's file format. */
function plan(r, profile, year) {
  const out = [];
  const start = Date.UTC(year, 0, 1), span = Date.UTC(year, 11, 10) - start;
  for (let s = 0; s < profile.sessions; s++) {
    let t = start + Math.floor(r() * span);
    const d = new Date(t);
    if ((d.getUTCDay() === 0 || d.getUTCDay() === 6) && r() < 0.6) t += 2 * 864e5; // mostly weekdays
    t = t - (t % 864e5) + (8 + Math.floor(r() * 14)) * 3.6e6 + Math.floor(r() * 3.6e6);
    const model = pickModel(r, profile.models);
    const tasks = [];
    const n = 2 + Math.floor(r() * 9);
    let missed = false;
    for (let k = 0; k < n; k++) {
      let ask;
      if (k === 0) ask = pick(r, ASKS);
      else if (missed && r() < (tasks[k - 1].wasCorrection ? profile.repeat + 0.55 : 0.75)) ask = pick(r, CORRECTIONS);
      else ask = r() < 0.5 ? pick(r, FOLLOWUPS) : pick(r, ASKS);
      const steps = [];
      let interrupted = false, rejected = false;
      const nSteps = poisson(r, profile.steps);
      for (let i = 0; i < nSteps; i++) {
        if (r() < profile.reject) { steps.push('reject'); rejected = true; break; }
        steps.push(r() < profile.toolErr ? 'error' : 'ok');
        if (r() < profile.interrupt / Math.max(1, profile.steps)) { interrupted = true; break; }
      }
      const willMiss = rejected || interrupted || r() < profile.miss;
      tasks.push({ ask, steps, interrupted, rejected, wasCorrection: CORRECTIONS.includes(ask) });
      missed = willMiss && !interrupted && !rejected ? true : willMiss;
    }
    out.push({ id: crypto.randomUUID(), t, model, project: pick(r, ['web-app', 'api', 'infra', 'mobile', 'data-pipeline']), tasks });
  }
  return out;
}

const FILES = ['src/api/client.ts', 'src/components/Sidebar.tsx', 'src/billing/invoice.ts', 'tests/parser.test.ts', 'README.md', 'src/db/pool.ts', 'scripts/sync.py'];

function writeClaude(dir, sessions, r) {
  for (const s of sessions) {
    const pdir = path.join(dir, `-Users-demo-code-${s.project}`);
    fs.mkdirSync(pdir, { recursive: true });
    const lines = [];
    let t = s.t, parent = null;
    const base = { isSidechain: false, userType: 'external', cwd: `/Users/demo/code/${s.project}`, sessionId: s.id, version: '2.1.40', gitBranch: 'main' };
    const push = (o) => { const uuid = crypto.randomUUID(); lines.push(JSON.stringify({ parentUuid: parent, ...base, ...o, uuid, timestamp: new Date(t).toISOString() })); parent = uuid; };
    for (const task of s.tasks) {
      push({ type: 'user', message: { role: 'user', content: task.ask } });
      t += 2000 + r() * 8000;
      for (const st of task.steps) {
        const id = 'toolu_' + crypto.randomBytes(8).toString('hex');
        const edit = r() < 0.4;
        const msgId = 'msg_' + crypto.randomBytes(8).toString('hex');
        push({ type: 'assistant', requestId: 'req_' + msgId, message: { id: msgId, type: 'message', role: 'assistant', model: s.model, content: [{ type: 'tool_use', id, name: edit ? 'Edit' : pick(r, ['Read', 'Bash', 'Grep']), input: edit ? { file_path: `/Users/demo/code/${s.project}/${pick(r, FILES)}`, old_string: 'a', new_string: 'b' } : { command: 'npm test' } }], usage: { input_tokens: 40 + Math.floor(r() * 300), output_tokens: 80 + Math.floor(r() * 900), cache_read_input_tokens: 20000 + Math.floor(r() * 60000), cache_creation_input_tokens: Math.floor(r() * 4000) } } });
        t += 1500 + r() * 20000;
        const content = st === 'reject'
          ? "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed."
          : st === 'error' ? 'Exit code 1\nError: test failed' : 'ok';
        push({ type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content, is_error: st !== 'ok' }] } });
        t += 500;
      }
      if (task.interrupted) push({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } });
      else if (!task.rejected) {
        const msgId = 'msg_' + crypto.randomBytes(8).toString('hex');
        push({ type: 'assistant', requestId: 'req_' + msgId, message: { id: msgId, type: 'message', role: 'assistant', model: s.model, content: [{ type: 'text', text: 'Done. Here is what changed.' }], usage: { input_tokens: 12, output_tokens: 300, cache_read_input_tokens: 40000, cache_creation_input_tokens: 1000 } } });
      }
      t += 30000 + r() * 240000;
    }
    fs.writeFileSync(path.join(pdir, `${s.id}.jsonl`), lines.join('\n') + '\n');
  }
}

function writeCodex(dir, sessions, r) {
  for (const s of sessions) {
    const d = new Date(s.t);
    const ddir = path.join(dir, String(d.getUTCFullYear()), String(d.getUTCMonth() + 1).padStart(2, '0'), String(d.getUTCDate()).padStart(2, '0'));
    fs.mkdirSync(ddir, { recursive: true });
    let t = s.t;
    const lines = [];
    const push = (type, payload) => lines.push(JSON.stringify({ timestamp: new Date(t).toISOString(), type, payload }));
    const cwd = `/Users/demo/code/${s.project}`;
    push('session_meta', { id: s.id, timestamp: new Date(t).toISOString(), cwd, originator: 'codex_cli_rs', cli_version: '0.63.0', instructions: null });
    push('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: `<environment_context>\n  <cwd>${cwd}</cwd>\n</environment_context>` }] });
    const usage = { input_tokens: 0, cached_input_tokens: 0, output_tokens: 0, reasoning_output_tokens: 0, total_tokens: 0 };
    for (const task of s.tasks) {
      push('turn_context', { cwd, approval_policy: 'on-request', sandbox_policy: { mode: 'workspace-write' }, model: s.model, effort: 'medium', summary: 'auto' });
      push('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: task.ask }] });
      push('event_msg', { type: 'user_message', message: task.ask, images: [] });
      t += 3000;
      for (const st of task.steps) {
        const call = 'call_' + crypto.randomBytes(6).toString('hex');
        push('response_item', { type: 'reasoning', summary: [], encrypted_content: 'gAAA' });
        if (r() < 0.35) {
          const f = pick(r, FILES);
          push('response_item', { type: 'custom_tool_call', status: 'completed', call_id: call, name: 'apply_patch', input: `*** Begin Patch\n*** Update File: ${f}\n@@\n-a\n+b\n*** End Patch` });
          t += 2000;
          push('response_item', { type: 'custom_tool_call_output', call_id: call, output: JSON.stringify({ output: st === 'error' ? 'patch failed to apply' : `Success. Updated the following files:\nM ${f}\n`, metadata: { exit_code: st === 'error' ? 1 : 0, duration_seconds: 0.1 } }) });
        } else {
          push('response_item', { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['bash', '-lc', 'npm test'], workdir: cwd }), call_id: call });
          t += 2000 + r() * 15000;
          push('response_item', { type: 'function_call_output', call_id: call, output: JSON.stringify({ output: st === 'error' ? 'FAIL tests/a.test.ts' : 'PASS', metadata: { exit_code: st === 'error' ? 1 : 0, duration_seconds: 3.2 } }) });
        }
        usage.input_tokens += 9000 + Math.floor(r() * 30000); usage.cached_input_tokens += 7000 + Math.floor(r() * 20000); usage.output_tokens += 200 + Math.floor(r() * 1500);
        usage.total_tokens = usage.input_tokens + usage.output_tokens;
        const snap = { ...usage };
        push('event_msg', { type: 'token_count', info: { total_token_usage: snap, last_token_usage: snap, model_context_window: 272000 }, rate_limits: null });
        push('event_msg', { type: 'token_count', info: { total_token_usage: snap, last_token_usage: snap, model_context_window: 272000 }, rate_limits: null });
      }
      if (task.interrupted) push('event_msg', { type: 'turn_aborted', reason: 'interrupted' });
      else {
        push('event_msg', { type: 'agent_message', message: 'Done.' });
        push('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Done. Tests pass.' }] });
      }
      t += 40000 + r() * 200000;
    }
    const stamp = new Date(s.t).toISOString().slice(0, 19).replace(/:/g, '-');
    fs.writeFileSync(path.join(ddir, `rollout-${stamp}-${s.id}.jsonl`), lines.join('\n') + '\n');
  }
}

async function writeCursor(file, sessions, r) {
  let sqlite;
  try { sqlite = await import('node:sqlite'); } catch { return false; }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new sqlite.DatabaseSync(file);
  db.exec('CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB); CREATE TABLE IF NOT EXISTS cursorDiskKV (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB);');
  const ins = db.prepare('INSERT INTO cursorDiskKV (key, value) VALUES (?, ?)');
  for (const s of sessions) {
    const headers = [];
    let t = s.t;
    const bubble = (b) => { const bid = crypto.randomUUID(); headers.push({ bubbleId: bid, type: b.type }); ins.run(`bubbleId:${s.id}:${bid}`, JSON.stringify({ _v: 3, bubbleId: bid, createdAt: new Date(t).toISOString(), ...b })); };
    for (const task of s.tasks) {
      bubble({ type: 1, text: task.ask });
      t += 3000;
      for (const st of task.steps) {
        const edit = r() < 0.45;
        bubble({ type: 2, text: '', toolFormerData: { tool: edit ? 7 : 15, name: edit ? 'edit_file' : 'run_terminal_cmd', status: st === 'error' ? 'error' : st === 'reject' ? 'cancelled' : 'completed', userDecision: st === 'reject' ? 'rejected' : 'accepted', rawArgs: JSON.stringify(edit ? { target_file: pick(r, FILES) } : { command: 'npm test' }) }, tokenCount: { inputTokens: 6000 + Math.floor(r() * 20000), outputTokens: 100 + Math.floor(r() * 800) }, modelInfo: { modelName: s.model } });
        t += 4000 + r() * 10000;
      }
      if (!task.interrupted && !task.rejected) bubble({ type: 2, text: 'Done, updated the component.', tokenCount: { inputTokens: 4000, outputTokens: 200 }, modelInfo: { modelName: s.model } });
      t += 30000 + r() * 200000;
    }
    ins.run(`composerData:${s.id}`, JSON.stringify({ _v: 10, composerId: s.id, createdAt: s.t, lastUpdatedAt: t, fullConversationHeadersOnly: headers, modelConfig: { modelName: s.model } }));
  }
  db.close();
  return true;
}

export async function writeDemoLogs(dir, { seed = 2026, year = new Date().getFullYear(), harnesses = ['claude-code', 'codex', 'cursor'] } = {}) {
  const r = rng(seed);
  const overrides = {};
  if (harnesses.includes('claude-code')) { const d = path.join(dir, 'claude', 'projects'); writeClaude(d, plan(r, PROFILES['claude-code'], year), r); overrides['claude-code'] = d; }
  if (harnesses.includes('codex')) { const d = path.join(dir, 'codex', 'sessions'); writeCodex(d, plan(r, PROFILES.codex, year), r); overrides.codex = d; }
  if (harnesses.includes('cursor')) { const f = path.join(dir, 'cursor', 'state.vscdb'); if (await writeCursor(f, plan(r, PROFILES.cursor, year), r)) overrides.cursor = f; }
  return overrides;
}
