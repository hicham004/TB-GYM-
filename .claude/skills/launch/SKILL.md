---
name: launch
description: Opens TB Gym on this laptop at http://localhost:4200 with the demo data, closes it, or builds a fresh demo. Use when the owner asks to launch, run, start or see the app, for the link, for a sign-in, or to try it on their phone. Not for tests and live passes, which use scratch-app.
argument-hint: "[empty to open it; or: fresh, stop, phone]"
effort: low
---

Open TB Gym for the owner. They want the link, not the story.

They wrote: $ARGUMENTS

One script does it, from the project's folder, with a tool timeout of 600000:

```
powershell -NoProfile -ExecutionPolicy Bypass -File .claude/skills/launch/launch.ps1
```

| They want | Add |
| --- | --- |
| the app open, or the link | nothing: it starts Docker, picks the newest demo, builds today's code and prints the address and sign-ins. Already open, it only refreshes what is old |
| data dated today ("fresh") | `-Fresh`: a new demo database beside the old one, with the trainer partner's exercises and meals. About eleven minutes: run it in the background and say so |
| it closed | `-Stop` |
| to know what is running | `-Status` |

Answer with the address, two or three sign-ins that fit what they want to see, and the demo's age if the script says its
"today" has moved on. Nothing else.

- **A port is held by something else.** The script names it. If it is an older TB Gym window, run again with `-Replace`; if
  it is anything else, tell the owner.
- **On their phone:** open it here first, which brings the demo up to today's code, and note the database it names. Then
  `-Stop`, and open a window of its own with
  `.\scripts\demo-day.ps1 -KeepDemo -Configuration DemoDay -Database <that name>`. It serves the phone over the Wi-Fi and
  prints the address and a QR code. Never without `-KeepDemo`: it would drop the demo and what was loaded into it.
- **It says it is a COPY, or that the code does not compile:** a builder is at work in the folder. Pass that on in a line.
- It stays open when the chat closes, until `-Stop` or a restart of the laptop. The logs are in `artifacts/launch/owner/`.
- Their own accounts live in the `tbgym` database, which this never opens.
