import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as claude from '../src/adapters/claude-code.js';
import * as codex from '../src/adapters/codex.js';
import * as cursor from '../src/adapters/cursor.js';
import { compute, isCorrection, tasksOf, scoreOf, letterOf, SUBJECTS, comment } from '../src/metrics.js';
import { renderCard, plural } from '../src/card.js';
import { renderPage } from '../src/page.js';
import { writeDemoLogs } from '../src/demo.js';
import { prettyModel } from '../src/util.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'arc-test-'));
const iso = (m) => new Date(Date.UTC(2026, 4, 1, 10, m)).toISOString();
const SECRET = 'SECRET-PROMPT-acme-merger-plan';

function claudeFixture(dir) {
  const p = path.join(dir, '-Users-me-code-secretproj');
  fs.mkdirSync(p, { recursive: true });
  const base = { sessionId: 's1', cwd: '/Users/me/code/secretproj', isSidechain: false, version: '2.1.40' };
  let n = 0;
  const L = (o) => JSON.stringify({ ...base, uuid: `u${n++}`, ...o });
  const asst = (m, id, content, usage) => L({ type: 'assistant', timestamp: iso(m), message: { id, role: 'assistant', model: 'claude-opus-4-5-20251101', content, usage } });
  const usage = { input_tokens: 10, output_tokens: 100, cache_read_input_tokens: 1000, cache_creation_input_tokens: 50 };
  const lines = [
    L({ type: 'user', timestamp: iso(0), message: { role: 'user', content: '<command-name>/clear</command-name>' } }),
    L({ type: 'user', timestamp: iso(1), message: { role: 'user', content: `Fix the login bug ${SECRET}` } }),
    // one API reply split over two lines with the same message id: usage must count once
    asst(2, 'm1', [{ type: 'text', text: 'Looking' }], usage),
    asst(2, 'm1', [{ type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: '/Users/me/code/secretproj/src/auth.ts' } }], usage),
    L({ type: 'user', timestamp: iso(3), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok', is_error: false }] } }),
    asst(4, 'm2', [{ type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'npm test' } }], usage),
    L({ type: 'user', timestamp: iso(5), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't2', content: 'Exit code 1', is_error: true }] } }),
    asst(6, 'm3', [{ type: 'text', text: 'Done' }], usage),
    L({ type: 'user', timestamp: iso(7), message: { role: 'user', content: 'No, that broke the build' } }),
    asst(8, 'm4', [{ type: 'tool_use', id: 't3', name: 'Write', input: { file_path: '/x/y.ts' } }], usage),
    L({ type: 'user', timestamp: iso(9), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't3', content: "The user doesn't want to proceed with this tool use. The tool use was rejected", is_error: true }] } }),
    L({ type: 'user', timestamp: iso(10), message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } }),
    L({ type: 'user', timestamp: iso(11), message: { role: 'user', content: 'ok try a different approach please' } }),
    asst(12, 'm5', [{ type: 'text', text: 'Done' }], usage),
    // a sub-agent's turns must not count as your prompts
    JSON.stringify({ ...base, isSidechain: true, uuid: 'side1', type: 'user', timestamp: iso(13), message: { role: 'user', content: 'Search the repo for auth' } }),
  ];
  fs.writeFileSync(path.join(p, 's1.jsonl'), lines.join('\n') + '\n');
  // the same session resumed into a second file repeats earlier lines: they must count once
  fs.writeFileSync(path.join(p, 's1-resumed.jsonl'), lines.slice(0, 4).join('\n') + '\n');
  return dir;
}

test('Claude Code adapter reads prompts, interrupts, tool results and tokens', async () => {
  const dir = claudeFixture(tmp());
  const [s] = await claude.load({ dirs: [dir] });
  const types = s.events.map((e) => e.type);
  assert.equal(types.filter((t) => t === 'prompt').length, 3);
  assert.equal(types.filter((t) => t === 'interrupt').length, 1);
  const tools = s.events.filter((e) => e.type === 'tool');
  assert.deepEqual(tools.map((t) => [t.name, t.error, t.rejected]), [['Edit', false, false], ['Bash', true, false], ['Write', false, true]]);
  assert.equal(tools[0].file, '/Users/me/code/secretproj/src/auth.ts');
  const tok = s.tokens['claude-opus-4-5-20251101'];
  assert.equal(tok.output, 500); // 5 distinct message ids x 100
  assert.equal(s.project, '/Users/me/code/secretproj');

  const tasks = tasksOf(s);
  assert.equal(tasks.length, 3);
  assert.equal(tasks[0].corrected, true);   // followed by "No, that broke the build"
  assert.equal(tasks[1].interrupted, true);
  assert.equal(tasks[1].rejected, 1);
  assert.equal(tasks[2].miss, false);
  assert.equal(tasks[0].missedAgainAfterFeedback, true);
});

