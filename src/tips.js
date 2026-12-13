// Tips to raise a grade, and a nickname for each agent. Both come from the grades alone,
// so nothing private is needed to write them.

const FILE = { 'claude-code': 'CLAUDE.md', codex: 'AGENTS.md', cursor: '.cursor/rules' };

// For each subject: a short line for the card and a longer one for the page. {file} is the harness's rules file.
const TIPS = {
  firstTry: {
    short: 'Put your conventions in {file} and plan big asks first',
    long: 'It missed on {miss} of your tasks. Write your stack, style rules and test command into {file}, say what "done" looks like in each ask, and for anything bigger than a small fix ask for a plan before it edits{plan}.',
  },
  feedback: {
    short: 'After two misses, start fresh with a clear brief',
    long: 'After you corrected it, the next task also missed {rate} of the time. Piling corrections onto a long session keeps the bad idea in context. After two misses, start a fresh session{fresh} and restate the goal with what you learned.',
  },
  toolErrors: {
    short: 'List your exact build and test commands in {file}',
    long: '{rate} of its tool calls failed. Most failures are guessed commands or missing setup. List the exact install, build, test and lint commands in {file}, and fix broken local setup once rather than letting it retry.',
  },
  interrupts: {
    short: 'Ask for a short plan, then let it run',
    long: 'You stopped it midway on {rate} of tasks. Ask for a three-line plan first and redirect then; it is cheaper than stopping it halfway through the edits{plan}.',
  },
  trust: {
    short: 'Pre-approve safe commands, name the off-limits ones',
    long: 'You turned down {rate} of its steps. Pre-approve the commands you always allow{perm}, and write what is off-limits (deploys, migrations, force pushes) into {file} so it stops asking for things you will refuse.',
  },
  autonomy: {
    short: 'Give it the whole goal and a way to check its work',
    long: 'It took {rate} on average before handing back to you. Give it the whole goal plus a way to verify (a test, a script, a URL to check) and it can keep going without you.',
  },
};

const HARNESS_EXTRA = {
  'claude-code': { plan: ' (plan mode: Shift+Tab)', fresh: ' (/clear)', perm: ' with /permissions' },
  codex: { plan: '', fresh: ' (/new)', perm: ' in your approval settings' },
  cursor: { plan: '', fresh: ' (a new chat)', perm: ' in the agent allowlist' },
};

function fill(text, vars) { return text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? ''); }

const RETENTION = {
  key: 'history',
  short: 'Keep a full year of logs: cleanupPeriodDays 400',
  long: 'Claude Code deletes transcripts after 30 days unless you change it, so this card only sees your last month. Add "cleanupPeriodDays": 400 to ~/.claude/settings.json and next year\'s card will cover the whole year.',
};

/** Up to `max` tips for one column, weakest subject first. */
export function tipsFor(column, harness, max = 2) {
  const vars = { file: FILE[harness] || 'your agent rules file', ...(HARNESS_EXTRA[harness] || HARNESS_EXTRA.codex) };
  const graded = column.subjects.filter((s) => s.score != null && s.score < 90).sort((a, b) => a.score - b.score);
  const out = graded.slice(0, max).map((s) => {
    const v = { ...vars };
    if (s.key === 'firstTry') v.miss = `${Math.round((1 - s.value) * 100)}%`;
    else if (s.key === 'autonomy') v.rate = `${s.value.toFixed(1)} steps per ask`;
    else v.rate = `${Math.round(s.value * 100)}%`;
    return { key: s.key, subject: s.name, grade: s.letter, score: s.score, short: fill(TIPS[s.key].short, v), long: fill(TIPS[s.key].long, v) };
  });
  return out;
}

export function retentionTip() { return { ...RETENTION, subject: 'More to grade' }; }

/** A light nickname that sums up the grades. */
export function nickname(column) {
  const by = Object.fromEntries(column.subjects.filter((s) => s.score != null).map((s) => [s.key, s.score]));
  const n = Object.keys(by).length;
  if (n < 3) return 'The New Kid';
  const all = Object.values(by);
  if (all.every((x) => x >= 90)) return 'Teacher’s Pet';
  if ((by.autonomy ?? 0) >= 88 && (by.firstTry ?? 100) < 80) return 'The Eager Intern';
  if ((by.firstTry ?? 0) >= 88 && (by.autonomy ?? 100) < 75) return 'Careful but Slow';
  if ((by.toolErrors ?? 100) < 75) return 'Fast Hands, Shaky Aim';
  if ((by.feedback ?? 100) < 75) return 'Needs Telling Twice';
  if ((by.interrupts ?? 100) < 75) return 'Runs Off Ahead';
  if ((by.trust ?? 100) < 75) return 'Asks Forgiveness';
  if ((by.autonomy ?? 100) < 70) return 'Waits for Orders';
  const avg = all.reduce((a, b) => a + b, 0) / n;
  return avg >= 90 ? 'Star Pupil' : avg >= 80 ? 'Solid Student' : avg >= 70 ? 'Could Try Harder' : 'See Me After Class';
}
