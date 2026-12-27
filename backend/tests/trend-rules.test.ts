import test from "node:test";
import assert from "node:assert/strict";
import { detectTrends, type Reading } from "../services/trend-rules";

function reading(id: string, day: number, pulse: number | null): Reading {
  return { id, createdAt: new Date(Date.UTC(2026, 0, day)), pulse, systolic: null, diastolic: null, temperature: null, oxygen: null };
}
test("requires three readings", () => {
  assert.deepEqual(detectTrends([reading("a", 1, 70), reading("b", 2, 72)]), []);
});
test("flags strictly rising and falling values in time order", () => {
  const flags = detectTrends([reading("c", 3, 74), reading("a", 1, 70), reading("b", 2, 72)]);
  assert.deepEqual(flags[0], { metric: "pulse", latestObservationId: "c", direction: "rising", values: [70, 72, 74] });
  assert.equal(detectTrends([reading("a", 1, 74), reading("b", 2, 72), reading("c", 3, 70)])[0].direction, "falling");
});
test("ignores equal, mixed and missing readings", () => {
  assert.deepEqual(detectTrends([reading("a", 1, 70), reading("b", 2, 72), reading("c", 3, 72)]), []);
  assert.deepEqual(detectTrends([reading("a", 1, 70), reading("b", 2, null), reading("c", 3, 68)]), []);
  assert.deepEqual(detectTrends([reading("a", 1, 70), reading("b", 2, 74), reading("c", 3, 72)]), []);
});
test("uses latest three non-null readings for each metric", () => {
  const flags = detectTrends([reading("a", 1, 70), reading("b", 2, 72), reading("c", 3, null), reading("d", 4, 74)]);
  assert.equal(flags[0].latestObservationId, "d");
  assert.deepEqual(flags[0].values, [70, 72, 74]);
});
