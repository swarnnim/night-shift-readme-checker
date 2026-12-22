// End-to-end test: runs the real CLI in scripted mode (Omega echo provider,
// no model download, no key) and checks the morning report, the checkpoints
// and the JSONL log.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PASS_ID = `e2e-${Date.now()}`;

test("one pass over both fixtures produces the right report", { timeout: 180000 }, async () => {
  const { stdout, stderr } = await execFileAsync("node", ["shift.mjs", "start", PASS_ID], {
    cwd: ROOT,
    timeout: 170000,
    env: { ...process.env, NIGHT_MODEL: "" },
  });
  assert.match(stdout, new RegExp(`pass ${PASS_ID} done`));

  const report = await readFile(join(ROOT, "runs", `${PASS_ID}.md`), "utf8");
  // The known mismatch in sample-service.
  assert.match(report, /Missing scripts: demo/);
  // The reverse check: scripts package.json defines that the README never mentions.
  assert.match(report, /Undocumented scripts: demo:local, lint/);
  // The clean fixture.
  assert.match(report, /Missing scripts: none/);
  // SonarQube gate status sits next to the commit SHA.
  assert.match(report, /SonarQube quality gate:/);

  const pass = JSON.parse(await readFile(join(ROOT, "runs", `${PASS_ID}.pass.json`), "utf8"));
  assert.equal(pass.results.length, 2);
  for (const result of pass.results) {
    assert.equal(result.status, "succeeded", `target ${result.label} failed: ${stderr}`);
    assert.ok(existsSync(join(ROOT, "checkpoints", `${result.runId}.json`)), `missing checkpoint for ${result.runId}`);
    const log = await readFile(join(ROOT, "runs", `${result.runId}.jsonl`), "utf8");
    // At least one checkpoint event was recorded.
    assert.match(log, /workflow\.checkpointed/);
    // Each step finished exactly once — the inspector never ran twice.
    const inspectFinished = log.split("\n").filter((l) => l.includes('"kind":"workflow.step.finished"') && l.includes('"nodeId":"inspect"')).length;
    assert.equal(inspectFinished, 1, `inspect finished ${inspectFinished} times for ${result.runId}`);
  }

  const summary = await readFile(join(ROOT, "runs", "shift-summary.md"), "utf8");
  assert.match(summary, new RegExp(PASS_ID));
  assert.match(summary, /Failed passes: none/);
});
