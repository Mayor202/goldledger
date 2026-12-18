// The store is the single place where app data is read, changed, and saved.
import {
  DEFAULT_SETTINGS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  MAX_AMOUNT,
  MAX_TRANSACTIONS,
  SUPPORTED_CURRENCIES,
  STORAGE_KEYS,
} from "./constants.js";
import { generateId, isValidDate, roundMoney } from "./utils.js";
import { readRawData, removeData, saveData, saveRawData } from "./storage.js";

const supportedCurrencySet = new Set(SUPPORTED_CURRENCIES);

// Normalize preferences at every storage boundary so malformed values stay harmless.
function normalizeSettings(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ...DEFAULT_SETTINGS };
  }

  const currency = typeof value.currency === "string" && supportedCurrencySet.has(value.currency)
    ? value.currency
    : DEFAULT_SETTINGS.currency;
  const rawBudget = value.monthlyBudget;
  const monthlyBudget = typeof rawBudget === "number"
    && Number.isFinite(rawBudget)
    && rawBudget >= 0
    && rawBudget <= MAX_AMOUNT
    ? roundMoney(rawBudget)
    : null;

  return {
    userName: typeof value.userName === "string" ? value.userName.trim().slice(0, 40) : DEFAULT_SETTINGS.userName,
    currency,
    monthlyBudget,
  };
}

// Keep only well-formed transaction records and repair missing creation timestamps.
function normalizeTransaction(record, usedIds, now) {
  if (!record || typeof record !== "object" || Array.isArray(record)
    || typeof record.id !== "string" || !record.id.trim() || usedIds.has(record.id)
    || (record.type !== "income" && record.type !== "expense")
    || typeof record.amount !== "number" || !Number.isFinite(record.amount)
    || record.amount <= 0 || record.amount > MAX_AMOUNT
    || typeof record.category !== "string"
    || typeof record.date !== "string" || !isValidDate(record.date)
    || typeof record.note !== "string") {
    return null;
  }

  const categories = record.type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  if (!categories.some((category) => category.id === record.category)) {
    return null;
  }

  const amount = roundMoney(record.amount);
  if (amount <= 0 || amount > MAX_AMOUNT) {
    return null;
  }

  usedIds.add(record.id);
  const createdAt = typeof record.createdAt === "string" && !Number.isNaN(Date.parse(record.createdAt))
    ? record.createdAt
    : now;
  return {
    id: record.id,
    type: record.type,
    amount,
    category: record.category,
    date: record.date,
    note: record.note.trim().slice(0, 120),
    createdAt,
  };
}

// This same sanitizer is used for saved data and imported transaction lists.
export function sanitizeTransactionRecords(records) {
  if (!Array.isArray(records)) {
    return { transactions: [], skipped: 1 };
  }

  const cleaned = [];
  const usedIds = new Set();
  const now = new Date().toISOString();
  let skipped = 0;
  records.forEach((record, index) => {
    if (index >= MAX_TRANSACTIONS) {
      skipped += 1;
      return;
    }
    const normalized = normalizeTransaction(record, usedIds, now);
    if (!normalized) {
      skipped += 1;
      return;
    }
    cleaned.push(normalized);
  });
  return { transactions: cleaned, skipped };
}

function preserveOriginalTransactions(rawText) {
  const backup = readRawData(STORAGE_KEYS.transactionsBackup);
  if (backup.ok && backup.value === null) {
    saveRawData(STORAGE_KEYS.transactionsBackup, rawText);
  }
}

// Read raw transaction JSON, sanitize it, and preserve the original before any cleanup.
function loadTransactionsFromStorage() {
  const stored = readRawData(STORAGE_KEYS.transactions);
  if (!stored.ok || stored.value === null) {
    return [];
  }

  let parsed;
  try {
    parsed = JSON.parse(stored.value);
  } catch {
    parsed = null;
  }
  const result = sanitizeTransactionRecords(parsed);
  if (result.skipped > 0) {
    preserveOriginalTransactions(stored.value);
    console.warn(`GoldLedger: skipped ${result.skipped} invalid saved transaction record(s).`);
  }
  return result.transactions;
}

