// Run: node --test .claude/hooks/guard.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { reasonToBlock } from './guard.mjs';

const PROJECT = path.resolve(import.meta.dirname, '..', '..');

const BLOCKED = {
  "the owner's database": [
    'docker compose exec -T postgres dropdb -U tbgym --force --if-exists tbgym',
    'dropdb "tbgym"',
    'psql -U tbgym -d postgres -c "DROP DATABASE IF EXISTS \\"tbgym\\" WITH (FORCE)"',
    "docker exec tb-gym-postgres-1 psql -U tbgym -d postgres -c 'drop database tbgym;'",
    'echo "DROP DATABASE tbgym;" | docker exec -i tb-gym-postgres-1 psql -U tbgym -d postgres',
    'docker exec -i tb-gym-postgres-1 psql -U tbgym -d postgres <<SQL\ndrop database tbgym;\nSQL',
    'psql -c "alter database tbgym rename to tbgym_old"',
    'dotnet ef database drop --force --project src/backend/TB.Gym.Infrastructure',
    "$env:ConnectionStrings__Database = 'Host=localhost;Port=5433;Database=tbgym;Username=tbgym'; dotnet ef database drop --force",
    'git commit -m "x"; dropdb tbgym',
    "cat <<'SQL' | docker exec -i tb-gym-postgres-1 psql -U tbgym -d postgres\nDROP DATABASE tbgym;\nSQL",
    'docker exec tb-gym-postgres-1 psql -U tbgym -d tbgym -c "truncate identity.\\"Users\\" cascade"',
    'docker exec tb-gym-postgres-1 psql -U tbgym tbgym -c "drop schema training cascade"',
  ],
  'its volume': [
    'docker compose down -v',
    'docker compose down --remove-orphans --volumes',
    'docker-compose down -v',
    'docker compose -f compose.production.yaml down -v',
    'docker compose -f compose.yaml down -v',
    'docker compose -p tb-gym down -v',
    'docker compose --project-name=tb-gym -f compose.production.yaml down --volumes',
    'docker compose -p "tb-gym" down -v',
    'docker compose -p tbgym-drill down -v; docker compose down -v',
    'docker volume remove tb-gym_postgres-data',
    'docker volume rm tb-gym_postgres-data',
    'docker volume prune --all --force',
    'docker system prune -a --volumes',
  ],
  'killing by name': [
    'taskkill /IM node.exe /F',
    'taskkill //F //IM dotnet.exe',
    'Stop-Process -Name dotnet -Force',
    'Stop-Process -Force -ProcessName node',
    'Get-Process node | Stop-Process -Force',
    'Get-Process -Name dotnet -ErrorAction SilentlyContinue | Stop-Process',
    'pkill -f "ng serve"',
    'cd src/web && killall node',
    "Get-Process | Where-Object { $_.ProcessName -eq 'node' } | Stop-Process",
    'Get-Process node | ForEach-Object { Stop-Process -Id $_.Id -Force }',
    'kill -Name node',
    'taskkill /F /FI "IMAGENAME eq node.exe"',
  ],
  "everyone's uncommitted work": [
    'git reset --hard',
    'git reset --hard HEAD~1',
    'git checkout -- .',
    'git checkout .',
    'git restore .',
    'git restore --staged --worktree .',
    'git clean -fd',
    'git clean --force -x',
    'git stash',
    'git stash push -u -m wip',
    'cd "c:/Users/Admin/Desktop/TB gym" && git stash && npm test',
    `git -C "${PROJECT}" reset --hard`,
    `git -C "${PROJECT.replaceAll('\\', '/')}" checkout -- .`,
    `git -C '${PROJECT.replace(/^([A-Z]):/i, (_, drive) => `/${drive.toLowerCase()}`).replaceAll('\\', '/')}' stash`,
    'git -C src/web clean -fd',
    'git -C "$repo" reset --hard',
    'git -c core.autocrlf=false reset --hard',
    'git --no-pager stash',
    'git checkout -- src',
    'git checkout HEAD~1 -- src/web/',
    'git checkout docs',
    'git restore src\\backend',
    'git switch --discard-changes main',
    'git stash push -- src',
    'git stash clear',
    'git clean -xdf',
  ],
};

