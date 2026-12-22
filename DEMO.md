# Demo script — Night Shift README Checker (≤ 3 minutes)

Shot list for the submission video. Keep every shot on screen long enough
to read. Total target: 2:45.

## 0:00–0:20 — What it does

Open `runs/first-pass.md` (the morning report) on screen.

> "A README tells a new developer to run `npm run demo`. The package.json
> never defined it. This checker catches that before the next person clones
> the repo — two Omega agents, an inspector and a reviewer, check every
> target repo every night and leave this morning report."

Point at the table row: `sample-service | demo | demo:local, lint`.

## 0:20–0:50 — The agents running

Terminal: `node shift.mjs start first-pass`. Show the checkpoint lines as
they print:

```
checkpoint: superstep 1, done [input, inspect], next [review]
checkpoint: superstep 2, done [input, inspect, review], next [final]
```

> "Two agents on Omega — the inspector explains the mismatch, the reviewer
> checks it against the original script lists. Every step checkpoints to
> disk before the next one starts."

## 0:50–1:50 — The pull-the-plug test (the longest part)

Terminal 1: `PAUSE_FOR_DRILL=1 node shift.mjs start recovery-demo`.
Wait for `drill_pause`. Open `runs/recovery-demo--sample-service.jsonl`
and point at the last lines: `inspect` finished, `review` is next.

Kill the process on screen (`kill -9 <pid>` — or Ctrl+C). Show the
checkpoint file `checkpoints/recovery-demo--sample-service.json`:

```json
"completedNodeIds": ["input", "inspect"],
"nextNodeIds": ["review"]
```

Terminal 2: `node shift.mjs resume recovery-demo`. Show it finishing, then
the log again: `inspect` finished exactly **once** across the kill and the
resume — the resumed run started at `review`. Then `cat
runs/recovery-demo.md` — the report is complete.

> "The step that finished before the kill never ran again. That is the
> whole point: a night shift that survives the night."

## 1:50–2:20 — The 6-hour run

Open `runs/shift-summary.md`:

```
Started: ...
Last pass finished: ...
Passes: pass-..., pass-..., ...
Failed passes: none
```

> "Twenty-four passes, one every fifteen minutes, six hours unattended.
> Each pass has its own run ID, its own JSONL log, and its own morning
> report. Nothing in the log is edited after the fact."

## 2:20–2:45 — SonarQube + close

Show the SonarQube Cloud project page for `main` with the quality gate
**Passed** next to the commit SHA (see README — the gate computes after the
second analysis of `main`).

> "Same commit SHA in the report, in the repo, and in SonarQube. That is
> the morning report I would actually want to open."

## Evidence checklist (what the judges can re-run)

- `npm ci && npm test` — 8 tests, including the kill-and-resume drill.
- `node shift.mjs start first-pass` — report says `Missing scripts: demo`.
- Edit `sample-service/README.md`: `npm run demo` → `npm run demo:local`,
  run `node shift.mjs start clean-pass` — report says
  `Missing scripts: none`. Restore the README afterwards.
- `PAUSE_FOR_DRILL=1 node shift.mjs start recovery-demo`, kill at
  `drill_pause`, `node shift.mjs resume recovery-demo` — inspect runs once.
- `bash overnight.sh` — 24 passes, 15 minutes apart, 6 hours (run
  separately; not during the drill).
