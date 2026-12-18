import test from "node:test";
import assert from "node:assert/strict";
import { MAX_AMOUNT, MAX_TRANSACTIONS } from "../js/constants.js";

const data = new Map();
let storageBlocked = false;
globalThis.localStorage = {
  getItem(key) {
    return data.has(key) ? data.get(key) : null;
  },
  setItem(key, value) {
    if (storageBlocked) throw new Error("simulated full storage");
    data.set(key, String(value));
  },
  removeItem(key) {
    data.delete(key);
  },
};

const validTransaction = {
  id: "existing-1",
  type: "expense",
  amount: 25,
  category: "food",
  date: "2026-12-18",
  note: "sample",
  createdAt: "2026-12-18T12:00:00.000Z",
};
data.set("goldledger:transactions", JSON.stringify([validTransaction]));
const storePromise = import("../js/store.js");

test("store add and update reject amounts over the shared limit", async () => {
  const store = await storePromise;
  const tooLarge = { type: "income", amount: MAX_AMOUNT + 1, category: "salary", date: "2026-12-18", note: "" };
  assert.equal(store.addTransaction(tooLarge).ok, false);
  assert.equal(store.updateTransaction("existing-1", { amount: MAX_AMOUNT + 1 }).ok, false);
  assert.equal(store.getTransactions().length, 1);
});

test("store blocks adds at the maximum count without changing existing records", async () => {
  const store = await storePromise;
  const rows = Array.from({ length: MAX_TRANSACTIONS }, (_, index) => ({
    ...validTransaction,
    id: `row-${index}`,
  }));
  data.set("goldledger:transactions", JSON.stringify(rows));
  store.reloadData();
  const result = store.addTransaction({
    type: "income",
    amount: 10,
    category: "salary",
    date: "2026-12-18",
    note: "",
  });
  assert.equal(result.ok, false);
  assert.equal(store.getTransactions().length, MAX_TRANSACTIONS);
});

test("an invalid restore is rejected without replacing the current transactions", async () => {
  const store = await storePromise;
  const before = store.getTransactions();
  const result = store.replaceAllData({
    transactions: [{ ...validTransaction, date: "2026-02-31" }],
    settings: { userName: "Sam", currency: "USD" },
  });
  assert.equal(result.ok, false);
  assert.equal(store.getTransactions().length, before.length);
  assert.equal(store.getTransactions()[0].id, before[0].id);
});

test("failed persistence keeps a successful change available during this session", async () => {
  const store = await storePromise;
  data.set("goldledger:transactions", JSON.stringify([validTransaction]));
  store.reloadData();
  storageBlocked = true;
  const result = store.addTransaction({
    type: "income",
    amount: 10,
    category: "salary",
    date: "2026-12-18",
    note: "session only",
  });
  storageBlocked = false;
  assert.equal(result.ok, true);
  assert.equal(result.saved, false);
  assert.equal(store.getTransactions().length, 2);
});
