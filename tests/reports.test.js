import test from "node:test";
import assert from "node:assert/strict";
import { getCategoryBreakdown, getMonthlySummary, getMonthlyTrend, percentChange } from "../js/reports.js";
import { sampleTransactions } from "./sample-data.js";

const decemberDay18 = new Date(2026, 11, 18);

test("monthly summaries match the sample data", () => {
  const december = getMonthlySummary(sampleTransactions, "2026-12", decemberDay18);
  assert.equal(december.income, 58000);
  assert.equal(december.expenses, 44500);
  assert.equal(december.net, 13500);

  const november = getMonthlySummary(sampleTransactions, "2026-11", decemberDay18);
  assert.equal(november.income, 20000);
  assert.equal(november.expenses, 5000);
  assert.equal(november.net, 15000);
  assert.equal(november.savingsRate, 75);
  assert.equal(november.averagePerDay, 166.67);
});

test("December expense breakdown is sorted and uses the expected percentages", () => {
  const breakdown = getCategoryBreakdown(sampleTransactions, "2026-12");
  assert.deepEqual(breakdown.map((item) => item.id), ["bills", "transport", "food"]);
  assert.deepEqual(breakdown.map((item) => item.percent), [67.4, 27, 5.6]);
});

test("six-month trend is oldest first and fills months without transactions with zero", () => {
  const trend = getMonthlyTrend(sampleTransactions, "2026-12", 6);
  assert.deepEqual(trend.map((item) => item.monthKey), [
    "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12",
  ]);
  assert.equal(trend[0].income, 0);
  assert.equal(trend[0].expenses, 0);
  assert.equal(trend[4].income, 20000);
  assert.equal(trend[5].expenses, 44500);
});

test("percentage change handles zero previous values without dividing by zero", () => {
  assert.equal(percentChange(44500, 5000), 790);
  assert.equal(percentChange(100, 0), null);
});
