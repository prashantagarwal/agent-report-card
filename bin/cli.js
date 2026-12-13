#!/usr/bin/env node
// agent-report-card: grade your coding agents on your own local session logs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// node:sqlite prints an "experimental" warning on some Node versions; it's noise for a CLI.
const origEmit = process.emitWarning;
process.emitWarning = (w, ...a) => (String(w?.message ?? w).includes('SQLite') ? undefined : origEmit.call(process, w, ...a));

const { loadAll, adapters, resolveHarnesses } = await import('../src/adapters/index.js');
const { compute } = await import('../src/metrics.js');
const { renderCard, compact, plural, THEMES } = await import('../src/card.js');
const { renderPage, caption } = await import('../src/page.js');
const { writeDemoLogs } = await import('../src/demo.js');

const HELP = `agent-report-card: a report card for your coding agents, graded on your own sessions.

Usage: npx agent-report-card [options]

  --year <yyyy>     Year to grade (default: this year)
  --all             Grade all history, not one year
  --name <name>     Put your name on the card ("Prashant's coding agents")
  --harness <ids>   Only grade these: ${adapters.map((a) => a.id).join(', ')} (comma list).
                    Default: every harness that has logs on this machine. --only works too.
  --claude-dir <p>  Claude Code projects folder (default ~/.claude/projects)
  --codex-dir <p>   Codex sessions folder (default ~/.codex/sessions)
  --cursor-db <p>   Cursor state.vscdb file (experimental)
  --out <dir>       Where to write the card (default ./agent-report-card)
  --png             Also save card.png using Chrome/Chromium if it's installed
  --json            Print the numbers as JSON instead
  --no-open         Don't open the page in your browser
  --demo            Use made-up sample logs to preview the card
  --theme NAME      Look of the card and report: cobalt (default), grape, cream, pop, dark, paper
  -v, --version     Print the version

Everything runs on your machine. Nothing is uploaded, and the card never shows prompts or project names.`;

function parseArgs(argv) {
  const o = { open: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '-h' || a === '--help') o.help = true;
    else if (a === '-v' || a === '--version') o.version = true;
    else if (a === '--year') o.year = Number(next());
    else if (a === '--all') o.all = true;
    else if (a === '--name') o.name = next();
    else if (a === '--harness' || a === '--harnesses' || a === '--only') o.only = next();
    else if (a === '--claude-dir') o.claude = next();
    else if (a === '--codex-dir') o.codex = next();
    else if (a === '--cursor-db') o.cursor = next();
    else if (a === '--out') o.out = next();
    else if (a === '--png') o.png = true;
    else if (a === '--json') o.json = true;
    else if (a === '--no-open') o.open = false;
    else if (a === '--demo') o.demo = true;
    else if (a === '--theme') o.theme = next();
    else { console.error(`Unknown option: ${a}\n\n${HELP}`); process.exit(2); }
  }
  return o;
}

function findChrome() {
  const c = process.env.CHROME_PATH ? [process.env.CHROME_PATH] : [];
  if (process.platform === 'darwin') c.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
  else if (process.platform === 'win32') for (const base of [process.env['PROGRAMFILES'], process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)) c.push(path.join(base, 'Google/Chrome/Application/chrome.exe'), path.join(base, 'Microsoft/Edge/Application/msedge.exe'));
  else c.push(...['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].flatMap((b) => (process.env.PATH || '').split(':').map((d) => path.join(d, b))));
  return c.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } });
}

function openInBrowser(file) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '""', file] : [file];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).unref(); } catch { /* no browser; the path is printed anyway */ }
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) { console.log(HELP); process.exit(0); }
if (opts.version) { console.log(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version); process.exit(0); }

// Pick a folder we can write to. macOS can refuse a Terminal access to Downloads, Desktop or Documents,
// which shows up as "uv_cwd EPERM" or EACCES; fall back to the home folder and say why.
function outputDir(requested) {
  let base = null;
  try { base = process.cwd(); } catch { /* the current folder can't be read */ }
  const tries = requested ? [path.resolve(base || os.homedir(), requested)] : [];
  if (!requested && base) tries.push(path.join(base, 'agent-report-card'));
  tries.push(path.join(os.homedir(), 'agent-report-card'));
  for (const dir of tries) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      if (!base || dir !== tries[0]) {
        console.error(`\n  Couldn't write to ${base ? 'this folder' : 'the current folder'} (your system blocked it), so the report is going to ${dir} instead.`);
        if (process.platform === 'darwin') console.error('  Tip: run it from your home folder (cd ~), or give your terminal access in System Settings > Privacy & Security > Files and Folders.');
      }
      return dir;
    } catch { /* try the next one */ }
  }
  console.error(`Couldn't create an output folder. Try --out with a folder you can write to, for example --out ${path.join(os.homedir(), 'agent-report-card')}`);
  process.exit(1);
}
try { opts.only = resolveHarnesses(opts.only); } catch (e) { console.error(e.message); process.exit(2); }

