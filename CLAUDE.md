@AGENTS.md

## Claude Code only

- The owner works with roles, one job in one chat: `/lead`, `/designer`, `/builder`, `/teacher`, `/launch` and `/night` are
  skills in `.claude/skills/`; `researcher`, `tester` and `reviewer` are agents in `.claude/agents/`, which they also call
  with `/`. Send work to an agent only for facts from outside, a try in the browser or fresh eyes on a finished change;
  whoever builds a thing builds all of it.
- A live pass, a screenshot or a manual check runs on a copy from the `scratch-app` skill. Do not build a stack by hand:
  those left 84 GB of old builds and 195 databases behind.
- `.claude/hooks/guard.mjs` stops a few commands that cannot be undone. When it blocks one, do what its message says; do not
  look for a way around it.
