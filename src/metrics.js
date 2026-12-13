import path from 'node:path';
import { HARNESS_NAMES, prettyModel } from './util.js';
import { tipsFor, retentionTip, nickname } from './tips.js';

// A reply that starts like this, or contains one of these phrases, tells us the agent's last
// piece of work missed. Matching runs on your machine; prompt text never leaves it or reaches the card.
const CORRECTION_START = /^\s*(no+\b|nope\b|nah\b|wrong\b|stop\b|undo\b|revert\b|wait,? (no|that)|hmm,? no)/i;
const CORRECTION_ANY = new RegExp([
  "that'?s (not|wrong|incorrect)", 'not what i (asked|wanted|meant|said)', 'you (broke|didn\'?t|did not|missed|forgot|ignored|deleted|removed)',
  '(it|this|that|tests?) (still )?(doesn\'?t|didn\'?t|does not|did not) (work|pass|compile|build|run)', 'still (broken|failing|fails|not working|wrong|the same|seeing|getting)',
  'same (error|issue|problem|bug)', 'try again', '(revert|undo) (that|this|it|the|your)', 'why did you', 'i (said|told you|asked you)',
  'this is wrong', 'not working', 'you (keep|are still)', 'put it back', 'that broke', 'wtf',
].join('|'), 'i');

export function isCorrection(text) {
  const t = String(text || '').slice(0, 400);
  return CORRECTION_START.test(t) || CORRECTION_ANY.test(t);
}

const POLITE = /\b(please|pls|thanks|thank you|thx|ty)\b/i;

/** Split each session into tasks (one per prompt) and judge how each went. */
export function tasksOf(session) {
  const ev = session.events;
  const promptIdx = [];
  ev.forEach((e, i) => { if (e.type === 'prompt') promptIdx.push(i); });
  const tasks = [];
  for (let k = 0; k < promptIdx.length; k++) {
    const from = promptIdx[k];
    const to = k + 1 < promptIdx.length ? promptIdx[k + 1] : ev.length;
    const slice = ev.slice(from + 1, to);
    const tools = slice.filter((e) => e.type === 'tool');
    const replies = slice.filter((e) => e.type === 'reply');
    if (!tools.length && !replies.length && !slice.some((e) => e.type === 'interrupt')) continue; // nothing happened
    const models = {};
    for (const e of [...replies, ...tools]) if (e.model) models[e.model] = (models[e.model] || 0) + 1;
    const model = Object.entries(models).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const next = k + 1 < promptIdx.length ? ev[promptIdx[k + 1]] : null;
    tasks.push({
      ts: ev[from].ts,
      model,
      tools: tools.length,
      toolErrors: tools.filter((t) => t.error).length,
      rejected: tools.filter((t) => t.rejected).length,
      interrupted: slice.some((e) => e.type === 'interrupt'),
      corrected: !!next && isCorrection(next.text),
      files: tools.filter((t) => t.file).map((t) => t.file),
    });
  }
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    t.miss = t.interrupted || t.corrected || t.rejected > 0;
    t.missedAgainAfterFeedback = t.corrected && i + 1 < tasks.length ? (tasks[i + 1].corrected || tasks[i + 1].interrupted) : null;
  }
  return tasks;
}

