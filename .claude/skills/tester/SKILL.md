---
name: tester
description: Tester. Uses the app in a real browser as a trainee or a coach, on a phone and a laptop, and reports what breaks or confuses, with pictures.
argument-hint: "[what to try, and as whom; empty = the latest change]"
disable-model-invocation: true
context: fork
agent: tester
---

The owner asks you to try this:

$ARGUMENTS

If nothing is written above, try what changed last: the uncommitted work under `src/`, or else the newest commit that
touched `src/`. Say in your first line what you chose.