function codexFixture(dir) {
  const d = path.join(dir, '2026', '05', '01');
  fs.mkdirSync(d, { recursive: true });
  const L = (m, type, payload) => JSON.stringify({ timestamp: iso(m), type, payload });
  const tc = (input, cached, output) => ({ type: 'token_count', info: { total_token_usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output, total_tokens: input + output } } });
  const lines = [
    L(0, 'session_meta', { id: 'cx1', cwd: '/Users/me/code/api' }),
    L(0, 'turn_context', { model: 'gpt-5.1-codex', cwd: '/Users/me/code/api' }),
    L(1, 'response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: '<environment_context>cwd</environment_context>' }] }),
    L(1, 'response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Add pagination' }] }),
    L(1, 'event_msg', { type: 'user_message', message: 'Add pagination' }),
    L(2, 'response_item', { type: 'function_call', name: 'shell', arguments: '{"command":["npm","test"]}', call_id: 'c1' }),
    L(3, 'response_item', { type: 'function_call_output', call_id: 'c1', output: JSON.stringify({ output: 'FAIL', metadata: { exit_code: 1 } }) }),
    L(3, 'event_msg', tc(1000, 800, 100)),
    L(3, 'event_msg', tc(1000, 800, 100)), // repeated emit, ignored
    L(4, 'response_item', { type: 'custom_tool_call', name: 'apply_patch', call_id: 'c2', input: '*** Begin Patch\n*** Update File: src/a.ts\n*** Add File: src/b.ts\n*** End Patch' }),
    L(5, 'response_item', { type: 'custom_tool_call_output', call_id: 'c2', output: JSON.stringify({ output: 'Success', metadata: { exit_code: 0 } }) }),
    L(5, 'response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Done' }] }),
    L(5, 'event_msg', tc(3000, 2000, 400)),
    L(6, 'event_msg', { type: 'user_message', message: 'still failing with the same error' }),
    L(7, 'response_item', { type: 'function_call', name: 'shell', arguments: '{}', call_id: 'c3' }),
    L(8, 'event_msg', { type: 'turn_aborted', reason: 'interrupted' }),
  ];
  fs.writeFileSync(path.join(d, 'rollout-2026-05-01T10-00-00-cx1.jsonl'), lines.join('\n') + '\n');
  return dir;
}

test('Codex adapter reads prompts, exit codes, patches, interrupts and token deltas', async () => {
  const dir = codexFixture(tmp());
  const [s] = await codex.load({ dirs: [dir] });
  const prompts = s.events.filter((e) => e.type === 'prompt').map((e) => e.text);
  assert.deepEqual(prompts, ['Add pagination', 'still failing with the same error']);
  const tools = s.events.filter((e) => e.type === 'tool');
  assert.deepEqual(tools.map((t) => [t.name, t.file, t.error]), [['shell', null, true], ['apply_patch', 'src/a.ts', false], ['apply_patch', 'src/b.ts', false], ['shell', null, false]]);
  assert.equal(s.events.filter((e) => e.type === 'interrupt').length, 1);
  assert.deepEqual(s.tokens['gpt-5.1-codex'], { input: 1000, cacheRead: 2000, output: 400, cacheWrite: 0 });
  const tasks = tasksOf(s);
  assert.equal(tasks[0].corrected, true);
  assert.equal(tasks[1].interrupted, true);
});

test('Cursor adapter reads chats from a state.vscdb copy (skipped without node:sqlite)', async (t) => {
  let sqlite;
  try { sqlite = await import('node:sqlite'); } catch { t.skip('node:sqlite not available'); return; }
  const file = path.join(tmp(), 'state.vscdb');
  const db = new sqlite.DatabaseSync(file);
  db.exec('CREATE TABLE cursorDiskKV (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)');
  const ins = db.prepare('INSERT INTO cursorDiskKV VALUES (?, ?)');
  const bubbles = [
    { bubbleId: 'b1', type: 1, text: 'Make the sidebar collapsible', createdAt: iso(1) },
    { bubbleId: 'b2', type: 2, text: '', createdAt: iso(2), toolFormerData: { name: 'edit_file', status: 'completed', rawArgs: '{"target_file":"src/Sidebar.tsx"}' }, tokenCount: { inputTokens: 500, outputTokens: 50 } },
    { bubbleId: 'b3', type: 2, text: '', createdAt: iso(3), toolFormerData: { name: 'run_terminal_cmd', status: 'cancelled', userDecision: 'rejected' } },
    { bubbleId: 'b4', type: 2, text: 'Done', createdAt: iso(4) },
    { bubbleId: 'b5', type: 1, text: "that's not what I asked", createdAt: iso(5) },
  ];
  for (const b of bubbles) ins.run(`bubbleId:cc1:${b.bubbleId}`, JSON.stringify(b));
  ins.run('composerData:cc1', JSON.stringify({ composerId: 'cc1', createdAt: Date.parse(iso(0)), lastUpdatedAt: Date.parse(iso(6)), modelConfig: { modelName: 'composer-1' }, fullConversationHeadersOnly: bubbles.map((b) => ({ bubbleId: b.bubbleId, type: b.type })) }));
  db.close();
  const [s] = await cursor.load({ dirs: [file] });
  assert.equal(s.events.filter((e) => e.type === 'prompt').length, 2);
  const tools = s.events.filter((e) => e.type === 'tool');
  assert.deepEqual(tools.map((x) => [x.file, x.rejected]), [['src/Sidebar.tsx', false], [null, true]]);
  assert.equal(s.tokens['composer-1'].input, 500);
  assert.equal(tasksOf(s)[0].corrected, true);
});

