---
name: night
description: Night shift. Builds a plan's open rows one after another without you, each in a fresh chat that checks, commits and pushes its row.
argument-hint: "[which plan, and until when; or: status, stop, how did it go]"
disable-model-invocation: true
effort: medium
---

The owner wants rows built while they are away. The plan runner does it (`scripts/start-plan-runner.ps1`, which starts
`scripts/plan-runner.ps1` as a Windows task): one fresh chat a row, which commits once its checks pass; the runner pushes
it, takes the next, and after the last one runs the whole backend suite and Vitest and starts one chat to mend what fails.
Your note `plan-runner` holds every trap met so far. It is very long: search it for the word you need.

They wrote: $ARGUMENTS

**status**: `.\scripts\start-plan-runner.ps1 -Status`. **stop**: `.\scripts\start-plan-runner.ps1 -Stop`; it ends after the
row it is on.

## Starting one

1. **Does the runner know this plan?** `-Plan` takes only the names in its list. For a new plan, add its name to both
   scripts and its prompt to `$planPrompts`, modelled on the newest one (the review plan's, in git: `git show 6f90cade:scripts/plan-runner.ps1`);
   show the owner the change, and commit on their word,
   because the runner refuses a folder with uncommitted changes.
2. **Questions now, not at three in the morning.** Read "Waiting for the owner" in that plan and ask what the next rows
   cannot do without, up to four at a time, your pick first. Write each answer with its date into the row. "Later" means the
   row leaves it out.
3. **Is the laptop ready?** Check, and say only what is missing:
   - `git status` shows no changed tracked file, and there is no `artifacts/plan-runner/runner.lock`;
   - on the charger, Docker answers (`docker info`), no Windows restart is waiting;
   - the Claude sign-in outlives the run: `auth status` with the newest `claude.exe` under
     `~/.vscode/extensions/anthropic.claude-code-*-win32-x64/resources/native-binary/` prints `loginExpiresAt`. The runner uses
     that copy, so the VS Code extension must stay installed even when nobody opens VS Code.
4. **Say what they are about to start**: how many rows, about an hour each, under one point of the weekly limit a row at the
   last measure (21 December 2026), and what will wait for them. Start on their go.
5. **Start**, in this order:
   - set `$planName` in `artifacts/plan-runner/resume-at-sign-in.ps1` to this plan, so a restarted laptop resumes the right
     one (its task ends on 31 December 2026, or at the first sign-in after a finished run: register it again when it is gone);
   - an end time lives only in the start line, and both scripts that restart a cut-off run would work past it: add
     `-NoNewStepAfter 08:00` to `$launch` in `resume-at-sign-in.ps1` and to `$arguments` in `guard.ps1`, and take it out again
     for a run without one;
   - `.\scripts\start-plan-runner.ps1 -Plan <plan> -Now`, with `-NoNewStepAfter 08:00` when they gave a time;
   - once `artifacts/plan-runner/runner.log` says "Runner started" and names the first row:
     `Start-ScheduledTask -TaskName 'TB Gym plan runner guard'`, which starts the run again after a failure that passes.
6. **Tell them**: charger in, lid open, never Sleep from the Start menu, leave the PowerShell window alone; this chat may be
   closed. It is over only at the line "Final check: ...", not when the last row is done.

## "How did it go?"

Read `-Status` and this run's part of `artifacts/plan-runner/summary.md`. Say first whether it finished, then the rows built
in the owner's words, what stopped it and whether it runs again, the final check's result, and the choices the rows listed
for them. Offer `/launch` to look at it.
