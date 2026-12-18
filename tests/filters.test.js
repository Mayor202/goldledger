import test from "node:test";
import assert from "node:assert/strict";
import { filterTransactions } from "../js/filters.js";
import { sampleTransactions } from "./sample-data.js";

test("search matches trimmed note text and category labels without case sensitivity", () => {
  assert.deepEqual(filterTransactions(sampleTransactions, { search: "  LUNCH  " }).map((item) => item.id), ["dec-expense-food"]);
  assert.deepEqual(filterTransactions(sampleTransactions, { search: "TRANSPORT" }).map((item) => item.id), ["dec-expense-transport"]);
});

test("type, category, and month filters can be applied independently and together", () => {
  assert.equal(filterTransactions(sampleTransactions, { type: "income" }).length, 3);
  assert.deepEqual(filterTransactions(sampleTransactions, { category: "food" }).map((item) => item.id), ["dec-expense-food"]);
  assert.equal(filterTransactions(sampleTransactions, { month: "2026-11" }).length, 2);
  assert.equal(filterTransactions(sampleTransactions, { type: "expense", category: "bills", month: "2026-12" }).length, 1);
});

test("all sort modes return the expected order and do not mutate the input", () => {
  const source = [...sampleTransactions];
  const originalIds = source.map((item) => item.id);
  assert.equal(filterTransactions(source, { sort: "newest" })[0].date, "2026-12-10");
  assert.equal(filterTransactions(source, { sort: "oldest" })[0].date, "2026-11-15");
  assert.equal(filterTransactions(source, { sort: "highest" })[0].amount, 50000);
  assert.equal(filterTransactions(source, { sort: "lowest" })[0].amount, 2500);
  assert.deepEqual(source.map((item) => item.id), originalIds);
});

test("date sorts break equal-date ties by createdAt", () => {
  const tied = [
    { id: "later", type: "expense", amount: 2, category: "food", date: "2026-12-01", note: "", createdAt: "2026-12-01T10:00:00Z" },
    { id: "earlier", type: "expense", amount: 1, category: "food", date: "2026-12-01", note: "", createdAt: "2026-12-01T08:00:00Z" },
  ];
  assert.deepEqual(filterTransactions(tied, { sort: "newest" }).map((item) => item.id), ["later", "earlier"]);
  assert.deepEqual(filterTransactions(tied, { sort: "oldest" }).map((item) => item.id), ["earlier", "later"]);
});
