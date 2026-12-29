import test from "node:test";
import assert from "node:assert/strict";
import { groupDuties, type Duty } from "../../mobile/nurse-duty-utils";

const now = new Date(2026, 5, 12, 10, 0);
const duty = (id: string, dueAt?: Date, status = "UPCOMING"): Duty => ({
  id, title: id, type: "CARE_TASK", status, dueAt: dueAt?.toISOString(),
});
test("groups assigned duties by local due date and excludes completed duties", () => {
  const groups = groupDuties([
    duty("late", new Date(2026, 5, 12, 9)),
    duty("today", new Date(2026, 5, 12, 11)),
    duty("tomorrow", new Date(2026, 5, 13, 8)),
    duty("unscheduled"),
    duty("done", new Date(2026, 5, 12, 9), "COMPLETED"),
  ], now);
  assert.deepEqual(Object.values(groups).map(items => items.map(item => item.id)), [["late"], ["today"], ["tomorrow"], ["unscheduled"]]);
});
test("orders duties by due time and handles invalid dates", () => {
  const groups = groupDuties([
    duty("later", new Date(2026, 5, 12, 15)),
    { ...duty("invalid"), dueAt: "invalid" },
    duty("earlier", new Date(2026, 5, 12, 11)),
  ], now);
  assert.deepEqual(groups.Today.map(item => item.id), ["earlier", "later"]);
  assert.equal(groups["No due time"][0].id, "invalid");
});
