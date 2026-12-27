import test from "node:test";
import assert from "node:assert/strict";
import { vitalEntry } from "../services/vital-entry";

test("accepts a complete set of observations", () => {
  assert.equal(vitalEntry.safeParse({ residentId: "r1", systolic: 120, diastolic: 80, pulse: 72, temperature: 36.5, oxygen: 98 }).success, true);
});
test("requires a resident, a reading and paired blood pressure", () => {
  for (const input of [{ pulse: 70 }, { residentId: "r1" }, { residentId: "r1", systolic: 120 }, { residentId: "r1", diastolic: 80, pulse: 70 }]) {
    assert.equal(vitalEntry.safeParse(input).success, false);
  }
});
test("rejects out-of-bound and non-integer values", () => {
  for (const input of [{ temperature: 100 }, { oxygen: 101 }, { pulse: 0 }, { pulse: 72.5 }, { systolic: 351, diastolic: 80 }]) {
    assert.equal(vitalEntry.safeParse({ residentId: "r1", ...input }).success, false);
  }
});
test("accepts entry boundaries", () => {
  for (const input of [{ temperature: 20 }, { temperature: 50 }, { oxygen: 1 }, { oxygen: 100 }, { pulse: 350 }]) {
    assert.equal(vitalEntry.safeParse({ residentId: "r1", ...input }).success, true);
  }
});
