# Night Shift README Checker

Two [Omega](https://docs.futureagi.com) agents — a **README inspector** and a
**README reviewer** — watch a Node.js repo's README, compare every `npm run`
command in it against the scripts in `package.json`, and leave the maintainer
a Markdown morning report. The checker saves progress to disk after every
step, so a killed process resumes at the next step instead of starting over.

Built for the [Night Shift](https://www.wemakedevs.org/hackathons/nightshift)
hackathon (WeMakeDevs × Sonar × Future AGI, 17–23 December 2026).

## What it does

For every target repo in `targets.json`, one pass:

1. **Reads the evidence** — `npm run <name>` commands from `README.md` and
   script names from `package.json`.
2. **Inspector agent** explains each mismatch: a README command with no
   matching script (a reader following the README hits a missing-script
   error).
3. **Reviewer agent** checks the inspector's explanation against the original
   lists and suggests one concrete repair per missing script.
4. **Writes a morning report** — `runs/<passId>.md` — with, per target:
   `Missing scripts:`, `Undocumented scripts:` (scripts defined in
   `package.json` that the README never mentions), the commit SHA, and the
   SonarQube quality-gate status next to that SHA.
5. **Appends a JSONL run log** (`runs/<runId>.jsonl`) and updates the shift
   summary (`runs/shift-summary.md` — start time, end time, pass IDs, failed
   passes).

The `Missing scripts:` line always comes straight from the file comparison,
never from model text — the agents explain and review; they do not invent
findings. A finding repeated on every pass gets one line with the first and
last time it was seen.

## The demo fixture

`sample-service/` is a small Node.js repo whose README says `npm run demo`
while its `package.json` only defines `demo:local`. `sample-service-clean/`
is the matching clean case. Both are checked on every pass (`targets.json`).

## Requirements

- Node.js 22.18 or later
- A model for Omega. The default run uses scripted replies through Omega's
  keyless echo provider (no key, no download) — the workflow, both agents,
  checkpoints and resume are all real. For live agent text, install
  [Ollama](https://ollama.com), pull the model, and set `NIGHT_MODEL`:

```sh
ollama pull qwen2.5:3b
export NIGHT_MODEL=ollama:qwen2.5:3b
```

## Run it

```sh
npm ci
node shift.mjs start first-pass
cat runs/first-pass.md
```

The report should contain `Missing scripts: demo` for `sample-service` and
`Missing scripts: none` for `sample-service-clean`.

Check a single repo of your own instead of the targets list:

```sh
node shift.mjs start my-repo /path/to/your/node-project
cat runs/my-repo.md
```

## The pull-the-plug drill

```sh
export NIGHT_MODEL=ollama:qwen2.5:3b   # or leave unset for scripted replies
PAUSE_FOR_DRILL=1 node shift.mjs start recovery-demo
```

Wait for `drill_pause` — the log says `inspect` is checkpointed and `review`
is next — then kill the process (Ctrl+C, or `kill -9 <pid>`) within 30
seconds. Start a new process with the same pass ID:

```sh
node shift.mjs resume recovery-demo
cat runs/recovery-demo.jsonl
cat runs/recovery-demo.md
```

The resumed run starts at `review`. There is no second `inspect` step in
the log: finished steps are never repeated. A step interrupted before its
checkpoint may run again — that is expected; checkpoints are taken after
every superstep, written to a temporary file and renamed over the previous
checkpoint, so a kill mid-write leaves the previous checkpoint whole.

## The 6-hour unattended run

`overnight.sh` checks every target every 15 minutes for 6 hours (24 passes),
each pass with its own run ID, and writes `runs/shift-summary.md` at the end:

```sh
export NIGHT_MODEL=ollama:qwen2.5:3b
bash overnight.sh
```

Run the restart drill separately — the overnight run is the clean,
uninterrupted log the submission needs.

**Model used for the submitted overnight run:** `ollama:clinic-receptionist-gguf:latest`
(Qwen3-0.6B-Q8_0, served locally by Ollama). The `qwen2.5:3b` pull kept
failing on this machine — the registry manifest fetch timed out repeatedly
(`context deadline exceeded`) — so the run used the Ollama model already
available locally instead. The findings in every report come from the
deterministic README/package.json comparison, never from model text.

## Configuration

| Variable | Default | What it does |
| --- | --- | --- |
| `NIGHT_MODEL` | _(unset: scripted replies)_ | Omega model id, e.g. `ollama:qwen2.5:3b` |
| `PAUSE_FOR_DRILL` | `0` | `1` pauses 30 s after the `inspect` checkpoint |
| `SONAR_GATE_STATUS` | `not checked (no SonarQube project linked yet)` | Quality-gate status printed next to each commit SHA in the report |

`targets.json` lists the repos checked on every pass. Each entry is
`{ "path": "<dir with README.md and package.json>", "label": "<name>" }`.

## Files

| File | What it is |
| --- | --- |
| `shift.mjs` | The checker: evidence comparison, the two Omega agents, checkpointing, reports |
| `overnight.sh` | 15-minute loop for the 6-hour unattended run |
| `targets.json` | Target repos checked on every pass |
| `sample-service/`, `sample-service-clean/` | Fixtures: the known mismatch, and the clean case |
| `tests/` | Unit + end-to-end checks (`npm test`) |
| `runs/` | Per-pass reports, JSONL logs, shift summary (generated, git-ignored) |
| `checkpoints/` | Per-run Omega checkpoints (generated, git-ignored — never committed) |
| `.sonarcloud.properties` | SonarQube Cloud automatic-analysis tuning |

## SonarQube

The repo is set up for SonarQube Cloud automatic analysis
(`.sonarcloud.properties` excludes `node_modules/`, `runs/` and `*.jsonl`).
The quality gate is computed only after the **second** analysis of `main`,
so the history is two genuine commits: the entry, then the unattended-run
launcher. The default **Sonar way** gate is used untouched.

## Licence

MIT — see [LICENSE](LICENSE).
