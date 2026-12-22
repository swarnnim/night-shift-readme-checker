// Night Shift README Checker
// Two Omega agents (inspector + reviewer) check the `npm run` commands in a
// target repo's README against the scripts in its package.json, checkpoint
// after every step, survive a kill, and write a Markdown morning report.
//
// Usage:
//   node shift.mjs start <passId> [targetDir ...]   # one pass over targets.json (or the given dirs)
//   node shift.mjs resume <passId>                  # resume an interrupted pass from its checkpoints
//
// Model: set NIGHT_MODEL to an Omega model id, e.g. ollama:qwen2.5:3b.
// Without NIGHT_MODEL the run uses Omega's keyless echo provider with
// scripted replies (the same first-run mode as the official starter): the
// workflow, the two agents, the checkpoints and the resume path are all real,
// and the `Missing scripts:` / `Undocumented scripts:` lines in the report
// always come from the deterministic file comparison, never from model text.
// Set PAUSE_FOR_DRILL=1 to pause 30 s after the inspect checkpoint so the
// process can be killed and resumed (the pull-the-plug drill).

import { readFile, writeFile, rename, mkdir, appendFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve, basename } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  AgentWorkflowRunner,
  agent,
  agentStep,
  createOmega,
  createProviderFromModel,
  defineWorkflow,
  echoModel,
  inputStep,
  outputStep,
} from "@future-agi/omega-core";

const execFileAsync = promisify(execFile);
const ROOT = resolve(import.meta.dirname ?? ".");
const RUNS_DIR = join(ROOT, "runs");
const CHECKPOINTS_DIR = join(ROOT, "checkpoints");
const MODEL = process.env.NIGHT_MODEL ?? "";
const SCRIPTED = MODEL === "" || MODEL === "scripted";
const PAUSE_FOR_DRILL = process.env.PAUSE_FOR_DRILL === "1";
const SONAR_GATE_STATUS = process.env.SONAR_GATE_STATUS ?? "not checked (no SonarQube project linked yet)";

// ---------------------------------------------------------------------------
// Deterministic evidence: the ground truth for the report. The agents explain
// and review it; they never invent it.
// ---------------------------------------------------------------------------

export function extractReadmeCommands(readme) {
  const found = new Set();
  for (const match of readme.matchAll(/npm\s+(?:run|run-script)\s+([A-Za-z0-9:_-]+)/g)) {
    found.add(match[1]);
  }
  return [...found].sort();
}

export function extractPackageScripts(pkgJson) {
  let parsed;
  try {
    parsed = JSON.parse(pkgJson);
  } catch {
    return [];
  }
  return Object.keys(parsed.scripts ?? {}).sort();
}

/** Compare README commands with package.json scripts. Both directions. */
export function compareReadmeScripts(readme, pkgJson) {
  const readmeCommands = extractReadmeCommands(readme);
  const packageScripts = extractPackageScripts(pkgJson);
  const missing = readmeCommands.filter((c) => !packageScripts.includes(c));
  const undocumented = packageScripts.filter((s) => !readmeCommands.includes(s));
  return { readmeCommands, packageScripts, missing, undocumented };
}

function slug(dir) {
  return basename(resolve(dir)).replace(/[^A-Za-z0-9._-]+/g, "-");
}

async function gitSha(dir) {
  try {
    const { stdout } = await execFileAsync("git", ["-C", dir, "rev-parse", "HEAD"], { timeout: 5000 });
    return stdout.trim();
  } catch {
    return "not a git repo";
  }
}