function loadSettingsFromStorage() {
  const stored = readRawData(STORAGE_KEYS.settings);
  if (!stored.ok || stored.value === null) {
    return { ...DEFAULT_SETTINGS };
  }

  try {
    return normalizeSettings(JSON.parse(stored.value));
  } catch (error) {
    console.warn("GoldLedger: saved settings were damaged; using default settings.", error);
    return { ...DEFAULT_SETTINGS };
  }
}

// Start with validated copies. If storage is blocked, the rest of the app uses defaults.
let transactions = loadTransactionsFromStorage();
let settings = loadSettingsFromStorage();

const changeListeners = new Set();

// Tell each listener that saved data changed; one broken listener won't affect the others.
function notifyChange() {
  changeListeners.forEach((callback) => {
    try {
      callback();
    } catch (error) {
      console.warn("GoldLedger: a data-change listener reported an error.", error);
    }
  });
}

// Check the fields that must be correct before a transaction is stored.
function validateTransaction(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "Enter transaction details." };
  }

  if (data.type !== "income" && data.type !== "expense") {
    return { ok: false, error: "Choose income or expense as the transaction type." };
  }

  if (typeof data.amount !== "number" || !Number.isFinite(data.amount) || data.amount <= 0) {
    return { ok: false, error: "Amount must be a number greater than zero." };
  }
  if (data.amount > MAX_AMOUNT) {
    return { ok: false, error: "Amount must be 1,000,000,000 or less." };
  }

  const categories = data.type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  if (typeof data.category !== "string" || !categories.some((category) => category.id === data.category)) {
    return { ok: false, error: "Choose a valid category for this transaction type." };
  }

  if (!isValidDate(data.date)) {
    return { ok: false, error: "Enter a valid date in YYYY-MM-DD format." };
  }

  if (data.note !== undefined && data.note !== null && typeof data.note !== "string") {
    return { ok: false, error: "The note must be text." };
  }

  const note = typeof data.note === "string" ? data.note.trim() : "";
  if (note.length > 120) {
    return { ok: false, error: "The note must be 120 characters or fewer." };
  }

  const amount = roundMoney(data.amount);
  if (amount <= 0) {
    return { ok: false, error: "Amount must be at least one cent." };
  }

  return {
    ok: true,
    value: {
      type: data.type,
      amount,
      category: data.category,
      date: data.date,
      note,
    },
  };
}

// Return a copy so callers cannot accidentally change the store's internal list.
export function getTransactions() {
  return transactions
    .map((transaction) => ({ ...transaction }))
    .sort((first, second) => {
      const dateOrder = second.date.localeCompare(first.date);
      return dateOrder || String(second.createdAt).localeCompare(String(first.createdAt));
    });
}

// Return a copy of the matching transaction, or undefined when it does not exist.
export function getTransactionById(id) {
  const transaction = transactions.find((item) => item.id === id);
  return transaction ? { ...transaction } : undefined;
}

// Add a validated transaction and save the new list before updating memory.
export function addTransaction(data) {
  if (transactions.length >= MAX_TRANSACTIONS) {
    return { ok: false, error: `You can save up to ${MAX_TRANSACTIONS.toLocaleString()} transactions.` };
  }

  const validation = validateTransaction(data);
  if (!validation.ok) {
    return validation;
  }

  const transaction = {
    id: generateId(),
    ...validation.value,
    createdAt: new Date().toISOString(),
  };
  const nextTransactions = [...transactions, transaction];
  const saved = saveData(STORAGE_KEYS.transactions, nextTransactions);
  transactions = nextTransactions;
  notifyChange();
  return { ok: true, transaction: { ...transaction }, saved };
}