test('correction detection', () => {
  for (const t of ['No, keep the old API', 'that broke the build', 'still failing', 'why did you delete the tests?', 'revert that', "That's not what I asked"]) assert.ok(isCorrection(t), t);
  for (const t of ['Now add docs', 'Nothing else, thanks', 'Notice the header is fine, now do the footer', 'great, ship it']) assert.ok(!isCorrection(t), t);
});

test('grading scale', () => {
  const first = SUBJECTS.find((s) => s.key === 'firstTry');
  assert.equal(letterOf(scoreOf(first, 0.95)), 'A');
  assert.equal(letterOf(scoreOf(first, 0.5)), 'F');
  const tools = SUBJECTS.find((s) => s.key === 'toolErrors');
  assert.equal(letterOf(scoreOf(tools, 0.01)), 'A');
  assert.ok(scoreOf(tools, 0.1) < scoreOf(tools, 0.05));
});

test('teacher never criticises a B+ or better', () => {
  const subs = [{ key: 'firstTry', score: 95 }, { key: 'trust', score: 99 }, { key: 'toolErrors', score: 88 }];
  assert.match(comment(subs, { firstTry: 90, trust: 99.5, toolErrors: 80 }), /pleasure/);
});

test('model names', () => {
  assert.equal(prettyModel('claude-opus-4-5-20251101'), 'Opus 4.5');
  assert.equal(prettyModel('claude-3-5-sonnet-20241022'), 'Sonnet 3.5');
  assert.equal(prettyModel('gpt-5.1-codex'), 'GPT-5.1 Codex');
});

test('end to end on demo logs: card and page leak no prompts, paths or project names', async () => {
  const dir = tmp();
  const overrides = await writeDemoLogs(dir, { year: 2026 });
  const sessions = [...await claude.load({ dirs: [overrides['claude-code']] }), ...await codex.load({ dirs: [overrides.codex] })];
  // plant a secret prompt to prove it never reaches the output
  sessions[0].events.unshift({ type: 'prompt', ts: sessions[0].events[0].ts - 1000, text: SECRET });
  sessions.push(...await claude.load({ dirs: [claudeFixture(tmp())] }));
  const stats = compute(sessions, { from: Date.UTC(2026, 0, 1), to: Date.UTC(2027, 0, 1) });
  assert.ok(stats.columns.length >= 2);
  assert.ok(stats.tasks > 500);
  const svg = renderCard(stats, { year: 2026 });
  const html = renderPage(stats, svg, { year: 2026 });
  const others = ['dark', 'paper'].map((theme) => renderCard(stats, { year: 2026, theme }));
  for (const out of [svg, html, JSON.stringify(stats), ...others]) {
    assert.ok(!out.includes(SECRET));
    assert.ok(!out.includes('/Users/'));
    assert.ok(!out.includes('secretproj'));
    assert.ok(!/web-app|data-pipeline/.test(out));
  }
  assert.ok(!/https?:\/\//.test(html.replace('http://www.w3.org/2000/svg', '')), 'page loads nothing from the network');
});

test('typed-while-busy prompts count, API error lines do not', async () => {
  const p = path.join(tmp(), 'proj');
  fs.mkdirSync(p, { recursive: true });
  const base = { sessionId: 'q1', cwd: '/w', isSidechain: false, version: '2.1.42' };
  const lines = [
    { ...base, uuid: 'a', type: 'user', timestamp: iso(0), message: { role: 'user', content: 'add a test' } },
    { ...base, uuid: 'b', type: 'assistant', timestamp: iso(1), message: { id: 'r1', role: 'assistant', model: 'claude-opus-4-5-20251101', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 1, output_tokens: 1 } } },
    { ...base, uuid: 'c', type: 'attachment', timestamp: iso(2), attachment: { type: 'queued_command', prompt: 'also update the readme' } },
    { ...base, uuid: 'd', type: 'assistant', timestamp: iso(3), isApiErrorMessage: true, message: { id: 'r2', role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: 'API Error' }] } },
  ];
  fs.writeFileSync(path.join(p, 'q1.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  const [s] = await claude.load({ dirs: [path.dirname(p)] });
  assert.deepEqual(s.events.filter((e) => e.type === 'prompt').map((e) => e.text), ['add a test', 'also update the readme']);
  assert.ok(!Object.keys(s.tokens).includes('<synthetic>'));
});

