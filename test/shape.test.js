import test from "node:test";
import assert from "node:assert/strict";
import { comparePayloads, inferShape } from "../lib/shape.js";

test("detects removed fields and type changes", () => {
  const result = comparePayloads(
    { id: 1, profile: { name: "Ada", active: true } },
    { id: "1", profile: { active: true } },
  );
  assert.deepEqual(
    result.changes.map(({ path, severity }) => [path, severity]),
    [["$.id", "breaking"], ["$.profile.name", "breaking"]],
  );
});

test("reports newly added fields as additive", () => {
  const result = comparePayloads({ id: 1 }, { id: 1, traceId: "abc" });
  assert.deepEqual(result.changes, [
    { path: "$.traceId", severity: "additive", message: "field was added" },
  ]);
});

test("array samples merge object fields as optional", () => {
  const shape = inferShape([{ id: 1, label: "a" }, { id: 2 }]);
  assert.equal(shape.items.properties.id.optional, false);
  assert.equal(shape.items.properties.label.optional, true);
});

test("empty arrays accept an unknown item shape", () => {
  const result = comparePayloads({ items: [] }, { items: [{ id: 1 }] });
  assert.deepEqual(result.changes, []);
});

test("identical heterogeneous arrays match regardless of variant order", () => {
  const result = comparePayloads(
    { items: [1, "one", null] },
    { items: [null, "two", 2] },
  );
  assert.deepEqual(result.changes, []);
});

test("merges all object samples even when a primitive is present", () => {
  const shape = inferShape([1, { id: 1 }, { id: 2, label: "a" }, { label: "b" }]);
  const object = shape.items.options.find((option) => option.kind === "object");
  assert.equal(object.properties.id.optional, true);
  assert.equal(object.properties.label.optional, true);
  assert.equal(object.properties.label.schema.kind, "string");
});

test("checks fields recursively in a matching union variant", () => {
  const result = comparePayloads(
    { items: [1, { id: 1, profile: { active: true, name: "Ada" } }] },
    { items: [2, { id: "2", profile: { active: true, traceId: "abc" } }] },
  );
  assert.deepEqual(
    result.changes.map(({ path, severity }) => [path, severity]),
    [
      ["$.items[].id", "breaking"],
      ["$.items[].profile.name", "breaking"],
      ["$.items[].profile.traceId", "additive"],
    ],
  );
});

test("reports widening a union to an unsupported type as breaking", () => {
  const result = comparePayloads([1, "a"], [1, "a", false]);
  assert.deepEqual(result.changes, [{
    path: "$[]",
    severity: "breaking",
    message: "type changed from union:number|string to union:boolean|number|string",
  }]);
});

test("a compatible subset of observed variants still checks nested fields", () => {
  assert.deepEqual(comparePayloads([1, { id: 1 }], [{ id: 2 }]).changes, []);
  assert.deepEqual(comparePayloads([1, { id: 1 }], [{}]).changes, [{
    path: "$[].id", severity: "breaking", message: "field was removed",
  }]);
});

test("nested array samples merge item variants and empty arrays are neutral", () => {
  const shape = inferShape([[], [1], ["a"]]);
  assert.equal(shape.items.kind, "array");
  assert.deepEqual(shape.items.items.options.map((option) => option.kind), ["number", "string"]);
  assert.deepEqual(comparePayloads([[], [1], ["a"]], [["b"], [2], []]).changes, []);
  assert.deepEqual(comparePayloads([[1], ["a"]], [[2], [false]]).changes.map(
    ({ path, severity }) => [path, severity],
  ), [["$[][]", "breaking"]]);
});
