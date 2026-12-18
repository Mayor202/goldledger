// Pure input and saved-data validation shared by the store, importer, and tests.
import {
  DEFAULT_SETTINGS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  MAX_AMOUNT,
  MAX_IMPORT_BYTES,
  MAX_TRANSACTIONS,
  SUPPORTED_CURRENCIES,
} from "./constants.js";
import { isValidDate, roundMoney } from "./utils.js";

const supportedCurrencies = new Set(SUPPORTED_CURRENCIES);

// Check the selected file's byte count before the UI reads its contents.
export function validateImportFileSize(size) {
  if (typeof size !== "number" || !Number.isFinite(size) || size < 0) {
    return { ok: false, error: "The backup file size could not be checked." };
  }
  if (size > MAX_IMPORT_BYTES) {
    return { ok: false, error: "This file is too large to import (maximum 5 MB)" };
  }
  return { ok: true };
}

// Validate a new or edited transaction before it enters the store.
export function validateTransaction(data) {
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

// Normalize supported preferences; unsafe or out-of-range values fall back safely.
export function normalizeSettings(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ...DEFAULT_SETTINGS };
  }

  const currency = typeof value.currency === "string" && supportedCurrencies.has(value.currency)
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

function normalizeSavedTransaction(record, usedIds, now) {
  if (!record || typeof record !== "object" || Array.isArray(record)
    || typeof record.id !== "string" || !record.id.trim() || usedIds.has(record.id)
    || (record.type !== "income" && record.type !== "expense")
    || typeof record.amount !== "number" || !Number.isFinite(record.amount)
    || record.amount <= 0 || record.amount > MAX_AMOUNT
    || typeof record.category !== "string"
    || !isValidDate(record.date)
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

  return {
    id: record.id,
    type: record.type,
    amount,
    category: record.category,
    date: record.date,
    note: record.note.trim().slice(0, 120),
    createdAt: typeof record.createdAt === "string" && !Number.isNaN(Date.parse(record.createdAt))
      ? record.createdAt
      : now,
  };
}

// Keep valid records, repair creation timestamps, and count skipped or over-limit rows.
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
    const normalized = normalizeSavedTransaction(record, usedIds, now);
    if (!normalized) {
      skipped += 1;
      return;
    }
    cleaned.push(normalized);
  });
  return { transactions: cleaned, skipped };
}

// Validate a backup envelope and prepare only records safe enough to restore.
export function prepareBackupImport(backup) {
  if (!backup || typeof backup !== "object" || Array.isArray(backup)
    || backup.application !== "GoldLedger" || backup.backupVersion !== 1
    || typeof backup.exportedAt !== "string" || Number.isNaN(Date.parse(backup.exportedAt))
    || !Array.isArray(backup.transactions)
    || !backup.settings || typeof backup.settings !== "object" || Array.isArray(backup.settings)) {
    return { ok: false, error: "This file is not a supported GoldLedger backup." };
  }
  if (backup.transactions.length > MAX_TRANSACTIONS) {
    return { ok: false, error: `This backup contains more than the ${MAX_TRANSACTIONS.toLocaleString()} transaction limit.` };
  }
  if (typeof backup.settings.userName !== "string"
    || typeof backup.settings.currency !== "string"
    || !supportedCurrencies.has(backup.settings.currency)
    || (backup.settings.monthlyBudget !== undefined && backup.settings.monthlyBudget !== null
      && (typeof backup.settings.monthlyBudget !== "number"
        || !Number.isFinite(backup.settings.monthlyBudget)
        || backup.settings.monthlyBudget < 0
        || backup.settings.monthlyBudget > MAX_AMOUNT))) {
    return { ok: false, error: "The backup contains unsupported profile or currency settings." };
  }

  const cleaned = sanitizeTransactionRecords(backup.transactions);
  if (backup.transactions.length > 0 && cleaned.transactions.length === 0) {
    return {
      ok: false,
      imported: 0,
      skipped: cleaned.skipped,
      error: `No valid records to import (0 imported, ${cleaned.skipped} skipped); your existing data was not changed.`,
    };
  }

  return {
    ok: true,
    transactions: cleaned.transactions,
    settings: normalizeSettings(backup.settings),
    imported: cleaned.transactions.length,
    skipped: cleaned.skipped,
  };
}
