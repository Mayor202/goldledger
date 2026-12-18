// Keep the balance privacy preference separate from financial calculations.
import { STORAGE_KEYS } from "./constants.js";
import { formatMoney } from "./utils.js";
import { loadData, saveData } from "./storage.js";

export const HIDDEN_BALANCE_TEXT = "••••••••";
let balancesVisible = loadData(STORAGE_KEYS.balanceVisibility, true) !== false;

export function areBalancesVisible() {
  return balancesVisible;
}

// Change only how financial values are presented; the numeric amount stays untouched.
export function setBalancesVisible(visible, persist = true) {
  balancesVisible = Boolean(visible);
  const saved = persist ? saveData(STORAGE_KEYS.balanceVisibility, balancesVisible) : true;
  return { visible: balancesVisible, saved };
}

export function formatBalance(amount, currency) {
  return balancesVisible ? formatMoney(amount, currency) : HIDDEN_BALANCE_TEXT;
}

// Hide currency amounts and financial percentages inside explanatory insight text.
export function protectFinancialText(text) {
  if (balancesVisible) {
    return text;
  }

  return String(text)
    .replace(/[+-]?[₦$£€]\s*-?[\d,]+(?:\.\d+)?/g, HIDDEN_BALANCE_TEXT)
    .replace(/[+-]?[\d,]+(?:\.\d+)?\s*(?:NGN|USD|GBP|EUR)\b/g, HIDDEN_BALANCE_TEXT)
    .replace(/-?\d+(?:\.\d+)?%/g, HIDDEN_BALANCE_TEXT);
}
