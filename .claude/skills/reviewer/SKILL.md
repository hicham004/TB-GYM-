---
name: reviewer
description: Reviewer. Reads a finished change with fresh eyes against its plan row and the rules that must never break, and reports only faults it can prove.
argument-hint: "[a row, a commit or files; empty = everything uncommitted]"
disable-model-invocation: true
context: fork
agent: reviewer
---

The owner asks you to review:

$ARGUMENTS

If nothing is written above, review the uncommitted work under `src/`, `tests/` and `scripts/`. If there is none, review
the newest commit that touched them, and say so in your first line.
