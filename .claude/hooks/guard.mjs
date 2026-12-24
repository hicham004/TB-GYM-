/**
 * Stops the few shell commands that destroy something no chat can bring back, in every permission mode.
 * Claude Code runs it before each Bash and PowerShell call (.claude/settings.json) and reads its answer:
 * exit 2 blocks the call and gives Claude the reason. Everything else passes. guard.test.mjs has the cases.
 *
 * It catches accidents, not someone who wants to get around it. Keep the list short: a rule belongs here only when
 * breaking it once is too much. The rest is AGENTS.md's.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The name `tbgym` alone: not tbgym_demo, tbgym_u1, tbgym-test-postgres or a longer word. */
const OWNERS_DATABASE = String.raw`["'\x60\\]*tbgym(?![\w-])`;

const RULES = [
  {
    why: 'tbgym holds the owner\'s own accounts and is never dropped, renamed or emptied. Demos live in tbgym_demo and its siblings; a throwaway copy comes from the scratch-app skill.',
    hits: (command) =>
      new RegExp(String.raw`\bdropdb\b[^|;&\n]*\s${OWNERS_DATABASE}`, 'i').test(command) ||
      new RegExp(String.raw`\bdrop\s+database\s+(if\s+exists\s+)?${OWNERS_DATABASE}`, 'i').test(command) ||
      new RegExp(String.raw`\balter\s+database\s+${OWNERS_DATABASE}["'\x60\\]*\s+rename\b`, 'i').test(command) ||
      (new RegExp(String.raw`\bpsql\b[^|;&\n]*\s(-d\s*|--dbname[=\s]+)?${OWNERS_DATABASE}`, 'i').test(command) &&
        /\b(truncate|drop\s+(schema|table))\b/i.test(command)) ||
      // Without a database named in the same command, dotnet ef falls back to the one in .env: tbgym.
      (/\bef\s+database\s+drop\b/i.test(command) && !/\bDatabase=(?!tbgym(?![\w-]))\w+/i.test(command)),
  },
  {
    why: 'This removes the Docker volume that holds tbgym (the owner\'s own accounts) and every demo; both compose files here are the project tb-gym. Stop the containers without it (docker compose down), or name another project with -p.',
    hits: (command) =>
      [...command.matchAll(/\bdocker(?:-|\s+)compose\b([^|;&\n]*)/gi)].some(
        ([, rest]) =>
          /\bdown\b/i.test(rest) &&
          /\s(-v|--volumes)\b/i.test(rest) &&
          !/\s(-p|--project-name)[\s=]*["']?(?!tb-gym["']?(\s|$))\w[\w-]*/i.test(rest),
      ) ||
      /\bdocker\s+volume\s+(rm|remove)\b[^|;&\n]*\btb-gym_/i.test(command) ||
      /\bdocker\s+volume\s+prune\b[^|;&\n]*\s(-a|--all)\b/i.test(command) ||
      /\bdocker\s+system\s+prune\b[^|;&\n]*\s--volumes\b/i.test(command),
  },
  {
    why: 'Killing by name also ends other chats\' servers and test runs, the night run and the owner\'s app. Find the process you started (its port or command line) and stop that one by its id.',
    hits: (command) =>
      /\btaskkill\b[^|;&\n]*\s\/{1,2}(im\b|fi\b[^|;&\n]*imagename)/i.test(command) ||
      /\b(Stop-Process|spps)\b[^|;\n]*\s-(ProcessName|Name|Nam|Na|N)\b/i.test(command) ||
      /\bkill\b[^|;\n]*\s-(ProcessName|Name)\b/i.test(command) ||
      /\b(Get-Process|gps)\b(?![^|;\n]*\s-(Id|InputObject)\b)[^;\n]*\|[^;\n]*\b(Stop-Process|spps|kill)\b/i.test(command) ||
      /(^|[\s;&|(])(pkill|killall)\s/i.test(command),
  },
  {
    why: 'Other chats and the owner keep uncommitted work in this same folder, and this throws it away. Name the files you changed yourself instead: git restore <file>, git stash push -- <file>. In a scratch repository, say which one with git -C <folder>.',
    hits: (command, cwd) => gitCalls(command, cwd).some((words) => discardsWork(words, cwd)),
  },
];

/** Whether git command `words` (its subcommand first) throws away uncommitted work it does not name file by file. */
function discardsWork([subcommand, ...args], cwd) {
  const has = (...options) => args.some((arg) => options.includes(arg));
  const letter = (one) => args.some((arg) => /^-[a-z]+$/i.test(arg) && arg.includes(one));
  const paths = args.includes('--') ? args.slice(args.indexOf('--') + 1) : args.filter((arg) => !arg.startsWith('-'));
  const wide = paths.some((one) => /^(\.\.?\/?|:\/|\*|:\(top\).*)$/.test(one) || isFolder(one, cwd));
  switch (subcommand) {
    case 'reset':
      return has('--hard');
    case 'clean':
      return (letter('f') || has('--force')) && !letter('n') && !has('--dry-run');
    case 'checkout':
      return letter('f') || has('--force') || wide;
    case 'switch':
      return letter('f') || has('--force', '--discard-changes');
    case 'restore':
      return wide && (!(letter('S') || has('--staged')) || letter('W') || has('--worktree'));
    case 'stash':
      return !/^(list|show|pop|apply|drop|branch|create|store)$/.test(args[0] ?? '') && (!args.includes('--') || wide);
    default:
      return false;
  }
}

const QUOTED = String.raw`@'[\s\S]*?\n'@|"(?:[^"\\\x60]|[\\\x60][\s\S])*"|'[^']*'`;

/** Each git command in the line as words, from its subcommand on. One that -C sends to another repository is left out. */
function gitCalls(command, cwd) {
  const calls = command.matchAll(new RegExp(String.raw`(?:^|[\s;&|({])git(?:\.exe)?\s+((?:${QUOTED}|[^|;&\n"'])*)`, 'gi'));
  return [...calls].flatMap(([, rest]) => {
    const words = (rest.match(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g) ?? []).map((word) => word.replace(/["']/g, ''));
    let at = 0;
    while (words[at]?.startsWith('-')) {
      if (words[at] === '-C' && isAnotherRepository(words[at + 1], cwd)) return [];
      at += /^(-C|-c|--git-dir|--work-tree|--namespace|--exec-path|--config-env)$/.test(words[at]) ? 2 : 1;
    }
    return words[at] ? [words.slice(at)] : [];
  });
}

/** Git Bash writes C:\ as /c/. */
const windowsPath = (name) => name.replace(/^\/([a-z])(?=\/|$)/i, '$1:');

function isFolder(name, cwd) {
  try {
    return fs.statSync(path.resolve(cwd, windowsPath(name))).isDirectory();
  } catch {
    return false;
  }
}

function isAnotherRepository(name, cwd) {
  // A folder in a variable could be this one.
  if (!name || /[$%]/.test(name)) return false;
  const folder = path.resolve(cwd, windowsPath(name));
  const inside = path.relative(PROJECT.toLowerCase(), folder.toLowerCase());
  if (inside === '') return false;
  return inside.startsWith('..') || path.isAbsolute(inside) || fs.existsSync(path.join(folder, '.git'));
}

/** The command without the text that only mentions one: a commit message, a search, a line that is printed, a file being written. */
function withoutMentions(command) {
  const rest = String.raw`(?:${QUOTED}|[^|;&\n"'])*`;
  return (
    command
      // cat > notes.md <<EOF writes a file; what goes on to a program (psql <<EOF, cat <<EOF | psql) stays.
      .replace(/(^|[;&\n]\s*)((?:cat|tee)\b[^\n]*<<-?\s*(['"]?)(\w+)\3[^\n]*)\n[\s\S]*?\n\s*\4(?=\s|$)/g, (all, before, opening) =>
        opening.includes('|') ? all : before,
      )
      .replace(new RegExp(String.raw`\bgit\s+commit\b${rest}`, 'gi'), 'git commit')
      .replace(new RegExp(String.raw`(^|[|;&\n(]\s*)(grep|rg|Select-String)\b${rest}`, 'gi'), '$1')
      // echo "DROP DATABASE ..." | psql is a real one, so what is piped on stays too.
      .replace(new RegExp(String.raw`(^|[;&\n]\s*)(echo|printf|Write-Output|Write-Host)\b${rest}(\|?)`, 'gi'), (all, before, _name, pipe) =>
        pipe ? all : before,
      )
      // The database user is called tbgym as well.
      .replace(/(\s)(-U|--username)[=\s]*["']?[\w$:{}]+["']?/g, '$1')
  );
}

/** The reason to block `command`, or null. `cwd` is the folder it would run in. */
export function reasonToBlock(command, cwd = PROJECT) {
  const live = withoutMentions(command);
  return RULES.find((rule) => rule.hits(live, cwd))?.why ?? null;
}

async function main() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const call = JSON.parse(input);
  const command = call.tool_input?.command;
  const reason = typeof command === 'string' ? reasonToBlock(command, call.cwd || PROJECT) : null;
  if (!reason) return;
  process.stderr.write(
    `Blocked by .claude/hooks/guard.mjs: ${reason} If the owner asked for exactly this, give them the command to run themselves.\n`,
  );
  process.exitCode = 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
