import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSmartInsights } from "../js/insights.js";

const today = new Date(2026, 11, 18);

test("income-only history does not generate a weekday/weekend expense comparison", () => {
  const result = analyzeSmartInsights([
    { type: "income", amount: 1000, category: "salary", date: "2026-12-01" },
  ], "2026-12", today);
  assert.equal(result.weekendVsWeekday, null);
});

test("one-sided spending comparison reports the zero-spend side", () => {
  const result = analyzeSmartInsights([
    { type: "expense", amount: 100, category: "food", date: "2026-12-07" },
  ], "2026-12", today);
  assert.notEqual(result.weekendVsWeekday, null);
  assert.equal(result.weekendVsWeekday.weekendSpend, 0);
  assert.equal(result.weekendVsWeekday.weekdaySpend, 100);
});