const year = opts.all ? null : opts.year || new Date().getFullYear();
const range = year ? { from: new Date(year, 0, 1).getTime(), to: new Date(year + 1, 0, 1).getTime() } : {};

let overrides = { 'claude-code': opts.claude, codex: opts.codex, cursor: opts.cursor };
let tmp = null;
if (opts.demo) {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arc-demo-'));
  overrides = await writeDemoLogs(tmp, { year: year || new Date().getFullYear(), ...(opts.only ? { harnesses: opts.only } : {}) });
}

const { sessions, found, notes } = await loadAll({ only: opts.only, overrides: Object.fromEntries(Object.entries(overrides).filter(([, v]) => v)) });
if (tmp) fs.rmSync(tmp, { recursive: true, force: true });

if (!sessions.length) {
  if (opts.only) console.error(`No logs found for ${opts.only.join(', ')} on this machine. Leave out --harness to use whatever is there.`);
  else console.error('No coding agent history found.\nLooked for Claude Code (~/.claude/projects), Codex (~/.codex/sessions) and Cursor (state.vscdb).\nTry --demo to preview the card, or point at your logs with --claude-dir / --codex-dir / --cursor-db.');
  for (const n of notes) console.error('  ' + n);
  process.exit(1);
}

const stats = compute(sessions, { ...range, name: opts.name || null });
if (!stats.tasks) {
  console.error(`Found history, but no tasks${year ? ` in ${year}` : ''}. Try --all or another --year.`);
  process.exit(1);
}
if (opts.json) { console.log(JSON.stringify({ year, ...stats }, null, 2)); process.exit(0); }

const out = outputDir(opts.out);
const theme = opts.theme || 'bold';
if (!THEMES[theme]) { console.error(`Unknown theme: ${theme}. Try ${Object.keys(THEMES).join(', ')}.`); process.exit(2); }
const svg = renderCard(stats, { year, theme });
fs.writeFileSync(path.join(out, 'card.svg'), svg);
fs.writeFileSync(path.join(out, 'index.html'), renderPage(stats, svg, { year, notes, theme }));
fs.writeFileSync(path.join(out, 'caption.txt'), caption(stats, year) + '\n');

let png = null;
if (opts.png) {
  const chrome = findChrome();
  if (!chrome) notes.push('No Chrome, Edge or Chromium found for --png. Use the Download PNG button on the page instead.');
  else {
    const target = path.join(out, 'card.png');
    const r = spawnSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--force-device-scale-factor=2', '--window-size=1200,675', `--screenshot=${target}`, '--default-background-color=00000000', pathToFileURL(path.join(out, 'card.svg')).href], { stdio: 'ignore', timeout: 30000 });
    if (r.status === 0 && fs.existsSync(target)) png = target; else notes.push('Chrome could not save card.png. Use the Download PNG button on the page instead.');
  }
}

// terminal summary
const pad = (s, n) => String(s).padEnd(n);
console.log(`\n  Agent report card${year ? ' ' + year : ''}${opts.demo ? ' (demo data)' : ''}\n`);
console.log('  ' + pad('', 30) + stats.columns.map((c) => pad(c.label, 23)).join(''));
stats.columns[0].subjects.forEach((s, i) => console.log('  ' + pad(s.name, 30) + stats.columns.map((c) => pad(`${c.subjects[i].letter} ${c.subjects[i].shown ? '(' + c.subjects[i].shown + ')' : ''}`, 23)).join('')));
console.log('  ' + pad('Overall', 30) + stats.columns.map((c) => pad(c.overall === 'Inc' ? 'Incomplete' : c.overall, 23)).join(''));
console.log('  ' + pad('Nickname', 30) + stats.columns.map((c) => pad(c.nickname, 23)).join(''));
if (stats.tips.length) {
  console.log('\n  To raise the grades:');
  for (const t of stats.tips.slice(0, 3)) console.log(`  - ${stats.columns.length > 1 ? t.agent + ': ' : ''}${t.short}`);
}
console.log(`\n  ${plural(stats.sessions, 'session')}, ${plural(stats.prompts, 'ask')}, ${compact(stats.tokens.total)} tokens from ${found.join(', ')}`);
for (const n of notes) console.log('  Note: ' + n);
console.log(`\n  Card and page: ${path.join(out, 'index.html')}${png ? `\n  PNG: ${png}` : ''}\n`);
if (opts.open) openInBrowser(path.join(out, 'index.html'));
