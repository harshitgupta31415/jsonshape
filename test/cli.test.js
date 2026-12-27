import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const cli = fileURLToPath(new URL("../bin/jsonshape.js", import.meta.url));

test("CLI exits for heterogeneous contract changes in both modes", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "jsonshape-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const baseline = join(dir, "baseline.json");
  const candidate = join(dir, "candidate.json");
  writeFileSync(baseline, JSON.stringify({ items: [0, { id: 1 }] }));

  function run(items, mode) {
    writeFileSync(candidate, JSON.stringify({ items }));
    const result = spawnSync(process.execPath, [cli, baseline, candidate, "--mode", mode, "--json"], {
      encoding: "utf8",
    });
    assert.equal(result.stderr, "");
    return { status: result.status, ...JSON.parse(result.stdout) };
  }

  for (const mode of ["compatible", "exact"]) {
    const matching = run([{ id: 2 }, 1], mode);
    assert.equal(matching.status, 0);
    assert.equal(matching.compatible, true);
    assert.deepEqual(matching.changes, []);

    const breaking = run([1, { id: "2" }], mode);
    assert.equal(breaking.status, 1);
    assert.equal(breaking.compatible, false);
    assert.deepEqual(breaking.changes.map(({ path, severity }) => [path, severity]), [
      ["$.items[].id", "breaking"],
    ]);
  }

  const additive = run([1, { id: 2, traceId: "x" }], "compatible");
  assert.equal(additive.status, 0);
  assert.equal(additive.compatible, true);
  assert.deepEqual(additive.changes.map(({ path, severity }) => [path, severity]), [
    ["$.items[].traceId", "additive"],
  ]);
  const strict = run([1, { id: 2, traceId: "x" }], "exact");
  assert.equal(strict.status, 1);
  assert.equal(strict.compatible, false);
});
