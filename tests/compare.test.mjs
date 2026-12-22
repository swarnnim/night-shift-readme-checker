// Unit tests for the deterministic evidence comparison — the ground truth
// the morning report's `Missing scripts:` line comes from.
import test from "node:test";
import assert from "node:assert/strict";
import { compareReadmeScripts, extractReadmeCommands, extractPackageScripts } from "../shift.mjs";

test("extractReadmeCommands finds npm run commands", () => {
  const readme = "# S\n\n```sh\nnpm run demo\nnpm run-script build\nnpm run start\n```\n";
  assert.deepEqual(extractReadmeCommands(readme), ["build", "demo", "start"]);
});

test("extractReadmeCommands ignores npm install and other commands", () => {
  assert.deepEqual(extractReadmeCommands("npm install\nnpm test\n"), []);
});

test("extractPackageScripts lists script names sorted", () => {
  const pkg = JSON.stringify({ scripts: { start: "node x.js", "demo:local": "node y.js" } });
  assert.deepEqual(extractPackageScripts(pkg), ["demo:local", "start"]);
});

test("extractPackageScripts tolerates invalid JSON", () => {
  assert.deepEqual(extractPackageScripts("{not json"), []);
});

test("compare finds the known mismatch: README demo vs demo:local", () => {
  const result = compareReadmeScripts(
    "npm run demo\nnpm run start\n",
    JSON.stringify({ scripts: { "demo:local": "node index.js", start: "node index.js", lint: "node --check index.js" } }),
  );
  assert.deepEqual(result.missing, ["demo"]);
  assert.deepEqual(result.undocumented, ["demo:local", "lint"]);
});

test("compare reports a clean repo as clean", () => {
  const result = compareReadmeScripts(
    "npm run demo:local\nnpm run start\n",
    JSON.stringify({ scripts: { "demo:local": "node index.js", start: "node index.js" } }),
  );
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.undocumented, []);
});
