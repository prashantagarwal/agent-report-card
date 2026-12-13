// The full report: one offline HTML page with the card, each agent's grades and nickname, tips to raise
// the grades, how each grade was worked out, and the rest of your year. It loads nothing from the network.
import { esc, compact, plural, PALETTES, BOLD_BG } from './card.js';
import { prettyModel } from './util.js';

export function caption(stats, year) {
  const cols = stats.columns;
  const when = year ? `my ${year}` : 'all my';
  if (cols.length >= 2) {
    const g = cols.map((c) => `${c.label}: ${c.overall} ("${c.nickname}")`).join(', ');
    return `I graded my coding agents on ${when} sessions instead of on benchmarks. ${g}. The biggest gap was "${biggestGap(cols)}".\n\nMade with npx agent-report-card. It reads your local logs and uploads nothing.`;
  }
  const c = cols[0];
  return `I graded my coding agent on ${when} real sessions instead of on benchmarks. ${c ? `${c.label} got ${c.overall}${c.nickname ? ` and the nickname "${c.nickname}"` : ''}. Teacher's comment: "${c.comment}"` : ''}\n\nMade with npx agent-report-card. It reads your local logs and uploads nothing.`;
}

function biggestGap(cols) {
  let best = { gap: -1, name: cols[0].subjects[0].name };
  cols[0].subjects.forEach((s, i) => {
    const scores = cols.map((c) => c.subjects[i].score).filter((x) => x != null);
    if (scores.length >= 2) { const gap = Math.max(...scores) - Math.min(...scores); if (gap > best.gap) best = { gap, name: s.name }; }
  });
  return best.name.toLowerCase();
}

const DARK_PAGE = { bg: '#0A0C11', text: '#EEF1F6', card: '#FFFFFF', shadow: '#000000', accent: '#34D399' };
const PAPER_PAGE = { bg: '#2A2622', text: '#F5EFE2', card: '#FFFBF0', shadow: '#000000', accent: '#F2B134' };
const gk = (g) => (g === 'Inc' ? 'Inc' : String(g)[0]);
const gradeName = (g) => (g === 'Inc' ? 'Inc.' : g);
const hourLabel = (h) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'a' : 'p'}`;

export function renderPage(stats, svg, { year, notes = [], theme = 'bold' } = {}) {
  const base = theme === 'dark' ? DARK_PAGE : theme === 'paper' ? PAPER_PAGE : PALETTES[theme === 'bold' ? 'cobalt' : theme] || PALETTES.cobalt;
  const P = { ...base, bg: base.bg || BOLD_BG[gk(stats.columns[0]?.overall)] || BOLD_BG.A, accent: base.accent || '#111111' };
  const cap = caption(stats, year);
  const cols = stats.columns;
  const period = year ? String(year) : 'all time';

  const agents = cols.map((c) => `<article class="panel agent">
  <div class="agent-top"><div><h3>${esc(c.label)}</h3><p class="sub">${esc(c.sub || '')}</p></div><span class="nick">${esc(c.nickname || '')}</span></div>
  <div class="agent-mid"><span class="big g-${gk(c.overall)}">${esc(gradeName(c.overall))}</span><blockquote>“${esc(c.comment)}”</blockquote></div>
  <p class="sub">${esc(plural(c.tasks, 'task'))} graded${c.sessions ? ` across ${esc(plural(c.sessions, 'session'))}` : ''}</p>
