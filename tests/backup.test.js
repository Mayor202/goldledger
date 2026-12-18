import test from "node:test";
import assert from "node:assert/strict";
import { MAX_AMOUNT, MAX_IMPORT_BYTES, MAX_TRANSACTIONS } from "../js/constants.js";
import { prepareBackupImport, validateImportFileSize } from "../js/validation.js";
import { sampleTransactions } from "./sample-data.js";

function makeBackup(transactions = sampleTransactions, settings = { userName: "Sam", currency: "USD", monthlyBudget: null }) {
  return {
    application: "GoldLedger",
    backupVersion: 1,
    exportedAt: "2026-12-18T12:00:00.000Z",
    transactions,
    settings,
  };
}

test("a valid backup is prepared with all records and normalized settings", () => {
  const result = prepareBackupImport(makeBackup());
  assert.equal(result.ok, true);
  assert.equal(result.imported, sampleTransactions.length);
  assert.equal(result.skipped, 0);
  assert.equal(result.settings.userName, "Sam");
});

test("import file size accepts exactly 5 MB and rejects larger files before reading", () => {
  assert.equal(validateImportFileSize(MAX_IMPORT_BYTES).ok, true);
  assert.deepEqual(validateImportFileSize(MAX_IMPORT_BYTES + 1), {
    ok: false,
    error: "This file is too large to import (maximum 5 MB)",
  });
});

test("invalid transaction rows are skipped while valid backup rows are retained", () => {
  const result = prepareBackupImport(makeBackup([
    ...sampleTransactions,
    { id: "bad-date", type: "expense", amount: 3, category: "food", date: "2026-02-31", note: "bad" },
    { id: "bad-amount", type: "income", amount: MAX_AMOUNT + 1, category: "salary", date: "2026-12-18", note: "bad" },
  ]));
  assert.equal(result.ok, true);
  assert.equal(result.imported, sampleTransactions.length);
  assert.equal(result.skipped, 2);
});

test("all-invalid, unsupported, corrupt, and over-limit backups are rejected", () => {
  const allInvalid = prepareBackupImport(makeBackup([
    { id: "bad", type: "expense", amount: 1, category: "food", date: "2026-02-30", note: "bad" },
  ]));
  assert.equal(allInvalid.ok, false);
  assert.equal(allInvalid.imported, 0);
  assert.equal(allInvalid.skipped, 1);

  assert.equal(prepareBackupImport({ ...makeBackup(), backupVersion: 99 }).ok, false);
  assert.equal(prepareBackupImport(makeBackup(sampleTransactions, { userName: "Sam", currency: "CAD" })).ok, false);
  assert.equal(prepareBackupImport(makeBackup(Array.from({ length: MAX_TRANSACTIONS + 1 }, (_, index) => ({ id: String(index) })))).ok, false);
});