const ALLOWED = [
  'docker compose exec -T postgres dropdb -U tbgym --force --if-exists tbgym_demo',
  'docker exec tb-gym-postgres-1 dropdb -U tbgym --force --if-exists tbgym_demo_1204',
  'psql -U postgres -c \'DROP DATABASE IF EXISTS "tbgym_f11b" WITH (FORCE)\'',
  "$env:ConnectionStrings__Database = 'Host=127.0.0.1;Port=5432;Database=tbgym_u1;Username=postgres'; dotnet ef database drop --force",
  'docker exec tb-gym-postgres-1 psql -U tbgym -d tbgym -c "select count(*) from identity.\\"Users\\""',
  'docker rm --force tbgym-test-postgres',
  'docker compose down',
  'docker compose -p tbgym-drill -f compose.production.yaml down -v',
  'docker volume rm tbgym-drill_postgres-data',
  'docker compose --project-name tbgym-drill down --volumes',
  'docker compose -p tb-gym-drill down -v',
  'docker compose -f compose.production.yaml down',
  'docker run -v data:/data alpine ls',
  'taskkill /PID 1234 /T /F',
  'taskkill //PID 1234 //T //F',
  'Stop-Process -Id 1234 -Force',
  'Get-Process -Id 1234 | Stop-Process',
  'Get-NetTCPConnection -LocalPort 4310 | ForEach-Object { Stop-Process -Id $_.OwningProcess }',
  'Get-Process node | Select-Object Id, StartTime',
  'kill 1234',
  'git restore src/web/package-lock.json',
  'git restore ./src/web/package-lock.json',
  'git checkout -- src/web/src/app/app.ts',
  'git checkout .github/workflows/ci.yml',
  'git checkout -b fix/u1',
  'git checkout-index --all --prefix=../export/',
  'git restore --staged .',
  'git reset HEAD -- docs/ROADMAP.md',
  'git clean -nd',
  'git stash list',
  'git stash push -- src/web/a.ts',
  'git -C ../sandbox reset --hard',
  'git -C "$env:TEMP/x" status',
  `git -C "${PROJECT}" status --short`,
  'git --no-pager log -5',
  'git -c color.ui=false diff HEAD',
  'git switch main',
  'git checkout main',
  'git restore --staged src',
  'git stash push -m wip -- src/web/a.ts src/web/b.ts',
  'git clean -ndx',
  "cat <<'SQL' | docker exec -i tb-gym-postgres-1 psql -U tbgym -d tbgym_demo\nselect 1;\nSQL",
  'docker exec tb-gym-postgres-1 psql -U tbgym -d tbgym_demo -c "truncate notifications.\\"Outbox\\""',
  'Get-Process -Id 1234 | Where-Object { $_.HasExited } | Stop-Process',
  'git commit -m "Never run git reset --hard; never DROP DATABASE tbgym"',
  "git commit -m @'\nStop the guard's git stash\nand dropdb tbgym\n'@",
  'grep -rn "DROP DATABASE tbgym" docs',
  'rg "git stash" .claude | head',
  'cat > notes.md <<\'EOF\'\ndropdb tbgym\ngit reset --hard\nEOF\nls',
  'echo "do not run git stash"',
  'npm run build && npm run lint',
];

for (const [what, commands] of Object.entries(BLOCKED)) {
  test(`blocks: ${what}`, () => {
    for (const command of commands) assert.ok(reasonToBlock(command), `should be blocked: ${command}`);
  });
}

test('lets everything else through', () => {
  for (const command of ALLOWED) assert.equal(reasonToBlock(command), null, `should pass: ${command}`);
});

test('answers Claude Code the way a hook must', () => {
  const run = (input) => spawnSync(process.execPath, [fileURLToPath(new URL('./guard.mjs', import.meta.url))], { input, encoding: 'utf8' });
  const call = (command) => JSON.stringify({ tool_name: 'Bash', tool_input: { command } });
  const blocked = run(call('dropdb tbgym'));
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /tbgym holds the owner's own accounts/);
  assert.equal(run(call('ls')).status, 0);
  assert.equal(run(JSON.stringify({ tool_name: 'Read', tool_input: { file_path: 'a' } })).status, 0);
});