test('thin data: no overall grade from too few subjects, and plurals read right', () => {
  assert.equal(plural(1, 'hour'), '1 hour');
  assert.equal(plural(2, 'hour'), '2 hours');
  assert.equal(plural(1, 'session'), '1 session');
  const t = 1_800_000_000_000;
  const events = [];
  for (let i = 0; i < 4; i++) events.push({ type: 'prompt', ts: t + i * 60e3, text: 'do a thing' }, { type: 'reply', ts: t + i * 60e3 + 1000 });
  const stats = compute([{ harness: 'claude-code', id: 'x', project: 'p', events, tokens: {} }], {});
  const col = stats.columns[0];
  assert.ok(col.gradedCount < 3);
  assert.equal(col.overall, 'Inc');
  for (const theme of ['bold', 'dark', 'paper']) {
    const svg = renderCard(stats, { theme });
    assert.ok(!/\b1 (hours|sessions|days|tasks)\b/.test(svg), theme);
  }
});

test('every agent gets a nickname, and tips name the weak grades with the right rules file', async () => {
  const dir = tmp();
  const overrides = await writeDemoLogs(dir, { year: 2026 });
  const sessions = [...await claude.load({ dirs: [overrides['claude-code']] }), ...await codex.load({ dirs: [overrides.codex] })];
  const stats = compute(sessions, { from: Date.UTC(2026, 0, 1), to: Date.UTC(2027, 0, 1) });
  for (const c of stats.columns) {
    assert.ok(c.nickname && c.nickname.length < 24);
    for (const tip of c.tips) {
      const sub = c.subjects.find((s) => s.key === tip.key);
      assert.ok(sub.score < 90, 'a tip only targets a grade below A-');
      if (/rules file|\.md/.test(tip.long)) assert.ok(tip.long.includes(c.harness === 'codex' ? 'AGENTS.md' : 'CLAUDE.md'));
    }
  }
  assert.ok(stats.tips.length >= 1);
  const svg = renderCard(stats, { year: 2026 });
  assert.ok(svg.includes('TO RAISE THE GRADE'));
  const html = renderPage(stats, svg, { year: 2026 });
  assert.ok(html.includes('How to raise the grades'));
});

test('--harness picks agents by name or alias and refuses unknown ones', async () => {
  const { resolveHarnesses, loadAll } = await import('../src/adapters/index.js');
  assert.deepEqual(resolveHarnesses('claude'), ['claude-code']);
  assert.deepEqual(resolveHarnesses('Claude Code, codex'), ['claude-code', 'codex']);
  assert.equal(resolveHarnesses(undefined), null);
  assert.equal(resolveHarnesses('all'), null);
  assert.throws(() => resolveHarnesses('gemini'), /Unknown harness/);
  const dir = tmp();
  const overrides = await writeDemoLogs(dir, { year: 2026, harnesses: ['claude-code', 'codex'] });
  const only = await loadAll({ only: ['claude-code'], overrides });
  assert.deepEqual(only.found, ['claude-code']);
  const auto = await loadAll({ overrides: { ...overrides, cursor: path.join(dir, 'missing.vscdb') } });
  assert.deepEqual(auto.found.sort(), ['claude-code', 'codex']);
});

test('every theme renders, and the report page uses it', () => {
  const t = 1_800_000_000_000;
  const events = [];
  for (let i = 0; i < 30; i++) events.push({ type: 'prompt', ts: t + i * 60e3, text: 'do a thing' }, { type: 'tool', ts: t + i * 60e3 + 500, name: 'Bash' }, { type: 'reply', ts: t + i * 60e3 + 1000 });
  const stats = compute([{ harness: 'claude-code', id: 'x', project: 'p', events, tokens: {} }], {});
  for (const theme of ['bold', 'cobalt', 'grape', 'cream', 'pop', 'dark', 'paper']) {
    const svg = renderCard(stats, { theme });
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), theme);
    const html = renderPage(stats, svg, { theme });
    assert.ok(html.includes('How to raise the grades') && html.includes('Subject by subject'), theme);
  }
});
