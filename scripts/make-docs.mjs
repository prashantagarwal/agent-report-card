// Rebuild the images in docs/ from demo data: node scripts/make-docs.mjs
// Writes SVGs; convert the card SVGs to PNG with any SVG renderer (CI does not need this).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeDemoLogs } from '../src/demo.js';
import { loadAll } from '../src/adapters/index.js';
import { compute } from '../src/metrics.js';
import { renderCard } from '../src/card.js';
import { renderPage } from '../src/page.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const docs = path.join(root, 'docs');
fs.mkdirSync(path.join(docs, 'themes'), { recursive: true });
const year = 2026;
const range = { from: new Date(year, 0, 1).getTime(), to: new Date(year + 1, 0, 1).getTime() };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arc-docs-'));
const { sessions } = await loadAll({ overrides: await writeDemoLogs(tmp, { year }) });
fs.rmSync(tmp, { recursive: true, force: true });
const stats = compute(sessions, { ...range, name: 'Alex' });
const one = compute(sessions.filter((s) => s.harness === 'claude-code'), { ...range, name: 'Alex' });

fs.writeFileSync(path.join(docs, 'card.svg'), renderCard(stats, { year, theme: 'cobalt' })); // convert to card.png
for (const theme of ['cobalt', 'grape', 'cream', 'pop', 'dark', 'paper']) fs.writeFileSync(path.join(docs, 'themes', `${theme}.svg`), renderCard(theme === 'grape' || theme === 'cream' ? one : stats, { year, theme }));
const page = renderPage(stats, renderCard(stats, { year }), { year }).replace('<div id="card">', '<p class="small" style="margin:-6px 0 16px">Sample made from made-up logs, so the numbers are not real. Run <code>npx agent-report-card</code> to see yours.</p>\n<div id="card">');
fs.writeFileSync(path.join(docs, 'sample-report.html'), page);

// An animated terminal recording, drawn as SVG so it stays sharp and small.
const out = execFileSync(process.execPath, [path.join(root, 'bin', 'cli.js'), '--demo', '--no-open', '--name', 'Alex', '--out', fs.mkdtempSync(path.join(os.tmpdir(), 'arc-out-'))], { encoding: 'utf8' })
  .split('\n').filter((l) => !/Card and page:/.test(l)).map((l) => l.replace(' (demo data)', '')).filter((l, i, a) => l.trim() || (a[i - 1] || '').trim());
while (!out[out.length - 1].trim()) out.pop();
const lines = ['$ npx agent-report-card --name Alex', ...out, '', '  Report: ./agent-report-card/index.html  (opens in your browser)'];
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const lh = 21, W = 980, H = 52 + lines.length * lh + 20;
const body = lines.map((l, i) => {
  const delay = i === 0 ? 0.2 : 1.2 + i * 0.09;
  const color = i === 0 ? '#FFE14D' : /^\s+(To raise|Overall|Nickname)/.test(l) ? '#B8F03C' : /^\s+-/.test(l) ? '#7CC8FF' : '#E8ECF4';
  return `<text x="22" y="${52 + i * lh}" fill="${color}" style="animation-delay:${delay.toFixed(2)}s">${esc(l)}</text>`;
}).join('\n');
fs.writeFileSync(path.join(docs, 'terminal.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="'JetBrains Mono','SFMono-Regular',Menlo,Consolas,monospace" font-size="14" xml:space="preserve">
<style>text{opacity:0;animation:in .01s linear forwards}@keyframes in{to{opacity:1}}@media (prefers-reduced-motion:reduce){text{animation:none;opacity:1}}</style>
<rect width="${W}" height="${H}" rx="12" fill="#0E1222"/>
<circle cx="24" cy="20" r="6" fill="#FF5F57"/><circle cx="44" cy="20" r="6" fill="#FEBC2E"/><circle cx="64" cy="20" r="6" fill="#28C840"/>
${body}
</svg>
`);
console.log('docs updated');
