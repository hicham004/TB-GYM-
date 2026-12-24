/**
 * Where TB Gym stands, in about thirty lines: the plans' open rows, what waits for the owner, the last commits,
 * what is not committed or pushed, the night run and the running apps. The lead skill prints it when it starts, so
 * nobody reads the plans to answer "what's next". Reads only; always exits 0 (a failing command would stop the skill).
 *
 *   node .claude/skills/lead/status.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (...parts) => {
  try {
    return fs.readFileSync(path.join(root, ...parts), 'utf8');
  } catch {
    return '';
  }
};
const git = (...args) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trimEnd();
  } catch {
    return '';
  }
};
const short = (text, length) => {
  const plain = text.replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();
  return plain.length > length ? `${plain.slice(0, length - 1)}…` : plain;
};

/** A plan's rows: every table whose last column is Status. */
function rowsOf(text) {
  const rows = [];
  let inTable = false;
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('|')) {
      inTable = false;
      continue;
    }
    const cells = line.split(/(?<!\\)\|/).slice(1, -1).map((cell) => cell.trim());
    if (/^\**status\**$/i.test(cells.at(-1) ?? '')) inTable = true;
    else if (inTable && cells.length > 2 && !/^:?-+:?$/.test(cells[0])) rows.push({ id: short(cells[0], 12), what: cells[1], status: cells.at(-1).replace(/^[*_\s]+/, '') });
  }
  return rows;
}

/** Changed in the last two weeks. */
const recent = (file) => Date.now() / 1000 - Number(git('log', '-1', '--format=%ct', '--', `docs/${file}`) || 0) < 14 * 86_400;

function plans() {
  console.log('PLANS WITH SOMETHING LEFT (one row is one chat; the first open row is the next)');
  for (const file of fs.readdirSync(path.join(root, 'docs')).filter((name) => name.endsWith('.md'))) {
    const text = read('docs', file);
    const rows = rowsOf(text);
    const open = rows.filter((row) => /^open(?!, not blocking)/i.test(row.status));
    const half = rows.filter((row) => /^(built, not|blocked|in progress)/i.test(row.status));
    const waits = rows.filter((row) => /^(waits|open, not blocking|optional)/i.test(row.status));
    if (!rows.length) continue;
    const asked = /^#+ .*waiting for the owner\s*$([\s\S]*?)(?=^#+ |$(?![\s\S]))/im.exec(text)?.[1] ?? '';
    const points = (asked.match(/^\s{0,3}(\d+\.|-|\*)\s/gm) ?? []).length;
    // A long finished plan's list is its history; a short or recent one is what the owner still has to look at.
    const questions = points <= 60 && (open.length > 1 || recent(file)) ? points : 0;
    if (!(open.length + half.length + waits.length)) {
      if (questions) console.log(`  docs/${file}: every row built; "Waiting for the owner" holds ${questions} points to confirm`);
      continue;
    }
    const parts = [`${open.length} open`, half.length && `${half.length} STARTED OR BLOCKED`, waits.length && `${waits.length} waiting or optional`].filter(Boolean);
    console.log(`  docs/${file}: ${parts.join(', ')}, ${rows.length} rows in all`);
    for (const row of half) console.log(`      ${row.id}  ${short(row.what, 80)}  [${short(row.status, 90)}]`);
    if (open[0]) console.log(`      next: ${open[0].id}  ${short(open[0].what, 90)}${open.length > 1 ? `   then ${open.slice(1, 9).map((row) => row.id).join(', ')}${open.length > 9 ? '…' : ''}` : ''}`);
    if (waits.length) console.log(`      waiting: ${waits.slice(0, 8).map((row) => row.id).join(', ')}${waits.length > 8 ? '…' : ''}`);
    if (questions) console.log(`      "Waiting for the owner" holds ${questions} points (some may be answered; read before asking)`);
  }
}

function repository() {
  console.log(`\nCODE  branch ${git('rev-parse', '--abbrev-ref', 'HEAD')}, not pushed: ${git('rev-list', '--count', '@{upstream}..HEAD') || '?'} commits (as of the last fetch)`);
  for (const line of git('log', '-5', '--format=%h %cd %s', '--date=format:%d %b').split('\n')) console.log(`  ${short(line, 130)}`);
  const changed = git('status', '--porcelain').split('\n').filter(Boolean);
  console.log(changed.length ? `  not committed (${changed.length}):` : '  nothing uncommitted');
  for (const line of changed.slice(0, 12)) console.log(`    ${line}`);
  if (changed.length > 12) console.log(`    and ${changed.length - 12} more`);
}

function running() {
  const alive = (id) => {
    try {
      process.kill(id, 0);
      return true;
    } catch {
      return false;
    }
  };
  const lock = read('artifacts', 'plan-runner', 'runner.lock');
  const last = read('artifacts', 'plan-runner', 'runner.log').trim().split(/\r?\n/).at(-1) ?? '';
  console.log(`\nNIGHT RUN  ${lock ? 'RUNNING (or its lock was left behind)' : 'not running'}; its last line: ${short(last, 150) || 'none'}`);
  const app = read('artifacts', 'launch', 'owner', 'state.json');
  if (app) {
    const state = JSON.parse(app);
    console.log(`APP  ${alive(state.web.id) && alive(state.api.id) ? 'open' : 'closed'} at http://localhost:${state.webPort} on ${state.database}, opened ${state.since}`);
  } else console.log('APP  not opened');
  let copies = [];
  try {
    copies = fs.readdirSync(path.join(root, 'artifacts', 'scratch-app')).filter((name) => read('artifacts', 'scratch-app', name, 'state.json'));
  } catch {
    /* none was ever started */
  }
  if (copies.length) console.log(`SCRATCH COPIES  ${copies.join(', ')}`);
}

for (const part of [plans, repository, running]) {
  try {
    part();
  } catch (error) {
    console.log(`(${part.name} could not be read: ${error.message})`);
  }
}