async function writeAtomic(path, text) {
  await mkdir(join(path, ".."), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  await writeFile(tmp, text);
  await rename(tmp, path);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Omega: two agents, one workflow, checkpoint after every superstep.
// ---------------------------------------------------------------------------

function buildAgents(model) {
  const inspector = agent({
    name: "README inspector",
    instructions:
      "You inspect one Node.js repo. You are given the exact list of `npm run` commands " +
      "in its README and the exact list of scripts in its package.json, plus the two " +
      "computed differences: scripts the README tells readers to run that do not exist " +
      "(missing), and scripts defined in package.json that the README never mentions " +
      "(undocumented). Explain each missing script in one short sentence: what a reader " +
      "following the README would hit. Do not invent script names. Quote the computed " +
      "lists exactly; if a list is empty, say so.",
    model,
    tools: [],
  });
  const reviewer = agent({
    name: "README reviewer",
    instructions:
      "You review the inspector's explanation against the original evidence: the README " +
      "command list, the package.json script list, and the computed missing and " +
      "undocumented lists. Confirm every script name the inspector mentions appears in " +
      "the evidence, and flag any name that does not. Then give one concrete repair " +
      "suggestion per missing script: either add the script to package.json or change " +
      "the README command. Never suggest adding a README mention for a script that is " +
      "already mentioned there. Keep it short.",
    model,
    tools: [],
  });
  return { inspector, reviewer };
}

function buildWorkflow(inspector, reviewer) {
  return defineWorkflow({
    name: "readme-check",
    steps: [
      inputStep(),
      agentStep("inspect", inspector, {
        input:
          "Target repo: {{input.repo}}\n" +
          "README commands: {{input.readmeCommands}}\n" +
          "package.json scripts: {{input.packageScripts}}\n" +
          "Missing scripts (README says run, package.json lacks): {{input.missing}}\n" +
          "Undocumented scripts (package.json defines, README never mentions): {{input.undocumented}}\n" +
          "Explain each missing script in one short sentence.",
      }),
      agentStep("review", reviewer, {
        input:
          "Evidence — README commands: {{input.readmeCommands}}; package.json scripts: " +
          "{{input.packageScripts}}; missing: {{input.missing}}; undocumented: " +
          "{{input.undocumented}}.\nInspector's explanation:\n{{nodes.inspect.content}}\n" +
          "Check every script name against the evidence and give one repair suggestion per missing script.",
      }),
      outputStep("final", { inputFrom: "nodes.review.content" }),
    ],
  });
}

function buildRunner({ runId, logLine }) {
  const model = SCRIPTED ? "echo" : MODEL;
  const { inspector, reviewer } = buildAgents(model);
  const providers = SCRIPTED ? [echoModel()] : [createProviderFromModel(MODEL)];
  const app = createOmega({ providers, tools: [] });
  const checkpointFile = join(CHECKPOINTS_DIR, `${runId}.json`);

  const onEvent = async (event) => {
    await logLine({
      ts: new Date().toISOString(),
      runId,
      kind: event.kind,
      superstep: event.superstep ?? null,
      nodeId: event.nodeId ?? null,
      completed: event.checkpoint?.completedNodeIds ?? null,
      next: event.checkpoint?.nextNodeIds ?? null,
    });
    if (event.kind === "workflow.checkpointed" && event.checkpoint) {
      await writeAtomic(checkpointFile, JSON.stringify(event.checkpoint, null, 2));
      console.log(
        `checkpoint: superstep ${event.checkpoint.superstep}, done [${event.checkpoint.completedNodeIds.join(", ")}], next [${event.checkpoint.nextNodeIds.join(", ")}]`,
      );
      if (
        PAUSE_FOR_DRILL &&
        event.checkpoint.completedNodeIds.includes("inspect") &&
        event.checkpoint.nextNodeIds.includes("review")
      ) {
        console.log("drill_pause: inspect is checkpointed, review is next. Kill this process now (Ctrl+C / SIGKILL) within 30 s to run the pull-the-plug drill.");
        await logLine({ ts: new Date().toISOString(), runId, kind: "drill_pause", completed: ["input", "inspect"], next: ["review"] });
        await sleep(30000);
      }
    }
  };

  const runner = new AgentWorkflowRunner({
    runtime: app.runtime,
    agents: [inspector.spec, reviewer.spec],
    onEvent,
  });
  return { runner, workflow: buildWorkflow(inspector, reviewer), checkpointFile };
}

function stepContent(run, stepId) {
  const step = run.steps?.find((s) => s.nodeId === stepId || s.id === stepId);
  if (!step) return "";
  const content = step.content ?? step.output;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((p) => p.text ?? JSON.stringify(p)).join("\n");
  return content == null ? "" : JSON.stringify(content);
}

// ---------------------------------------------------------------------------
// One target, one Omega run.
// ---------------------------------------------------------------------------

async function runTarget({ passId, target, resumeFrom }) {
  const dir = resolve(ROOT, target.path);
  const runId = `${passId}--${slug(dir)}`;
  const readme = await readFile(join(dir, "README.md"), "utf8");
  const pkgJson = await readFile(join(dir, "package.json"), "utf8");
  const evidence = compareReadmeScripts(readme, pkgJson);
  const sha = await gitSha(dir);

  await mkdir(RUNS_DIR, { recursive: true });
  await mkdir(CHECKPOINTS_DIR, { recursive: true });
  const jsonlFile = join(RUNS_DIR, `${runId}.jsonl`);
  const logLine = async (obj) => appendFile(jsonlFile, `${JSON.stringify(obj)}\n`);

  const input = {
    repo: target.path,
    readmeCommands: evidence.readmeCommands.join(", ") || "(none)",
    packageScripts: evidence.packageScripts.join(", ") || "(none)",
    missing: evidence.missing.join(", ") || "(none)",
    undocumented: evidence.undocumented.join(", ") || "(none)",
  };

  const { runner, workflow, checkpointFile } = buildRunner({ runId, logLine });
  let run;
  if (resumeFrom) {
    console.log(`resuming ${runId} from ${checkpointFile} (finished steps are not re-run)`);
    run = await runner.resume(workflow.workflow, { input }, { checkpoint: resumeFrom });
  } else {
    console.log(`starting ${runId} for ${target.path} (model: ${SCRIPTED ? "scripted (echo provider)" : MODEL})`);
    run = await runner.run(workflow.workflow, { input });
  }
  await logLine({ ts: new Date().toISOString(), runId, kind: `run.${run.status}`, steps: run.steps?.map((s) => s.nodeId ?? s.id) ?? [] });

  let inspectorNote = stepContent(run, "inspect");
  let reviewerNote = stepContent(run, "review");
  if (SCRIPTED) {
    // The echo provider returns the prompt back, not an agent reply. Say so
    // plainly and use deterministic scripted notes built from the evidence.
    inspectorNote =
      evidence.missing.length === 0
        ? "Scripted reply (no model configured): the README commands all exist in package.json, so there is nothing to explain."
        : `Scripted reply (no model configured): README tells readers to run ${evidence.missing.map((m) => `npm run ${m}`).join(", ")}, but package.json defines no such script — a reader following the README gets a missing-script error.`;
    reviewerNote =
      evidence.missing.length === 0
        ? "Scripted reply (no model configured): verified against the evidence — no missing scripts, nothing to repair."
        : `Scripted reply (no model configured): verified against the evidence — ${evidence.missing.join(", ")} is genuinely missing. Repair: add the script to package.json or change the README command to an existing script.`;
  }

  return {
    label: target.label ?? target.path,
    path: target.path,
    runId,
    status: run.status,
    sha,
    evidence,
    inspectorNote: inspectorNote.trim(),
    reviewerNote: reviewerNote.trim(),
    checkpointFile: `checkpoints/${runId}.json`,
    logFile: `runs/${runId}.jsonl`,
    stepsRun: run.steps?.map((s) => s.nodeId ?? s.id) ?? [],
  };
}

// ---------------------------------------------------------------------------
// Pass bookkeeping: one pass = one run per target. The pass file records which
// targets finished, so `resume` never repeats a finished target.
// ---------------------------------------------------------------------------

async function loadTargets(extraDirs) {
  if (extraDirs.length > 0) return extraDirs.map((d) => ({ path: d, label: slug(d) }));
  const raw = await readFile(join(ROOT, "targets.json"), "utf8");
  return JSON.parse(raw);
}

function passFile(passId) {
  return join(RUNS_DIR, `${passId}.pass.json`);
}

async function loadPass(passId) {
  return JSON.parse(await readFile(passFile(passId), "utf8"));
}

function formatList(list) {
  return list.length === 0 ? "none" : list.join(", ");
}

function reportMarkdown({ passId, startedAt, endedAt, results }) {
  const lines = [
    `# Night Shift morning report — ${passId}`,
    ``,
    `Pass started ${startedAt}, finished ${endedAt}. Two Omega agents (README inspector + README reviewer) checked every target repo's README commands against its package.json scripts.`,
    ``,
    `| Target | Missing scripts | Undocumented scripts | Commit | SonarQube gate |`,
    `| --- | --- | --- | --- | --- |`,
  ];
  for (const r of results) {
    const shaShort = /^[0-9a-f]{40}$/.test(r.sha) ? r.sha.slice(0, 12) : r.sha;
    lines.push(`| ${r.label} | ${formatList(r.evidence.missing)} | ${formatList(r.evidence.undocumented)} | \`${shaShort}\` | ${SONAR_GATE_STATUS} |`);
  }
  lines.push(``);
  for (const r of results) {
    lines.push(`## ${r.label}`);
    lines.push(``);
    lines.push(`- Repo: \`${r.path}\``);
    lines.push(`- Commit SHA: \`${r.sha}\``);
    lines.push(`- SonarQube quality gate: ${SONAR_GATE_STATUS}`);
    lines.push(`- Run: \`${r.runId}\` (status: ${r.status}; steps: ${r.stepsRun.join(", ")})`);
    lines.push(`- Checkpoint: \`${r.checkpointFile}\` — Log: \`${r.logFile}\``);
    lines.push(`- README commands: ${formatList(r.evidence.readmeCommands)}`);
    lines.push(`- package.json scripts: ${formatList(r.evidence.packageScripts)}`);
    lines.push(`- Missing scripts: ${formatList(r.evidence.missing)}`);
    lines.push(`- Undocumented scripts: ${formatList(r.evidence.undocumented)}`);
    lines.push(``);
    lines.push(`### Inspector`);
    lines.push(``);
    lines.push(r.inspectorNote);
    lines.push(``);
    lines.push(`### Reviewer`);
    lines.push(``);
    lines.push(r.reviewerNote);
    lines.push(``);
  }
  lines.push(`---`);
  lines.push(``);
  lines.push("Repair suggestions live with each finding above, in their own section, separate from the `Missing scripts:` line — that line always comes straight from the file comparison. A finding repeated on every pass gets one line with the first and last time it was seen; see `runs/shift-summary.md`.");
  return lines.join("\n");
}

async function writeShiftSummary() {
  const files = (await readdir(RUNS_DIR)).filter((f) => f.endsWith(".pass.json")).sort();
  const passes = [];
  for (const f of files) {
    passes.push(JSON.parse(await readFile(join(RUNS_DIR, f), "utf8")));
  }
  const failed = passes.flatMap((p) => (p.results ?? []).filter((r) => r.status !== "succeeded").map((r) => r.runId));
  const lines = [
    `# Night Shift — shift summary`,
    ``,
    `Started: ${passes[0]?.startedAt ?? "(no passes yet)"}`,
    `Last pass finished: ${passes[passes.length - 1]?.endedAt ?? "(no passes yet)"}`,
    `Passes: ${passes.map((p) => p.passId).join(", ") || "(none)"}`,
    `Failed passes: ${failed.length === 0 ? "none" : failed.join(", ")}`,
    ``,
    `| Pass | Started | Finished | Targets | Status |`,
    `| --- | --- | --- | --- | --- |`,
  ];
  for (const p of passes) {
    const status = (p.results ?? []).every((r) => r.status === "succeeded") ? "succeeded" : "FAILED";
    lines.push(`| ${p.passId} | ${p.startedAt} | ${p.endedAt ?? "(in progress)"} | ${(p.results ?? []).map((r) => r.label).join(", ")} | ${status} |`);
  }
  await writeFile(join(RUNS_DIR, "shift-summary.md"), `${lines.join("\n")}\n`);
  return { passes: passes.length, failed };
}

async function cmdStart(passId, extraDirs) {
  const startedAt = new Date().toISOString();
  const targets = await loadTargets(extraDirs);
  const results = [];
  // Write the pass file up front (status: in progress) so a kill mid-pass
  // still leaves `resume` something to pick up: the target list, the pass
  // start time, and every target finished so far.
  await writeAtomic(passFile(passId), JSON.stringify({ passId, startedAt, endedAt: null, targets, results }, null, 2));
  for (const target of targets) {
    try {
      results.push(await runTarget({ passId, target }));
    } catch (err) {
      console.error(`target ${target.path} failed: ${err.message}`);
      results.push({
        label: target.label ?? target.path,
        path: target.path,
        runId: `${passId}--${slug(resolve(ROOT, target.path))}`,
        status: "failed",
        sha: await gitSha(resolve(ROOT, target.path)),
        evidence: { readmeCommands: [], packageScripts: [], missing: [], undocumented: [] },
        inspectorNote: `Run failed before the inspector finished: ${err.message}`,
        reviewerNote: "No review — the inspector step did not complete.",
        checkpointFile: "",
        logFile: "",
        stepsRun: [],
      });
    }
    await writeAtomic(passFile(passId), JSON.stringify({ passId, startedAt, endedAt: null, targets, results }, null, 2));
  }
  const endedAt = new Date().toISOString();
  await writeAtomic(passFile(passId), JSON.stringify({ passId, startedAt, endedAt, results }, null, 2));
  await writeFile(join(RUNS_DIR, `${passId}.md`), `${reportMarkdown({ passId, startedAt, endedAt, results })}\n`);
  const summary = await writeShiftSummary();
  await appendFile(
    join(RUNS_DIR, "shift-summary.jsonl"),
    `${JSON.stringify({ passId, startedAt, endedAt, status: results.every((r) => r.status === "succeeded") ? "succeeded" : "failed", runIds: results.map((r) => r.runId), failedPasses: results.filter((r) => r.status !== "succeeded").map((r) => r.runId) })}\n`,
  );
  console.log(`pass ${passId} done: ${results.map((r) => `${r.label}=${r.status}`).join(", ")} — report runs/${passId}.md (shift: ${summary.passes} passes, failed: ${summary.failed.length === 0 ? "none" : summary.failed.join(", ")})`);
}

async function cmdResume(passId) {
  const pass = await loadPass(passId);
  const startedAt = pass.startedAt;
  const targets = pass.targets ?? (pass.results ?? []).map((r) => ({ path: r.path, label: r.label }));
  const savedByPath = new Map((pass.results ?? []).map((r) => [r.path, r]));
  const results = [];
  for (const target of targets) {
    const saved = savedByPath.get(target.path);
    if (saved?.status === "succeeded") {
      console.log(`skipping finished target ${saved.label} (run ${saved.runId} already succeeded — not repeated)`);
      results.push(saved);
      continue;
    }
    if (saved) {
      const checkpointPath = join(CHECKPOINTS_DIR, `${saved.runId}.json`);
      if (!existsSync(checkpointPath)) {
        console.error(`no checkpoint for ${saved.runId}; cannot resume — re-run start for this pass`);
        results.push(saved);
        continue;
      }
      const checkpoint = JSON.parse(await readFile(checkpointPath, "utf8"));
      results.push(await runTarget({ passId, target, resumeFrom: checkpoint }));
    } else {
      // No finished result was recorded for this target — it was either
      // never started, or killed mid-run. A checkpoint file means the
      // latter: resume from it so finished steps are not repeated.
      const runId = `${passId}--${slug(resolve(ROOT, target.path))}`;
      const checkpointPath = join(CHECKPOINTS_DIR, `${runId}.json`);
      if (existsSync(checkpointPath)) {
        console.log(`target ${target.path} was killed mid-run — resuming ${runId} from its checkpoint`);
        const checkpoint = JSON.parse(await readFile(checkpointPath, "utf8"));
        results.push(await runTarget({ passId, target, resumeFrom: checkpoint }));
      } else {
        console.log(`target ${target.path} never started before the kill — running it fresh`);
        results.push(await runTarget({ passId, target }));
      }
    }
    await writeAtomic(passFile(passId), JSON.stringify({ passId, startedAt, endedAt: null, targets, results }, null, 2));
  }
  const endedAt = new Date().toISOString();
  await writeAtomic(passFile(passId), JSON.stringify({ passId, startedAt, endedAt, results }, null, 2));
  await writeFile(join(RUNS_DIR, `${passId}.md`), `${reportMarkdown({ passId, startedAt, endedAt, results })}\n`);
  await writeShiftSummary();
  console.log(`pass ${passId} resumed and done — report runs/${passId}.md`);
}

const [command, passId, ...rest] = process.argv.slice(2);
if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    if (command === "start" && passId) await cmdStart(passId, rest);
    else if (command === "resume" && passId) await cmdResume(passId);
    else {
      console.error("Usage:\n  node shift.mjs start <passId> [targetDir ...]\n  node shift.mjs resume <passId>");
      process.exit(2);
    }
  } catch (err) {
    console.error(`error: ${err.stack ?? err.message}`);
    process.exit(1);
  }
}