</article>`).join('');

  const history = (stats.tips || []).find((t) => t.key === 'history');
  const tipCards = [
    history ? `<article class="panel tip first"><p class="lab">Do this first</p><h3>See your whole year</h3><p>${esc(history.long)}</p><pre><code>{ "cleanupPeriodDays": 400 }</code></pre></article>` : '',
    ...cols.flatMap((c) => (c.tips || []).map((t, i) => `<article class="panel tip"><p class="lab">${esc(c.label)} · lifts <b class="pill g-${gk(t.grade)}">${esc(t.grade)}</b></p><h3>${esc(t.short)}</h3><p>${esc(t.long)}</p></article>`)),
  ].join('') || '<article class="panel tip"><h3>Nothing to fix</h3><p>Every graded subject is an A- or better. Keep doing what you are doing.</p></article>';

  const subjects = (cols[0]?.subjects || []).map((s, i) => {
    const cells = cols.map((c) => c.subjects[i]);
    if (!cells.some((x) => x.score != null) && cells.every((x) => x.note === 'not in logs')) return '';
    const bars = cols.map((c) => { const x = c.subjects[i];
      const w = x.score == null ? 0 : Math.max(4, Math.round(((x.score - 40) / 60) * 100));
      return `<div class="bar"><span class="who">${esc(cols.length > 1 ? c.label : 'Grade')}</span><span class="track"><i class="g-${gk(x.letter)}" style="width:${w}%"></i></span><b>${esc(x.score == null ? '–' : x.letter)}${x.smallSample ? '*' : ''}</b><span class="val">${esc(x.shown || x.note || '')}</span></div>`; }).join('');
    return `<div class="subject"><h4>${esc(s.name)}</h4>${bars}</div>`;
  }).join('');

  const maxH = Math.max(1, ...stats.hours);
  const hours = stats.hours.map((n, h) => `<div class="hr${h === stats.peakHour ? ' peak' : ''}" title="${hourLabel(h)}: ${n} asks"><i style="height:${Math.max(2, Math.round((n / maxH) * 100))}%"></i>${h % 3 === 0 ? `<span>${hourLabel(h)}</span>` : ''}</div>`).join('');

  const facts = [
    [compact(stats.sessions), stats.sessions === 1 ? 'session' : 'sessions'],
    [compact(stats.prompts), stats.prompts === 1 ? 'ask' : 'asks'],
    [compact(stats.activeDays), stats.activeDays === 1 ? 'active day' : 'active days'],
    [compact(stats.longestStreak), 'day streak'],
    [compact(Math.max(1, Math.round(stats.agentHours))), Math.round(stats.agentHours) <= 1 ? 'hour with agents' : 'hours with agents'],
    [`${Math.round(stats.politeShare * 100)}%`, 'of asks said please or thanks'],
  ].map(([v, l]) => `<div class="fact"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');

  const models = Object.entries(stats.tokens.byModel).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const topTok = Math.max(1, ...models.map(([, n]) => n));
  const modelRows = models.map(([m, n]) => `<div class="bar"><span class="who">${esc(prettyModel(m))}</span><span class="track"><i style="width:${Math.max(3, Math.round((n / topTok) * 100))}%;background:${P.accent}"></i></span><b>${esc(compact(n))}</b></div>`).join('');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Agent report card${year ? ' ' + year : ''}</title>
