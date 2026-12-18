import test from "node:test";
import assert from "node:assert/strict";
import { MAX_AMOUNT, MAX_TRANSACTIONS } from "../js/constants.js";
import { normalizeSettings, sanitizeTransactionRecords, validateTransaction } from "../js/validation.js";

const validTransaction = {
  id: "transaction-1",
  type: "expense",
  amount: 25.5,
  category: "food",
  date: "2026-12-18",
  note: "  lunch  ",
};

test("transaction validation accepts valid data and trims optional notes", () => {
  const result = validateTransaction(validTransaction);
  assert.equal(result.ok, true);
  assert.equal(result.value.note, "lunch");
  assert.equal(validateTransaction({ ...validTransaction, note: undefined }).ok, true);
  assert.equal(validateTransaction({ ...validTransaction, amount: MAX_AMOUNT }).ok, true);
  assert.equal(validateTransaction({}).ok, false);
});

test("transaction validation rejects missing fields, bad dates, categories, and amounts", () => {
  assert.equal(validateTransaction(null).ok, false);
  assert.equal(validateTransaction({ ...validTransaction, type: "transfer" }).ok, false);
  assert.equal(validateTransaction({ ...validTransaction, category: "unknown" }).ok, false);
  assert.equal(validateTransaction({ ...validTransaction, date: "2026-02-30" }).ok, false);
  assert.equal(validateTransaction({ ...validTransaction, amount: 0 }).ok, false);
  assert.equal(validateTransaction({ ...validTransaction, amount: Infinity }).ok, false);
  assert.equal(validateTransaction({ ...validTransaction, amount: MAX_AMOUNT + 1 }).ok, false);
  assert.equal(validateTransaction({ ...validTransaction, note: "x".repeat(121) }).ok, false);
});

test("stored-data normalization skips malformed records and repairs safe fields", () => {
  const longNote = "n".repeat(125);
  const result = sanitizeTransactionRecords([
    { ...validTransaction, createdAt: undefined },
    { ...validTransaction, id: "long-note", note: longNote },
    { ...validTransaction, id: "bad-created-at", createdAt: "not a date" },
    { id: "missing-note", type: "expense", amount: 5, category: "food", date: "2026-12-18" },
    { id: "huge", type: "income", amount: MAX_AMOUNT + 1, category: "salary", date: "2026-12-18", note: "x" },
    { id: "bad-date", type: "expense", amount: 5, category: "food", date: "2026-04-31", note: "x" },
    null,
  ]);

  assert.equal(result.transactions.length, 3);
  assert.equal(result.skipped, 4);
  assert.equal(result.transactions[0].note, "lunch");
  assert.equal(result.transactions[0].createdAt, result.transactions[1].createdAt);
  assert.equal(result.transactions[1].note.length, 120);
  assert.equal(result.transactions[2].createdAt, result.transactions[0].createdAt);
});

test("stored-data normalization enforces the transaction-count limit", () => {
  const rows = Array.from({ length: MAX_TRANSACTIONS + 1 }, (_, index) => ({
    ...validTransaction,
    id: `row-${index}`,
  }));
  const result = sanitizeTransactionRecords(rows);
  assert.equal(result.transactions.length, MAX_TRANSACTIONS);
  assert.equal(result.skipped, 1);
});

test("settings normalization trims the name and defaults invalid currency or budget", () => {
  const normalized = normalizeSettings({
    userName: `  ${"A".repeat(50)}  `,
    currency: "CAD",
    monthlyBudget: -10,
  });
  assert.equal(normalized.userName.length, 40);
  assert.equal(normalized.currency, "USD");
  assert.equal(normalized.monthlyBudget, null);
  assert.equal(normalizeSettings({ userName: "Sam", currency: "NGN", monthlyBudget: 0 }).monthlyBudget, 0);
  assert.equal(normalizeSettings({ userName: 7, currency: "EUR", monthlyBudget: MAX_AMOUNT + 1 }).userName, "");
});