// Each subject: how to read the number, where an A and an F sit.
export const SUBJECTS = [
  // min: below this many data points we show no grade; solid: below this, the grade is marked as a small sample.
  { key: 'firstTry', name: 'Gets it right the first time', short: 'Right first time', best: 0.9, worst: 0.5, higher: true, fmt: pct, min: 5, solid: 20 },
  { key: 'feedback', name: 'Takes feedback well', short: 'Takes feedback', best: 0.08, worst: 0.45, higher: false, fmt: (x) => pct(1 - x), min: 3, solid: 8 },
  { key: 'toolErrors', name: 'Tool calls that work', short: 'Tool calls work', best: 0.02, worst: 0.2, higher: false, fmt: (x) => pct(1 - x), min: 10, solid: 30 },
  { key: 'interrupts', name: 'Rarely needs stopping', short: 'Rarely stopped', best: 0.02, worst: 0.25, higher: false, fmt: (x) => pct(1 - x), min: 5, solid: 20 },
  { key: 'trust', name: 'Rarely needs a no', short: 'Rarely told no', best: 0.005, worst: 0.08, higher: false, fmt: (x) => pct(1 - x), min: 10, solid: 30 },
  { key: 'autonomy', name: 'Works on its own', short: 'Works alone', best: 10, worst: 1.5, higher: true, fmt: (x) => `${x.toFixed(1)} steps/ask`, min: 5, solid: 20 },
];
// What each harness's logs can't tell us. Those subjects show a dash instead of a made-up A.
// Codex logs don't record a step you turned down; Cursor's don't record you stopping a reply.
const NOT_IN_LOGS = { codex: ['trust'], cursor: ['interrupts'] };

function pct(x) { return `${Math.round(x * 100)}%`; }

const LETTERS = [[93, 'A'], [90, 'A-'], [87, 'B+'], [83, 'B'], [80, 'B-'], [77, 'C+'], [73, 'C'], [70, 'C-'], [65, 'D'], [-Infinity, 'F']];
export function scoreOf(subject, x) {
  const { best, worst, higher } = subject;
  let f = higher ? (x - worst) / (best - worst) : (worst - x) / (worst - best);
  f = Math.max(0, Math.min(1, f));
  return 40 + 60 * f;
}
export function letterOf(score) { return LETTERS.find(([min]) => score >= min)[1]; }

function grade(tasks, harnesses) {
  const n = tasks.length;
  const sum = (f) => tasks.reduce((a, t) => a + f(t), 0);
  const tools = sum((t) => t.tools);
  const corrected = tasks.filter((t) => t.corrected && t.missedAgainAfterFeedback !== null);
  const raw = {
    firstTry: n ? 1 - tasks.filter((t) => t.miss).length / n : NaN,
    feedback: corrected.length ? corrected.filter((t) => t.missedAgainAfterFeedback).length / corrected.length : NaN,
    toolErrors: tools ? sum((t) => t.toolErrors) / tools : NaN,
    interrupts: n ? tasks.filter((t) => t.interrupted).length / n : NaN,
    trust: tools ? sum((t) => t.rejected) / tools : NaN,
    autonomy: n ? tools / n : NaN,
  };
  const sample = { firstTry: n, feedback: corrected.length, toolErrors: tools, interrupts: n, trust: tools, autonomy: n };
  const subjects = SUBJECTS.map((s) => {
    const x = raw[s.key];
    const unsupported = [...harnesses].every((h) => (NOT_IN_LOGS[h] || []).includes(s.key));
    if (unsupported || !Number.isFinite(x) || sample[s.key] < s.min) return { key: s.key, name: s.name, short: s.short, letter: '–', value: null, note: unsupported ? 'not in logs' : 'not enough data' };
    const score = scoreOf(s, x);
    return { key: s.key, name: s.name, short: s.short, value: x, shown: s.fmt(x), score, letter: letterOf(score), smallSample: sample[s.key] < s.solid };
  });
  const graded = subjects.filter((s) => s.score != null);
  // An overall grade needs at least three subjects behind it; otherwise it's marked incomplete.
  const overallScore = graded.length >= 3 ? graded.reduce((a, s) => a + s.score, 0) / graded.length : null;
  return { tasks: n, toolCalls: tools, subjects, gradedCount: graded.length, overallScore, overall: overallScore == null ? 'Inc' : letterOf(overallScore), comment: comment(subjects) };
}

const PRAISE = {
  firstTry: 'usually nails it first time',
  feedback: 'learns from a correction',
  toolErrors: 'rarely fumbles a command',
  interrupts: 'rarely has to be stopped',
  trust: 'rarely needs a no',
  autonomy: 'gets a lot done alone',
};
const NEEDS = {
  firstTry: 'often misreads the ask',
  feedback: 'repeats mistakes after being told',
  toolErrors: 'runs commands that fail',
  interrupts: 'often has to be stopped',
  trust: 'tries steps you refuse',
  autonomy: 'waits to be told each step',
};
const cap = (x) => x[0].toUpperCase() + x.slice(1);