<meta name="claude:search" content="A report card that grades coding agents such as Claude Code, Codex and Cursor on the user's own session logs. It shows a shareable grade card, each agent's grades and nickname, tips to raise each grade, and yearly stats like busiest hour and tokens used. Bold poster style with white panels on a bright background.">
<style>
:root{color-scheme:${P.text === '#FFFFFF' || P.text === '#F4EEFF' || P.text === '#EEF1F6' || P.text === '#F5EFE2' ? 'dark' : 'light'};--bg:${P.bg};--on:${P.text};--card:${P.card};--ink:#111;--sh:${P.shadow};--acc:${P.accent}}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--on);font:16px/1.55 Inter,'SF Pro Text',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;overflow-x:clip}
main{max-width:1240px;margin:0 auto;padding:28px 18px 64px}
header{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:baseline;justify-content:space-between;margin-bottom:18px}
h1{font-size:clamp(30px,5vw,48px);line-height:1.05;margin:0;letter-spacing:-.02em}
header p{margin:0;opacity:.85}
h2{font-size:clamp(24px,3.4vw,34px);line-height:1.1;margin:48px 0 6px;letter-spacing:-.01em}
.lead{margin:0 0 18px;opacity:.85;max-width:68ch}
.panel{background:var(--card);color:var(--ink);border:3px solid var(--ink);border-radius:18px;box-shadow:7px 7px 0 var(--sh);padding:18px 20px}
#card svg{width:100%;height:auto;display:block;border-radius:14px;border:3px solid var(--ink);box-shadow:8px 8px 0 var(--sh)}
.share{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;margin-top:22px;align-items:start}
textarea{width:100%;min-height:96px;border:3px solid var(--ink);border-radius:12px;padding:12px;font:15px/1.5 inherit;background:var(--card);color:var(--ink);resize:vertical}
.btns{display:flex;flex-direction:column;gap:10px}
button{font:700 16px/1 inherit;min-height:46px;padding:0 18px;border-radius:12px;border:3px solid var(--ink);cursor:pointer;background:var(--acc);color:#111;box-shadow:4px 4px 0 var(--sh)}
button.alt{background:var(--card)}button:focus-visible{outline:3px solid var(--on);outline-offset:3px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:22px}
.agent h3,.tip h3{margin:0;font-size:22px;line-height:1.2}
.agent-top{display:flex;justify-content:space-between;gap:10px;align-items:start}
.sub{margin:2px 0 0;color:#555;font-size:14px}
.nick{background:#111;color:#fff;font-weight:800;font-size:13px;padding:6px 10px;border-radius:8px;transform:rotate(-3deg);white-space:nowrap}
.agent-mid{display:flex;gap:16px;align-items:center;margin:8px 0}
.big{font-size:96px;font-weight:900;line-height:1;letter-spacing:-.05em;-webkit-text-stroke:3px #111;paint-order:stroke fill}
blockquote{margin:0;font-style:italic;font-weight:600;font-size:17px}
.g-A{color:#B8F03C;background:#B8F03C}.g-B{color:#7CC8FF;background:#7CC8FF}.g-C{color:#FFC93C;background:#FFC93C}.g-D{color:#FF7A50;background:#FF7A50}.g-F{color:#FF5C5C;background:#FF5C5C}.g-Inc{color:#C9C1FF;background:#C9C1FF}
.big{background:none}
.tip .lab{margin:0 0 6px;font-size:14px;color:#555;font-weight:600}
.tip p{margin:8px 0 0}.tip.first{border-color:#111;background:#FFF7D6}
.pill{display:inline-block;color:#111;border:2px solid #111;border-radius:999px;padding:0 9px;font-size:13px;line-height:20px}
pre{margin:10px 0 0;background:#111;color:#fff;border-radius:10px;padding:10px 12px;overflow-x:auto}
.subjects{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:22px}
.subject h4{margin:0 0 10px;font-size:18px}
.bar{display:grid;grid-template-columns:7.5em minmax(0,1fr) 2.6em;gap:8px 10px;align-items:center;margin:6px 0;font-size:14px}
.bar .val{grid-column:2/4;margin-top:-4px;color:#555;font-size:13px}
.track{height:14px;border:2px solid #111;border-radius:999px;overflow:hidden;background:#f1f1f1}
.track i{display:block;height:100%;border-right:2px solid #111;background:#111}
.track i.g-A,.track i.g-B,.track i.g-C,.track i.g-D,.track i.g-F{color:transparent}
.bar b{text-align:right}
.hours{display:grid;grid-template-columns:repeat(24,minmax(0,1fr));gap:3px;height:170px;align-items:end;padding-bottom:20px}
.hr{position:relative;height:100%;display:flex;align-items:flex-end}
.hr i{display:block;width:100%;background:#111;border-radius:4px 4px 0 0}
.hr.peak i{background:var(--acc);outline:2px solid #111}
.hr span{position:absolute;bottom:-20px;left:0;font-size:12px;color:#555}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:18px;margin-bottom:22px}
.fact b{display:block;font-size:clamp(32px,5vw,46px);line-height:1;font-weight:900;letter-spacing:-.02em}
.fact span{opacity:.85}
.small{font-size:14px;opacity:.85;max-width:75ch}
details{margin-top:12px}summary{cursor:pointer;font-weight:700;min-height:44px;display:flex;align-items:center}
@media(max-width:600px){.share{grid-template-columns:1fr}.btns{flex-direction:row;flex-wrap:wrap}.big{font-size:72px}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body><main>
<header><h1>${esc(stats.name ? `${stats.name}’s agent report card` : 'Your agent report card')}</h1><p>${esc(period === 'all time' ? 'All time' : period)} · graded on this computer from your own logs</p></header>
<div id="card">${svg}</div>
<div class="share"><textarea id="cap" aria-label="Caption to post with the card">${esc(cap)}</textarea><div class="btns"><button id="png">Download PNG</button><button class="alt" id="copy">Copy caption</button></div></div>

<h2>${cols.length > 1 ? 'Your agents' : 'Your agent'}</h2>
<p class="lead">${cols.length > 1 ? 'Each one graded on the same six subjects, against what a strong agent would score.' : 'Graded on six subjects, against what a strong agent would score.'}</p>
<div class="grid">${agents}</div>

<h2>How to raise the grades</h2>
<p class="lead">Each tip goes after a grade below A- and uses the numbers from your own logs.</p>
<div class="grid">${tipCards}</div>

<h2>Subject by subject</h2>
<p class="lead">A longer bar is a better grade. A dash means the logs don't record it or there wasn't enough to judge.</p>
<div class="panel"><div class="subjects">${subjects}</div>
<details><summary>How a grade is worked out</summary><p class="small" style="opacity:1">A task is one thing you asked for. It counts as a miss when your next message corrects the agent ("no", "that broke the build", "revert that"), when you stop it midway, or when you turn down one of its steps. Each rate is placed between a weak score (40) and full marks (100): A from 93, A- from 90, B+ from 87, B from 83, and so on down to F below 65. An asterisk marks a grade from a small sample, and with fewer than three graded subjects the overall grade reads Incomplete.</p></details></div>

<h2>When you code</h2>
<p class="lead">${stats.peakHour != null ? `You ask the most around ${esc(hourLabel(stats.peakHour).replace('a', ' am').replace('p', ' pm'))}.` : ''}${stats.busiestDay ? ` Your busiest day was ${esc(stats.busiestDay.day)}, with ${esc(plural(stats.busiestDay.prompts, 'ask'))}.` : ''}</p>
<div class="panel"><div class="hours" role="img" aria-label="Asks by hour of day">${hours}</div></div>

<h2>The rest of your ${year ? 'year' : 'history'}</h2>
<div class="facts">${facts}</div>
<div class="grid">
<div class="panel"><h3 style="margin:0 0 8px">Tokens by model</h3>${modelRows}<p class="sub">${esc(compact(stats.tokens.total))} tokens in all, cache reads included.</p></div>
${stats.topFile ? `<div class="panel"><h3 style="margin:0 0 8px">Most edited file</h3><p style="font-size:24px;font-weight:800;margin:0;overflow-wrap:anywhere">${esc(stats.topFile.name)}</p><p class="sub">${esc(plural(stats.topFile.edits, 'edit'))}. Only the file name is shown, never its folder. It stays on this page and off the card.</p></div>` : ''}
</div>

<p class="small" style="margin-top:36px">Made on your computer from your own logs. Nothing was uploaded. The card shows grades and totals only, never your prompts or project names.${notes.length ? '<br>' + notes.map(esc).join('<br>') : ''}</p>
</main>
<script>
{
document.getElementById('copy').onclick = async () => { const t = document.getElementById('cap'); t.select(); try { await navigator.clipboard.writeText(t.value); } catch (e) { document.execCommand('copy'); } };
document.getElementById('png').onclick = () => {
  const svg = document.querySelector('#card svg');
  const xml = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = 2400; c.height = 1350;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'agent-report-card.png'; a.click(); }, 'image/png');
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
};
}
</script></body></html>`;
}
