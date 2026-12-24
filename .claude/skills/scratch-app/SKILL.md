---
name: scratch-app
description: Starts a throwaway copy of TB Gym with demo data on ports of its own, and drives it in a real browser as any demo person. Use for every live pass, screenshot or manual check of a change. Never the owner's own app on 4200 and 5134.
user-invocable: false
---

# A copy to test on

Run from the project's folder. The scripts are in `.claude/skills/scratch-app/`.

```
powershell -NoProfile -ExecutionPolicy Bypass -File .claude/skills/scratch-app/scratch-app.ps1 -Start -Name u1
```

Name it after the row or the topic. It runs the code of the working folder and prints its address when it is ready: about
a minute, or twelve for the first copy of a day, which builds the demo data. Use a tool timeout of 600000. When it prints
NOT READY YET, run the same line again: the work goes on by itself meanwhile. A main chat runs it in the background and
works on; a subagent waits for it in the foreground.

| Then | |
| --- | --- |
| a change in `src/web` | shows by itself; wait for "Application bundle generation complete" in `artifacts/scratch-app/u1/web.log` |
| a change in the backend | `-Restart -Name u1`: half a minute, same data, new migrations applied. Code that does not compile leaves the copy as it was |
| the data spoiled | `-Stop`, then `-Start`: a clean copy in about a minute |
| the demo's own code changed | nothing: the next `-Start` notices and builds it again |
| only the API needed | `-Start -Name u1 -NoWeb`: faster, and 3 GB of memory less |
| finished | `-Stop -Name u1`, always. `-List` shows what is left running |

# Look at a screen

```
node .claude/skills/scratch-app/browser.cjs --copy u1 --as maya --go /,/progress --phone --out artifacts/interface-plan/u1
```

One line a screen: where it landed, its title, the still, then every console error, failed request, answer of 400 or more
and sideways scroll. `--text` prints what the screen says, which is far cheaper to read than a still. `--axe` lists
accessibility faults, `--full` the whole page, `--dark` dark mode; without `--phone` it is a 1440 × 900 desktop; without
`--as` a visitor.

For clicks, write a small script in `artifacts/` and run it with node:

```js
const { open } = require('C:/Users/Admin/Desktop/TB gym/.claude/skills/scratch-app/browser.cjs');
(async () => {
  const maya = await open({ copy: 'u1', as: 'maya', phone: true, out: 'artifacts/interface-plan/u1' });
  await maya.go('/training/program');
  await maya.page.getByRole('button', { name: /start/i }).first().click();
  await maya.settle();
  console.log(await maya.text(), maya.problems, await maya.shot('started'));
  await maya.close();
})();
```

`maya.page` is Playwright's page; `maya.api('GET', '/api/tenants')` calls the API as her. Two people at once: call `open` twice.

**Who to be** (all sign in with the same demo password, which the script knows): `maya` a client with a program, `coachLea`
and `coachOmar` coaches, `owner` the gym's owner; in TB Gym's own space `houseMax` on Max, `housePro` on Pro, `houseLogsAlone`
on Free, `houseJoinedToday` on day one, `houseCoach`, `houseOwner`, `platformAdmin`. The whole list is `ACCOUNTS` in
`src/web/e2e/live/support.ts`; who shows what is in `artifacts/scratch-app/demo-summary.txt`.

**Good to know**
- Ids change with every build of the demo: look people and programs up by name.
- No Worker runs, so notices and emails do not arrive by themselves. Links that would be emailed are in the API's answer
  (`developmentActionUrl`) and on the page as "Open local link".
- Signing in is limited to 30 a minute, uploads to 10 an hour.
- A swipe needs real touch events: `context.newCDPSession(page)` and `Input.dispatchTouchEvent`.
- The demo has no progress photos and no gym logo.
- A sheet sits on the bottom edge below 768 px and in the middle above it.
