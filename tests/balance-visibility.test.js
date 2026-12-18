import test from "node:test";
import assert from "node:assert/strict";

const saved = new Map();
globalThis.localStorage = {
  getItem(key) {
    return saved.has(key) ? saved.get(key) : null;
  },
  setItem(key, value) {
    saved.set(key, String(value));
  },
  removeItem(key) {
    saved.delete(key);
  },
};

const privacyPromise = import("../js/balance-visibility.js");
const { formatMoney } = await import("../js/utils.js");

test("balance visibility defaults to visible and persists hidden preference", async () => {
  const privacy = await privacyPromise;
  assert.equal(privacy.areBalancesVisible(), true);

  const result = privacy.setBalancesVisible(false);
  assert.equal(result.saved, true);
  assert.equal(privacy.areBalancesVisible(), false);
  assert.equal(privacy.formatBalance(1234.56, "USD"), privacy.HIDDEN_BALANCE_TEXT);
  assert.equal(
    privacy.protectFinancialText(`Spent ${formatMoney(1234.56, "USD")} this month (20.0% higher)`),
    `Spent ${privacy.HIDDEN_BALANCE_TEXT} this month (${privacy.HIDDEN_BALANCE_TEXT} higher)`,
  );

  privacy.setBalancesVisible(true);
  assert.equal(privacy.areBalancesVisible(), true);
  assert.match(privacy.formatBalance(1234.56, "USD"), /1,234\.56/);
});