// Update a transaction only after validating its complete new set of details.
export function updateTransaction(id, changes) {
  const existing = transactions.find((item) => item.id === id);
  if (!existing) {
    return { ok: false, error: "Transaction not found." };
  }
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
    return { ok: false, error: "Enter the transaction changes." };
  }

  const validation = validateTransaction({ ...existing, ...changes });
  if (!validation.ok) {
    return validation;
  }

  const updatedTransaction = {
    id: existing.id,
    ...validation.value,
    createdAt: existing.createdAt,
  };
  const nextTransactions = transactions.map((item) => item.id === id ? updatedTransaction : item);
  const saved = saveData(STORAGE_KEYS.transactions, nextTransactions);
  transactions = nextTransactions;
  notifyChange();
  return { ok: true, transaction: { ...updatedTransaction }, saved };
}

// Remove a transaction by ID and save the remaining list.
export function deleteTransaction(id) {
  if (!transactions.some((item) => item.id === id)) {
    return { ok: false, error: "Transaction not found." };
  }

  const nextTransactions = transactions.filter((item) => item.id !== id);
  const saved = saveData(STORAGE_KEYS.transactions, nextTransactions);
  transactions = nextTransactions;
  notifyChange();
  return { ok: true, saved };
}

// Add income and expenses separately, then calculate the remaining balance.
export function getTotals() {
  const income = transactions
    .filter((transaction) => transaction.type === "income")
    .reduce((total, transaction) => total + transaction.amount, 0);
  const expenses = transactions
    .filter((transaction) => transaction.type === "expense")
    .reduce((total, transaction) => total + transaction.amount, 0);

  return {
    income: roundMoney(income),
    expenses: roundMoney(expenses),
    balance: roundMoney(income - expenses),
  };
}

// Build the month key from local calendar values so the user's timezone is respected.
export function getCurrentMonthKey() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

// Match the YYYY-MM text prefix directly so timezone conversion cannot shift a date.
export function getTotalsForMonth(monthKey) {
  const monthTransactions = transactions.filter((transaction) =>
    typeof transaction.date === "string" && transaction.date.startsWith(monthKey),
  );
  const income = monthTransactions
    .filter((transaction) => transaction.type === "income")
    .reduce((total, transaction) => total + transaction.amount, 0);
  const expenses = monthTransactions
    .filter((transaction) => transaction.type === "expense")
    .reduce((total, transaction) => total + transaction.amount, 0);

  return {
    income: roundMoney(income),
    expenses: roundMoney(expenses),
    balance: roundMoney(income - expenses),
  };
}

// Return the newest saved transactions, using the same date ordering as the history list.
export function getRecentTransactions(count) {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  return getTransactions().slice(0, safeCount);
}

// Return a copy so a caller cannot change saved preferences without using this store.
export function getSettings() {
  return { ...settings };
}

// Refresh both data collections after another browser tab changes GoldLedger storage.
export function reloadData() {
  transactions = loadTransactionsFromStorage();
  settings = loadSettingsFromStorage();
  notifyChange();
  return true;
}

// Update supported preferences, save them, and notify listeners on success.
export function updateSettings(changes) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
    return { ok: false, error: "Enter settings to update." };
  }

  const nextSettings = { ...settings };
  if (Object.hasOwn(changes, "userName")) {
    if (typeof changes.userName !== "string") {
      return { ok: false, error: "Name must be text." };
    }
    nextSettings.userName = changes.userName.trim().slice(0, 40);
  }

  if (Object.hasOwn(changes, "currency")) {
    if (typeof changes.currency !== "string") {
      return { ok: false, error: "Currency must be a three-letter currency code." };
    }
    const currency = changes.currency.trim().toUpperCase();
    if (!supportedCurrencySet.has(currency)) {
      return { ok: false, error: "Choose a valid three-letter currency code." };
    }
    nextSettings.currency = currency;
  }

  if (Object.hasOwn(changes, "monthlyBudget")) {
    if (changes.monthlyBudget !== null
      && (typeof changes.monthlyBudget !== "number" || !Number.isFinite(changes.monthlyBudget)
        || changes.monthlyBudget < 0 || changes.monthlyBudget > MAX_AMOUNT)) {
      return { ok: false, error: "Monthly target must be between 0 and 1,000,000,000." };
    }
    nextSettings.monthlyBudget = changes.monthlyBudget === null ? null : roundMoney(changes.monthlyBudget);
  }

  const saved = saveData(STORAGE_KEYS.settings, nextSettings);
  settings = nextSettings;
  notifyChange();
  return { ok: true, settings: { ...settings }, saved };
}

