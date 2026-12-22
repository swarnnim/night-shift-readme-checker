// Regression test for the pull-the-plug drill: start a pass with
// PAUSE_FOR_DRILL=1, SIGKILL it at the drill pause (inspect checkpointed,
// review next), resume the same pass ID, and prove the inspector never ran
// twice — the resumed run picks up at review.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PASS_ID = `drill-${Date.now()}`;

test("kill at drill_pause, resume, inspector runs exactly once", { timeout: 180000 }, async () => {
  const child = spawn("node", ["shift.mjs", "start", PASS_ID], {
    cwd: ROOT,
    env: { ...process.env, NIGHT_MODEL: "", PAUSE_FOR_DRILL: "1" },
  });
  let output = "";
  const paused = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`drill_pause never appeared. Output so far:\n${output}`)), 60000);
    child.stdout.on("data", (d) => {
      output += d.toString();
      if (output.includes("drill_pause")) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.stderr.on("data", (d) => {
      output += d.toString();
    });
  });
  await paused;
  child.kill("SIGKILL");
  await new Promise((resolve) => child.on("close", resolve));

  const checkpoint = JSON.parse(
    await readFile(join(ROOT, "checkpoints", `${PASS_ID}--sample-service.json`), "utf8"),
  );
  assert.deepEqual(checkpoint.completedNodeIds, ["input", "inspect"]);
  assert.deepEqual(checkpoint.nextNodeIds, ["review"]);

  const { stdout } = await execFileAsync("node", ["shift.mjs", "resume", PASS_ID], {
    cwd: ROOT,
    timeout: 170000,
    env: { ...process.env, NIGHT_MODEL: "" },
  });
  assert.match(stdout, new RegExp(`pass ${PASS_ID} resumed and done`));

  const report = await readFile(join(ROOT, "runs", `${PASS_ID}.md`), "utf8");
  assert.match(report, /Missing scripts: demo/);
  assert.match(report, /Missing scripts: none/);

  const log = await readFile(join(ROOT, "runs", `${PASS_ID}--sample-service.jsonl`), "utf8");
  const inspectFinished = log.split("\n").filter((l) => l.includes('"kind":"workflow.step.finished"') && l.includes('"nodeId":"inspect"')).length;
  assert.equal(inspectFinished, 1, `inspect finished ${inspectFinished} times after kill+resume`);
  const reviewFinished = log.split("\n").filter((l) => l.includes('"kind":"workflow.step.finished"') && l.includes('"nodeId":"review"')).length;
  assert.equal(reviewFinished, 1);
});