// With several agents side by side, `mean` holds each subject's average score across them, so the
// comment praises what this agent does better than the others and flags where it trails.
// It never praises a grade below B or criticises one at B+ or above.
export function comment(subjects, mean = null) {
  const g = subjects.filter((s) => s.score != null);
  if (g.length < 2) return 'Not enough work handed in to judge yet. More homework, please.';
  const rel = (s) => (mean && mean[s.key] != null ? s.score - mean[s.key] : 0);
  const order = (a, b) => rel(b) - rel(a) || b.score - a.score;
  const good = g.filter((s) => s.score >= 83).sort(order)[0];
  const weak = g.filter((s) => s.score < 87).sort((a, b) => order(b, a))[0];
  if (!weak) return `${cap(PRAISE[good.key])}. A pleasure to work with.`;
  if (!good) return `${cap(NEEDS[weak.key])}. Must try harder.`;
  return `${cap(PRAISE[good.key])}, but ${NEEDS[weak.key]}.`;
}

/** Everything the card and page need, computed from normalized sessions. No prompt text in the result. */
export function compute(allSessions, { from = -Infinity, to = Infinity, name = null } = {}) {
  const sessions = allSessions
    .map((s) => ({ ...s, events: s.events.filter((e) => e.ts >= from && e.ts < to) }))
    .filter((s) => s.events.some((e) => e.type === 'prompt'));

  const perHarness = new Map();
  const perModel = new Map();
  const days = new Map();
  const hours = new Array(24).fill(0);
  const fileEdits = new Map();
  let prompts = 0, polite = 0, activeMs = 0;
  const tokenTotals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const tokensByModel = {};

  const spans = new Map();
  for (const s of sessions) {
    const tasks = tasksOf(s);
    const sp = spans.get(s.harness) || { min: Infinity, max: -Infinity };
    for (const e of s.events) { if (e.ts < sp.min) sp.min = e.ts; if (e.ts > sp.max) sp.max = e.ts; }
    spans.set(s.harness, sp);
    const h = perHarness.get(s.harness) || { tasks: [], sessions: 0 };
    h.sessions++; h.tasks.push(...tasks); perHarness.set(s.harness, h);
    for (const t of tasks) {
      const key = `${s.harness}|${t.model || 'unknown'}`;
      const m = perModel.get(key) || { harness: s.harness, model: t.model, tasks: [] };
      m.tasks.push(t); perModel.set(key, m);
      for (const f of t.files) fileEdits.set(path.basename(f), (fileEdits.get(path.basename(f)) || 0) + 1);
    }
    let last = null;
    for (const e of s.events) {
      if (e.type === 'prompt') {
        prompts++;
        if (POLITE.test(e.text || '')) polite++;
        const d = new Date(e.ts);
        hours[d.getHours()]++;
        const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        days.set(day, (days.get(day) || 0) + 1);
      }
      if (last !== null) { const gap = e.ts - last; if (gap > 0 && gap < 15 * 60e3) activeMs += gap; }
      last = e.ts;
    }
    for (const [model, t] of Object.entries(s.tokens)) {
      for (const k of Object.keys(tokenTotals)) tokenTotals[k] += t[k] || 0;
      const tm = tokensByModel[model] || (tokensByModel[model] = 0);
      tokensByModel[model] = tm + (t.input || 0) + (t.output || 0) + (t.cacheRead || 0) + (t.cacheWrite || 0);
    }
  }

  // Columns on the card: one per harness when you use several, otherwise your main models.
  let columns;
  const harnessCols = [...perHarness.entries()].filter(([, h]) => h.tasks.length >= 10).sort((a, b) => b[1].tasks.length - a[1].tasks.length);
  if (harnessCols.length >= 2) {
    columns = harnessCols.slice(0, 3).map(([id, h]) => ({ id, label: HARNESS_NAMES[id] || id, sub: topModels(h.tasks), sessions: h.sessions, ...grade(h.tasks, [id]) }));
  } else {
    const models = [...perModel.values()].filter((m) => m.tasks.length >= 20).sort((a, b) => b.tasks.length - a.tasks.length).slice(0, 3);
    if (models.length >= 2) {
      columns = models.map((m) => ({ id: `${m.harness}|${m.model}`, label: prettyModel(m.model), sub: HARNESS_NAMES[m.harness] || m.harness, ...grade(m.tasks, [m.harness]) }));
    } else {
      columns = [...perHarness.entries()].map(([id, h]) => ({ id, label: HARNESS_NAMES[id] || id, sub: topModels(h.tasks), sessions: h.sessions, ...grade(h.tasks, [id]) }));
    }
  }

  if (columns.length >= 2) {
    const mean = {};
    for (const sub of SUBJECTS) {
      const xs = columns.map((c) => c.subjects.find((s) => s.key === sub.key).score).filter((x) => x != null);
      mean[sub.key] = xs.length >= 2 ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    }
    for (const c of columns) c.comment = comment(c.subjects, mean);
  }

  for (const c of columns) {
    c.harness = c.id.split('|')[0];
    c.nickname = nickname(c);
    c.tips = tipsFor(c, c.harness, 2);
  }
  // Tips: the weakest subject of each agent, then a second one for the main agent.
  const tips = [];
  for (const c of columns) if (c.tips[0]) tips.push({ ...c.tips[0], agent: c.label });
  if (columns.length && columns[0].tips[1]) tips.push({ ...columns[0].tips[1], agent: columns[0].label });
  // Claude Code prunes transcripts after 30 days by default; say so when that's all we could see.
  const cc = spans.get('claude-code');
  if (cc && cc.max - cc.min < 32 * 864e5) tips.unshift({ ...retentionTip(), agent: 'Claude Code' });

  const dayList = [...days.keys()].sort();
  const busiest = [...days.entries()].sort((a, b) => b[1] - a[1])[0] || null;
  const totalTokens = tokenTotals.input + tokenTotals.output + tokenTotals.cacheRead + tokenTotals.cacheWrite;
  const topFile = [...fileEdits.entries()].sort((a, b) => b[1] - a[1])[0] || null;
  const allTasks = [...perHarness.values()].flatMap((h) => h.tasks);

  return {
    name,
    harnesses: [...perHarness.keys()],
    sessions: sessions.length,
    prompts,
    tasks: allTasks.length,
    activeDays: dayList.length,
    agentHours: activeMs / 3.6e6,
    longestStreak: streak(dayList),
    busiestDay: busiest ? { day: busiest[0], prompts: busiest[1] } : null,
    peakHour: prompts ? hours.indexOf(Math.max(...hours)) : null,
    hours,
    politeShare: prompts ? polite / prompts : 0,
    tokens: { ...tokenTotals, total: totalTokens, byModel: tokensByModel },
    topFile: topFile ? { name: topFile[0], edits: topFile[1] } : null,
    columns,
    tips,
    overall: grade(allTasks, perHarness.keys()),
  };
}

function topModels(tasks) {
  const c = {};
  for (const t of tasks) if (t.model) c[t.model] = (c[t.model] || 0) + 1;
  const ranked = Object.entries(c).sort((a, b) => b[1] - a[1]).map(([m]) => prettyModel(m));
  if (!ranked.length) return '';
  return ranked.length > 1 ? `mostly ${ranked[0]}` : ranked[0];
}

function streak(sortedDays) {
  let best = 0, cur = 0, prev = null;
  for (const d of sortedDays) {
    const t = Date.parse(d + 'T00:00:00Z');
    cur = prev !== null && t - prev === 864e5 ? cur + 1 : 1;
    best = Math.max(best, cur);
    prev = t;
  }
  return best;
}
