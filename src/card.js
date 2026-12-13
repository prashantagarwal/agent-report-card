// The share card: a 1200x675 SVG, sized for X and LinkedIn image posts and readable at phone-feed size.
// Only grades, rates and totals go on it. No prompts, file paths or project names.
// Themes: 'bold' (default, bright neo-brutalist poster), 'dark' (night mode), 'paper' (the original report card).

const W = 1200, H = 675;
const SANS = "Inter, 'SF Pro Display', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "'JetBrains Mono', 'SFMono-Regular', Menlo, Consolas, monospace";
const SERIF = "Georgia, 'Times New Roman', serif";

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function compact(n) {
  if (!Number.isFinite(n)) return '0';
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(a >= 1e10 ? 0 : 1).replace(/\.0$/, '') + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (a >= 1e4) return (n / 1e3).toFixed(0) + 'K';
  return Math.round(n).toLocaleString('en-US');
}

export function plural(n, one, many = one + 's') { return `${compact(n)} ${Math.round(n) === 1 ? one : many}`; }

function wrap(text, max) {
  const lines = [];
  let cur = '';
  for (const w of String(text).split(/\s+/)) {
    if ((cur + ' ' + w).trim().length > max) { if (cur) lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}

function hourLabel(h) {
  if (h == null) return '–';
  return `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;
}

const SHORT = { 'Claude Code': 'Claude', Codex: 'Codex', Cursor: 'Cursor' };

/** What every theme draws, worked out once. */
function layoutData(stats, year) {
  const cols = stats.columns.slice(0, 3);
  // Hide a subject when no column has a grade for it, so a thin year doesn't read as a wall of dashes.
  const rows = (cols[0]?.subjects || []).map((s, i) => ({ name: s.name, short: s.short || s.name, cells: cols.map((c) => c.subjects[i]) }))
    .filter((r) => r.cells.some((c) => c.score != null));
  const small = rows.some((r) => r.cells.some((c) => c.smallSample));
  const who = stats.name ? `${stats.name}’s` : 'My';
  const title = `${who} coding agent${cols.length > 1 ? 's' : ''}`;
  const facts = [
    [compact(stats.tasks), stats.tasks === 1 ? 'task graded' : 'tasks graded'],
    [compact(Math.max(1, Math.round(stats.agentHours))), Math.round(stats.agentHours) <= 1 ? 'hour with agents' : 'hours with agents'],
    [compact(stats.longestStreak), stats.longestStreak === 1 ? 'day streak' : 'day streak'],
  ];
  const tips = stats.tips || [];
  const tip = tips.find((t) => t.key === 'history') || [...tips].sort((a, b) => a.score - b.score)[0] || null;
  return { cols, rows, small, title, period: year ? String(year) : 'All time', facts, tokens: compact(stats.tokens.total), peak: hourLabel(stats.peakHour), tip };
}

const isInc = (g) => g === 'Inc';

// ---------- theme: bold (neo-brutalist poster) ----------
export const BOLD_BG = { A: '#B8F03C', B: '#7CC8FF', C: '#FFC93C', D: '#FF7A50', F: '#FF5C5C', Inc: '#C9C1FF' };
const INK = '#111111', CREAM = '#FFFBF0';

// Palettes for the bold layout. Cards stay light so grades read at phone size; the background sets the mood.
export const PALETTES = {
  cobalt: { bg: '#2B4BFF', text: '#FFFFFF', card: '#FFFFFF', shadow: '#0B0F2E', dots: '#FFFFFF', dotsOpacity: 0.14, pill: '#FFE14D', pillText: '#111111', accent: '#FFE14D', sticker: '#FF5A36', stickerText: '#FFFFFF' },
  grape: { bg: '#1C1033', text: '#F4EEFF', card: '#FFFDF7', shadow: '#C6FF3D', dots: '#FFFFFF', dotsOpacity: 0.08, pill: '#C6FF3D', pillText: '#1C1033', accent: '#C6FF3D', sticker: '#8B5CFF', stickerText: '#FFFFFF', tipStroke: '#C6FF3D' },
  cream: { bg: '#F3EADB', text: '#141414', card: '#FFFFFF', shadow: '#141414', dots: '#141414', dotsOpacity: 0.08, pill: '#141414', pillText: '#FF5A1F', accent: '#FF5A1F', sticker: '#FF5A1F', stickerText: '#FFFFFF' },
  pop: { bg: null, text: INK, card: CREAM, shadow: INK, dots: INK, dotsOpacity: 0.12, pill: INK, pillText: null, accent: null, tintTiles: true },
};

function gradeKey(g) { return isInc(g) ? 'Inc' : String(g)[0]; }

function bold(d, P = PALETTES.cobalt) {
  const best = d.cols.map((c) => c.overall).filter((g) => !isInc(g)).sort()[0] || d.cols[0]?.overall || 'Inc';
  const bg = P.bg || BOLD_BG[gradeKey(best)] || BOLD_BG.Inc;
  const TXT = P.text, ACC = P.accent || bg;
  const card = (x, y, w, h, fill = P.card) => boxShadow(x, y, w, h, fill, P);
  const sticker = (x, y, t) => stickerP(x, y, t, P);
  const p = [];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
  p.push(`<rect width="${W}" height="${H}" fill="${bg}"/>`);
  // dotted texture
  p.push(`<defs><pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.6" fill="${P.dots}" opacity="${P.dotsOpacity}"/></pattern></defs><rect width="${W}" height="${H}" fill="url(#dots)"/>`);

  // header
  p.push(`<rect x="56" y="48" width="${44 + (12 + d.period.length) * 14.2}" height="40" rx="20" fill="${P.pill}"/>`);
  p.push(`<text x="76" y="75" font-family="${SANS}" font-size="17" font-weight="800" letter-spacing="2.5" fill="${P.pillText || bg}">REPORT CARD · ${esc(d.period.toUpperCase())}</text>`);
  p.push(`<text x="${W - 56}" y="75" text-anchor="end" font-family="${MONO}" font-size="18" font-weight="700" fill="${TXT}">npx agent-report-card</text>`);
  p.push(`<text x="56" y="146" font-family="${SANS}" font-size="${d.title.length > 26 ? 44 : 52}" font-weight="900" letter-spacing="-1.5" fill="${TXT}">${esc(d.title)}</text>`);

  // left: overall grade(s)
  const leftX = 56, leftW = 500, heroTop = 180, heroH = 330;
  if (d.cols.length === 1) {
    const c = d.cols[0];
    p.push(card(leftX, heroTop, leftW, heroH));
    p.push(`<text x="${leftX + 32}" y="${heroTop + 50}" font-family="${SANS}" font-size="26" font-weight="800" fill="${INK}">${esc(c.label)}</text>`);
    if (c.sub) p.push(`<text x="${leftX + 32}" y="${heroTop + 78}" font-family="${SANS}" font-size="18" font-weight="500" fill="#555">${esc(c.sub)}</text>`);
    if (isInc(c.overall)) {
      p.push(`<text x="${leftX + 26}" y="${heroTop + 212}" font-family="${SANS}" font-size="118" font-weight="900" letter-spacing="-4" fill="${INK}">Inc.</text>`);
      p.push(`<text x="${leftX + 32}" y="${heroTop + 250}" font-family="${SANS}" font-size="19" font-weight="700" fill="${INK}">Incomplete: not enough homework yet</text>`);
    } else {
      p.push(`<text x="${leftX + 20}" y="${heroTop + 290}" font-family="${SANS}" font-size="${c.overall.length > 1 ? 190 : 220}" font-weight="900" letter-spacing="-8" fill="${INK}">${esc(c.overall)}</text>`);
    }
    if (!isInc(c.overall)) {
      p.push(sticker(leftX + 262, heroTop + 112, c.nickname));
      wrap(`“${c.comment}”`, 21).slice(0, 4).forEach((l, i) => p.push(`<text x="${leftX + 262}" y="${heroTop + 192 + i * 29}" font-family="${SANS}" font-size="21" font-weight="600" font-style="italic" fill="${INK}">${esc(l)}</text>`));
    } else p.push(sticker(leftX + 32, heroTop + 280, c.nickname));
  } else {
    const gap = 16, tw = (leftW - gap * (d.cols.length - 1)) / d.cols.length;
    d.cols.forEach((c, i) => {
      const x = leftX + i * (tw + gap);
      const tbg = P.tintTiles ? BOLD_BG[gradeKey(c.overall)] : P.card;
      p.push(card(x, heroTop, tw, heroH, tbg));
      if (!P.tintTiles) p.push(`<rect x="${x + 3}" y="${heroTop + 3}" width="${tw - 6}" height="10" rx="5" fill="${BOLD_BG[gradeKey(c.overall)]}"/>`);
      p.push(`<text x="${x + tw / 2}" y="${heroTop + 48}" text-anchor="middle" font-family="${SANS}" font-size="${c.label.length > 9 ? 20 : 26}" font-weight="800" fill="${INK}">${esc(c.label)}</text>`);
      if (c.sub) p.push(`<text x="${x + tw / 2}" y="${heroTop + 74}" text-anchor="middle" font-family="${SANS}" font-size="${c.sub.length > 16 ? 13 : 15}" font-weight="600" fill="#333">${esc(c.sub.replace(/^mostly /, ''))}</text>`);
      const g = isInc(c.overall) ? 'Inc.' : c.overall;
      p.push(`<text x="${x + tw / 2}" y="${heroTop + 240}" text-anchor="middle" font-family="${SANS}" font-size="${g.length > 2 ? 80 : g.length > 1 ? 130 : 160}" font-weight="900" letter-spacing="-5" fill="${INK}">${esc(g)}</text>`);
      const nick = wrap(c.nickname.toUpperCase(), 12).slice(0, 2);
      nick.forEach((l, j) => p.push(`<text x="${x + tw / 2}" y="${heroTop + 270 + j * 18}" text-anchor="middle" font-family="${SANS}" font-size="15" font-weight="900" letter-spacing="0.5" fill="${INK}">${esc(l)}</text>`));
      p.push(`<text x="${x + tw / 2}" y="${heroTop + 316}" text-anchor="middle" font-family="${SANS}" font-size="14" font-weight="600" fill="${INK}" opacity="0.7">${esc(plural(c.tasks, 'task'))}</text>`);
    });
  }

  // right: subjects
  const rx = 600, rw = W - 56 - rx;
  p.push(card(rx, heroTop, rw, heroH, P.card));
  const head = d.cols.length > 1 ? 30 : 0;
  const rowH = Math.min(52, (heroH - 36 - head) / Math.max(1, d.rows.length));
  const pillW = d.cols.length === 1 ? 72 : 60;
  const pillXs = d.cols.map((_, i) => rx + rw - 24 - pillW - (d.cols.length - 1 - i) * (pillW + 10));
  let ry = heroTop + 18 + Math.max(0, (heroH - 36 - head - rowH * d.rows.length) / 2);
  if (d.cols.length > 1) {
    d.cols.forEach((c, i) => p.push(`<text x="${pillXs[i] + pillW / 2}" y="${ry + 14}" text-anchor="middle" font-family="${SANS}" font-size="14" font-weight="800" fill="${INK}">${esc(SHORT[c.label] || c.label.slice(0, 8))}</text>`));
    ry += head;
  }
  d.rows.forEach((r, k) => {
    const y = ry + k * rowH;
    if (k) p.push(`<line x1="${rx + 24}" y1="${y}" x2="${rx + rw - 24}" y2="${y}" stroke="${INK}" stroke-opacity="0.15" stroke-width="1.5"/>`);
    p.push(`<text x="${rx + 26}" y="${y + rowH / 2 + 8}" font-family="${SANS}" font-size="${d.cols.length > 2 ? 21 : 23}" font-weight="700" fill="${INK}">${esc(d.cols.length > 2 ? r.short : r.name)}</text>`);
    r.cells.forEach((cell, i) => {
      const x = pillXs[i], py = y + rowH / 2 - 18;
      if (cell.score == null) { p.push(`<text x="${x + pillW / 2}" y="${py + 26}" text-anchor="middle" font-family="${SANS}" font-size="22" font-weight="800" fill="#999">–</text>`); return; }
      p.push(`<rect x="${x}" y="${py}" width="${pillW}" height="36" rx="18" fill="${INK}"/>`);
      p.push(`<text x="${x + pillW / 2}" y="${py + 26}" text-anchor="middle" font-family="${SANS}" font-size="22" font-weight="900" fill="${BOLD_BG[gradeKey(cell.letter)]}">${esc(cell.letter)}${cell.smallSample ? '*' : ''}</text>`);
      if (d.cols.length === 1 && cell.shown) p.push(`<text x="${x - 12}" y="${py + 25}" text-anchor="end" font-family="${SANS}" font-size="17" font-weight="600" fill="#555">${esc(cell.shown.replace(' steps/ask', ' steps per ask'))}</text>`);
    });
  });

  // bottom: a few numbers on the left, the tip to raise the grade on the right
  const fy = 590, fw = 500 / d.facts.length;
  d.facts.forEach(([v, l], i) => {
    const x = 56 + i * fw;
    p.push(`<text x="${x}" y="${fy}" font-family="${SANS}" font-size="40" font-weight="900" letter-spacing="-1" fill="${TXT}">${esc(v)}</text>`);
    p.push(`<text x="${x}" y="${fy + 28}" font-family="${SANS}" font-size="16" font-weight="700" fill="${TXT}" opacity="0.75">${esc(l)}</text>`);
  });
  if (d.tip) {
    const tx = 600, tw = W - 56 - tx, ty = 548;
    p.push(`<rect x="${tx}" y="${ty}" width="${tw}" height="88" rx="18" fill="${INK}"${P.tipStroke ? ` stroke="${P.tipStroke}" stroke-width="3"` : ''}/>`);
    p.push(`<text x="${tx + 24}" y="${ty + 32}" font-family="${SANS}" font-size="15" font-weight="800" letter-spacing="2" fill="${ACC}">TO RAISE THE GRADE${d.cols.length > 1 && d.tip.agent ? ' · ' + esc(d.tip.agent.toUpperCase()) : ''}</text>`);
    p.push(`<text x="${tx + 24}" y="${ty + 66}" font-family="${SANS}" font-size="${d.tip.short.length > 46 ? 20 : 22}" font-weight="700" fill="${CREAM}">${esc(d.tip.short)}</text>`);
  }
  p.push(`<text x="56" y="${H - 18}" font-family="${SANS}" font-size="13" font-weight="600" fill="${TXT}" opacity="0.6">${d.small ? '* small sample · ' : ''}graded from my own logs, on my machine</text>`);
  p.push('</svg>');
  return p.join('\n');
}

function stickerP(x, y, text, P) {
  const t = String(text || '').toUpperCase();
  const w = 34 + t.length * 12.2;
  return `<g transform="rotate(-4 ${x} ${y})"><rect x="${x}" y="${y - 28}" width="${w}" height="40" rx="8" fill="${P.sticker || INK}"/><text x="${x + 17}" y="${y - 1}" font-family="${SANS}" font-size="19" font-weight="900" letter-spacing="1" fill="${P.stickerText || CREAM}">${esc(t)}</text></g>`;
}

function boxShadow(x, y, w, h, fill, P) {
  return `<rect x="${x + 7}" y="${y + 7}" width="${w}" height="${h}" rx="18" fill="${P.shadow}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="${fill}" stroke="${INK}" stroke-width="3"/>`;
}

// ---------- theme: dark ----------
const DARK = { bg: '#0A0C11', panel: '#141822', line: '#252B3A', text: '#F4F6FB', muted: '#8C95AB' };
const DARK_G = { A: '#34D399', B: '#60A5FA', C: '#FBBF24', D: '#FB923C', F: '#F87171', Inc: '#A78BFA' };

function dark(d) {
  const p = [];
  const main = d.cols[0]?.overall || 'Inc';
  const glow = DARK_G[gradeKey(main)];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
  p.push(`<defs><radialGradient id="glow" cx="0.18" cy="0.35" r="0.6"><stop offset="0" stop-color="${glow}" stop-opacity="0.28"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient></defs>`);
  p.push(`<rect width="${W}" height="${H}" fill="${DARK.bg}"/><rect width="${W}" height="${H}" fill="url(#glow)"/>`);
  p.push(`<text x="56" y="76" font-family="${SANS}" font-size="16" font-weight="700" letter-spacing="3" fill="${DARK.muted}">REPORT CARD · ${esc(d.period.toUpperCase())}</text>`);
  p.push(`<text x="${W - 56}" y="76" text-anchor="end" font-family="${MONO}" font-size="17" fill="${DARK.muted}">npx agent-report-card</text>`);
  p.push(`<text x="56" y="136" font-family="${SANS}" font-size="${d.title.length > 26 ? 42 : 50}" font-weight="800" letter-spacing="-1" fill="${DARK.text}">${esc(d.title)}</text>`);

  const heroTop = 176, leftW = 500;
  if (d.cols.length === 1) {
    const c = d.cols[0];
    const g = isInc(c.overall) ? 'Inc.' : c.overall;
    p.push(`<text x="56" y="${heroTop + 34}" font-family="${SANS}" font-size="24" font-weight="700" fill="${DARK.text}">${esc(c.label)}<tspan fill="${DARK.muted}" font-weight="500">${c.sub ? '  ·  ' + esc(c.sub) : ''}</tspan></text>`);
    p.push(`<text x="46" y="${heroTop + 250}" font-family="${SANS}" font-size="${g.length > 2 ? 150 : 240}" font-weight="900" letter-spacing="-8" fill="${DARK_G[gradeKey(c.overall)]}">${esc(g)}</text>`);
    const col = DARK_G[gradeKey(c.overall)];
    if (isInc(c.overall)) {
      p.push(`<text x="56" y="${heroTop + 300}" font-family="${SANS}" font-size="22" fill="${DARK.text}">Incomplete: not enough homework to grade yet.</text>`);
    } else {
      p.push(`<text x="300" y="${heroTop + 118}" font-family="${SANS}" font-size="18" font-weight="800" letter-spacing="2" fill="${col}">${esc(c.nickname.toUpperCase())}</text>`);
      wrap(`“${c.comment}”`, 21).slice(0, 4).forEach((l, i) => p.push(`<text x="300" y="${heroTop + 160 + i * 31}" font-family="${SANS}" font-size="22" font-weight="500" fill="${DARK.text}" opacity="0.9">${esc(l)}</text>`));
    }
  } else {
    const gap = 14, tw = (leftW - gap * (d.cols.length - 1)) / d.cols.length;
    d.cols.forEach((c, i) => {
      const x = 56 + i * (tw + gap);
      const col = DARK_G[gradeKey(c.overall)];
      p.push(`<rect x="${x}" y="${heroTop}" width="${tw}" height="330" rx="20" fill="${DARK.panel}" stroke="${DARK.line}"/>`);
      p.push(`<rect x="${x}" y="${heroTop}" width="${tw}" height="6" rx="3" fill="${col}"/>`);
      p.push(`<text x="${x + tw / 2}" y="${heroTop + 52}" text-anchor="middle" font-family="${SANS}" font-size="${c.label.length > 9 ? 20 : 25}" font-weight="700" fill="${DARK.text}">${esc(c.label)}</text>`);
      if (c.sub) p.push(`<text x="${x + tw / 2}" y="${heroTop + 78}" text-anchor="middle" font-family="${SANS}" font-size="15" fill="${DARK.muted}">${esc(c.sub.replace(/^mostly /, ''))}</text>`);
      const g = isInc(c.overall) ? 'Inc.' : c.overall;
      p.push(`<text x="${x + tw / 2}" y="${heroTop + 238}" text-anchor="middle" font-family="${SANS}" font-size="${g.length > 2 ? 80 : g.length > 1 ? 120 : 150}" font-weight="900" letter-spacing="-4" fill="${col}">${esc(g)}</text>`);
      const nick = wrap(c.nickname.toUpperCase(), 12).slice(0, 2);
      nick.forEach((l, j) => p.push(`<text x="${x + tw / 2}" y="${heroTop + 270 + j * 18}" text-anchor="middle" font-family="${SANS}" font-size="14" font-weight="800" letter-spacing="1" fill="${col}">${esc(l)}</text>`));
      p.push(`<text x="${x + tw / 2}" y="${heroTop + 316}" text-anchor="middle" font-family="${SANS}" font-size="14" fill="${DARK.muted}">${esc(plural(c.tasks, 'task'))}</text>`);
    });
  }

  const rx = 600, rw = W - 56 - rx, top = heroTop, ph = 330;
  p.push(`<rect x="${rx}" y="${top}" width="${rw}" height="${ph}" rx="20" fill="${DARK.panel}" stroke="${DARK.line}"/>`);
  const pillW = d.cols.length === 1 ? 70 : 58;
  const pillXs = d.cols.map((_, i) => rx + rw - 24 - pillW - (d.cols.length - 1 - i) * (pillW + 10));
  let ry = top + 22;
  if (d.cols.length > 1) { d.cols.forEach((c, i) => p.push(`<text x="${pillXs[i] + pillW / 2}" y="${ry + 8}" text-anchor="middle" font-family="${SANS}" font-size="14" font-weight="700" fill="${DARK.muted}">${esc(SHORT[c.label] || c.label.slice(0, 8))}</text>`)); ry += 18; }
  const rowH = Math.min(54, (ph - (ry - top) - 14) / Math.max(1, d.rows.length));
  d.rows.forEach((r, k) => {
    const y = ry + k * rowH;
    if (k) p.push(`<line x1="${rx + 24}" y1="${y}" x2="${rx + rw - 24}" y2="${y}" stroke="${DARK.line}" stroke-width="1.5"/>`);
    p.push(`<text x="${rx + 26}" y="${y + rowH / 2 + 8}" font-family="${SANS}" font-size="${d.cols.length > 2 ? 21 : 23}" font-weight="600" fill="${DARK.text}">${esc(d.cols.length > 2 ? r.short : r.name)}</text>`);
    r.cells.forEach((cell, i) => {
      const x = pillXs[i], py = y + rowH / 2 - 18;
      if (cell.score == null) { p.push(`<text x="${x + pillW / 2}" y="${py + 26}" text-anchor="middle" font-family="${SANS}" font-size="22" fill="${DARK.muted}">–</text>`); return; }
      const col = DARK_G[gradeKey(cell.letter)];
      p.push(`<rect x="${x}" y="${py}" width="${pillW}" height="36" rx="18" fill="${col}" fill-opacity="0.16" stroke="${col}" stroke-opacity="0.55"/>`);
      p.push(`<text x="${x + pillW / 2}" y="${py + 26}" text-anchor="middle" font-family="${SANS}" font-size="22" font-weight="800" fill="${col}">${esc(cell.letter)}${cell.smallSample ? '*' : ''}</text>`);
      if (d.cols.length === 1 && cell.shown) p.push(`<text x="${x - 12}" y="${py + 25}" text-anchor="end" font-family="${SANS}" font-size="17" fill="${DARK.muted}">${esc(cell.shown.replace(' steps/ask', ' steps per ask'))}</text>`);
    });
  });

  const fy = 592, fw = 500 / d.facts.length;
  d.facts.forEach(([v, l], i) => {
    const x = 56 + i * fw;
    p.push(`<text x="${x}" y="${fy}" font-family="${SANS}" font-size="38" font-weight="800" fill="${DARK.text}">${esc(v)}</text>`);
    p.push(`<text x="${x}" y="${fy + 27}" font-family="${SANS}" font-size="16" fill="${DARK.muted}">${esc(l)}</text>`);
  });
  if (d.tip) {
    const tx = 600, tw = W - 56 - tx, ty = 548;
    p.push(`<rect x="${tx}" y="${ty}" width="${tw}" height="88" rx="18" fill="${glow}" fill-opacity="0.12" stroke="${glow}" stroke-opacity="0.5"/>`);
    p.push(`<text x="${tx + 24}" y="${ty + 32}" font-family="${SANS}" font-size="14" font-weight="800" letter-spacing="2" fill="${glow}">TO RAISE THE GRADE${d.cols.length > 1 && d.tip.agent ? ' · ' + esc(d.tip.agent.toUpperCase()) : ''}</text>`);
    p.push(`<text x="${tx + 24}" y="${ty + 66}" font-family="${SANS}" font-size="${d.tip.short.length > 46 ? 20 : 22}" font-weight="600" fill="${DARK.text}">${esc(d.tip.short)}</text>`);
  }
  p.push(`<text x="56" y="${H - 18}" font-family="${SANS}" font-size="13" fill="${DARK.muted}">${d.small ? '* small sample · ' : ''}graded from my own logs, on my machine</text>`);
  p.push('</svg>');
  return p.join('\n');
}

// ---------- theme: paper (the first design, kept as an option, layout fixed) ----------
function paper(d) {
  const P = { ink: '#1f2a37', muted: '#6b6458', paper: '#f5efe2', rule: '#d9cfbb', red: '#c2362b', blue: '#2b4c7e' };
  const col = (g) => (g.startsWith('A') ? P.blue : g.startsWith('B') ? '#3d6b4f' : g === '–' ? P.muted : P.red);
  const p = [];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${P.paper}"/>`);
  for (let y = 40; y < H; y += 27) p.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#e9e0cd"/>`);
  p.push(`<rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="${P.ink}" stroke-width="2"/>`);
  p.push(`<text x="56" y="74" font-family="${SANS}" font-size="15" letter-spacing="4" fill="${P.muted}" font-weight="700">REPORT CARD · ${esc(d.period.toUpperCase())}</text>`);
  p.push(`<text x="${W - 56}" y="74" text-anchor="end" font-family="${MONO}" font-size="15" font-weight="700" fill="${P.ink}">npx agent-report-card</text>`);
  p.push(`<text x="56" y="124" font-family="${SERIF}" font-size="42" fill="${P.ink}" font-weight="700">${esc(d.title)}</text>`);
  const labelW = 330, colW = d.cols.length === 1 ? 170 : 130, tableW = labelW + colW * d.cols.length, top = 200, rowH = Math.min(52, 300 / Math.max(1, d.rows.length));
  d.cols.forEach((c, i) => p.push(`<text x="${56 + labelW + colW * i + colW / 2}" y="${top - 16}" text-anchor="middle" font-family="${SANS}" font-size="19" font-weight="700" fill="${P.ink}">${esc(c.label)}</text>`));
  p.push(`<line x1="56" y1="${top}" x2="${56 + tableW}" y2="${top}" stroke="${P.ink}" stroke-width="2"/>`);
  d.rows.forEach((r, k) => {
    const y = top + k * rowH;
    p.push(`<text x="68" y="${y + rowH / 2 + 7}" font-family="${SERIF}" font-size="21" fill="${P.ink}">${esc(r.name)}</text>`);
    r.cells.forEach((cell, i) => p.push(`<text x="${56 + labelW + colW * i + colW / 2}" y="${y + rowH / 2 + 11}" text-anchor="middle" font-family="${SERIF}" font-size="30" font-weight="700" fill="${col(cell.letter)}">${esc(cell.letter)}${cell.smallSample ? '*' : ''}</text>`));
    p.push(`<line x1="56" y1="${y + rowH}" x2="${56 + tableW}" y2="${y + rowH}" stroke="${P.rule}"/>`);
  });
  const oy = top + rowH * d.rows.length;
  p.push(`<text x="68" y="${oy + 42}" font-family="${SERIF}" font-size="23" font-weight="700" fill="${P.ink}">Overall</text>`);
  d.cols.forEach((c, i) => { const cx = 56 + labelW + colW * i + colW / 2; p.push(`<ellipse cx="${cx}" cy="${oy + 31}" rx="36" ry="25" fill="none" stroke="${P.red}" stroke-width="2.5" transform="rotate(-8 ${cx} ${oy + 31})"/><text x="${cx}" y="${oy + 43}" text-anchor="middle" font-family="${SERIF}" font-size="${isInc(c.overall) ? 24 : 32}" font-weight="700" fill="${P.red}">${esc(isInc(c.overall) ? 'Inc.' : c.overall)}</text>`); });
  const sx = 56 + tableW + 50, sw = W - 56 - sx;
  let sy = 200;
  p.push(`<text x="${sx}" y="${sy - 16}" font-family="${SANS}" font-size="14" letter-spacing="3" font-weight="700" fill="${P.muted}">TEACHER’S COMMENTS</text>`);
  for (const c of d.cols) {
    if (d.cols.length > 1) { p.push(`<text x="${sx}" y="${sy + 12}" font-family="${SANS}" font-size="15" font-weight="700" fill="${P.ink}">${esc(c.label)}</text>`); sy += 24; }
    for (const l of wrap(`“${c.comment}”`, Math.floor(sw / 10)).slice(0, 3)) { p.push(`<text x="${sx}" y="${sy + 14}" font-family="${SERIF}" font-size="19" font-style="italic" fill="${P.blue}">${esc(l)}</text>`); sy += 25; }
    sy += 14;
  }
  const fy = H - 52;
  p.push(`<text x="56" y="${fy}" font-family="${SANS}" font-size="15" fill="${P.muted}">${d.facts.map(([v, l]) => `${v} ${l}`).join(' · ')}${d.small ? ' · * small sample' : ''}</text>`);
  p.push('</svg>');
  return p.join('\n');
}

export const THEMES = {
  cobalt: (d) => bold(d, PALETTES.cobalt), grape: (d) => bold(d, PALETTES.grape), cream: (d) => bold(d, PALETTES.cream), pop: (d) => bold(d, PALETTES.pop),
  dark, paper,
};
THEMES.bold = THEMES.cobalt; // the default look

export function renderCard(stats, { year, theme = 'bold' } = {}) {
  const d = layoutData(stats, year);
  return (THEMES[theme] || THEMES.bold)(d);
}