// Replace saved data only after every transaction and preference has passed validation.
export function replaceAllData(data) {
  if (!data || typeof data !== "object" || !Array.isArray(data.transactions)
    || !data.settings || typeof data.settings !== "object" || Array.isArray(data.settings)) {
    return { ok: false, error: "The backup data is incomplete or has an invalid shape." };
  }
  if (data.transactions.length > MAX_TRANSACTIONS) {
    return { ok: false, error: `A backup can contain at most ${MAX_TRANSACTIONS.toLocaleString()} transactions.` };
  }

  const sanitized = sanitizeTransactionRecords(data.transactions);
  if (sanitized.skipped > 0) {
    return { ok: false, error: "The backup still contains invalid records. Existing data was not changed." };
  }
  const nextTransactions = sanitized.transactions;

  if (typeof data.settings.userName !== "string" || typeof data.settings.currency !== "string"
    || !supportedCurrencySet.has(data.settings.currency.toUpperCase())) {
    return { ok: false, error: "The backup contains invalid profile or currency settings." };
  }
  if (data.settings.monthlyBudget !== undefined && data.settings.monthlyBudget !== null
    && (typeof data.settings.monthlyBudget !== "number" || !Number.isFinite(data.settings.monthlyBudget)
      || data.settings.monthlyBudget < 0 || data.settings.monthlyBudget > MAX_AMOUNT)) {
    return { ok: false, error: "The backup contains an invalid monthly spending target." };
  }
  const nextSettings = normalizeSettings(data.settings);

  const previousSettings = { ...settings };
  if (!saveData(STORAGE_KEYS.settings, nextSettings)) {
    settings = nextSettings;
    transactions = nextTransactions;
    notifyChange();
    return { ok: true, saved: false };
  }
  if (!saveData(STORAGE_KEYS.transactions, nextTransactions)) {
    const settingsRolledBack = saveData(STORAGE_KEYS.settings, previousSettings);
    if (!settingsRolledBack) {
      console.warn("GoldLedger: failed to roll back settings after an incomplete restore.");
    }
    settings = nextSettings;
    transactions = nextTransactions;
    notifyChange();
    return { ok: true, saved: false };
  }

  settings = nextSettings;
  transactions = nextTransactions;
  notifyChange();
  return { ok: true, saved: true };
}

// Remove all GoldLedger data and restore the in-memory defaults.
export function clearAllData() {
  const ownedKeys = [STORAGE_KEYS.transactions, STORAGE_KEYS.settings, STORAGE_KEYS.transactionsBackup];
  const savedValues = new Map();
  for (const key of ownedKeys) {
    const saved = readRawData(key);
    if (!saved.ok) {
      transactions = [];
      settings = { ...DEFAULT_SETTINGS };
      notifyChange();
      return { ok: true, saved: false };
    }
    savedValues.set(key, saved.value);
  }

  for (const key of ownedKeys) {
    if (!removeData(key)) {
      // Restore any values already removed so a partial clear does not silently lose data.
      for (const [restoreKey, value] of savedValues) {
        if (value !== null && !saveRawData(restoreKey, value)) {
          console.warn(`GoldLedger: could not restore "${restoreKey}" after an incomplete clear.`);
        }
      }
      transactions = [];
      settings = { ...DEFAULT_SETTINGS };
      notifyChange();
      return { ok: true, saved: false };
    }
  }

  transactions = [];
  settings = { ...DEFAULT_SETTINGS };
  notifyChange();
  return { ok: true, saved: true };
}

// Let another part of the app run a function whenever data is successfully changed.
export function onChange(callback) {
  if (typeof callback !== "function") {
    throw new TypeError("onChange expects a function.");
  }

  changeListeners.add(callback);
  return () => changeListeners.delete(callback);
}
