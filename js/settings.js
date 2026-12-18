// Settings page interactions use the existing store and localStorage keys.
import { MAX_AMOUNT, MAX_IMPORT_BYTES, MAX_TRANSACTIONS, STORAGE_KEYS, SUPPORTED_CURRENCIES } from "./constants.js";
import {
  clearAllData,
  getSettings,
  getTransactions,
  replaceAllData,
  sanitizeTransactionRecords,
  updateSettings,
} from "./store.js";
import { saveData } from "./storage.js";

const supportedCurrencies = new Set(SUPPORTED_CURRENCIES);
const profileForm = document.querySelector("#profile-settings-form");
const currencyForm = document.querySelector("#currency-settings-form");
const notice = document.querySelector("#settings-notice");
const backupFileInput = document.querySelector("#backup-file-input");
const restoreDialog = document.querySelector("#restore-dialog");
const restoreError = document.querySelector("#restore-error");
const clearDataDialog = document.querySelector("#clear-data-dialog");
const clearDataCheckbox = document.querySelector("#confirm-clear-data");
const clearDataButton = document.querySelector("#confirm-clear-data-button");
const clearDataError = document.querySelector("#clear-data-error");
let pendingBackup = null;

function showNotice(message, type = "success") {
  notice.textContent = message;
  notice.className = `settings-notice ${type}`;
}

// Fill the controls from saved preferences when this page first loads or resets.
export function refreshSettingsForm() {
  const settings = getSettings();
  document.querySelector("#settings-full-name").value = settings.userName;
  document.querySelector("#settings-currency").value = supportedCurrencies.has(settings.currency)
    ? settings.currency
    : "USD";
  document.querySelector("#settings-monthly-budget").value = settings.monthlyBudget ?? "";
}

refreshSettingsForm();

// Save a name update through the existing settings store.
profileForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const userName = profileForm.elements.userName.value.trim();
  if (userName.length > 40) {
    showNotice("Your name must be 40 characters or fewer.", "error");
    return;
  }

  const result = updateSettings({ userName });
  if (!result.ok) {
    showNotice(result.error, "error");
    return;
  }
  showNotice(result.saved === false
    ? "Profile updated for this session only; browser storage is unavailable."
    : "Your profile has been saved.", result.saved === false ? "error" : "success");
});

// Currency changes only affect formatting. Stored transaction numbers stay the same.
currencyForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const currency = currencyForm.elements.currency.value;
  const budgetText = currencyForm.elements.monthlyBudget.value.trim();
  const monthlyBudget = budgetText === "" ? null : Number(budgetText);
  if (!supportedCurrencies.has(currency)) {
    showNotice("Please choose one of the supported currencies.", "error");
    return;
  }
  if (monthlyBudget !== null && (!Number.isFinite(monthlyBudget) || monthlyBudget < 0 || monthlyBudget > MAX_AMOUNT)) {
    showNotice("Monthly target must be empty or between 0 and 1,000,000,000.", "error");
    return;
  }

  const result = updateSettings({ currency, monthlyBudget });
  if (!result.ok) {
    showNotice(result.error, "error");
    return;
  }
  showNotice(result.saved === false
    ? `Currency display is now ${currency} for this session only; amounts were not converted or saved.`
    : `Currency display is now ${currency}. Transaction amounts were not converted.`,
  result.saved === false ? "error" : "success");
});

// Download all app data as a versioned JSON file that can be imported later.
document.querySelector("#export-backup-button").addEventListener("click", () => {
  try {
    const backup = {
      application: "GoldLedger",
      backupVersion: 1,
      exportedAt: new Date().toISOString(),
      transactions: getTransactions(),
      settings: getSettings(),
    };
    const file = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const downloadUrl = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = `goldledger-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    showNotice("Your backup file has been exported.");
  } catch (error) {
    console.error("GoldLedger backup export failed.", error);
    showNotice("The backup could not be exported. Please try again.", "error");
  }
});

document.querySelector("#import-backup-button").addEventListener("click", () => backupFileInput.click());

// Reject unsupported or incomplete backups before asking to replace anything.
function validateBackup(backup) {
  if (!backup || typeof backup !== "object" || Array.isArray(backup)
    || backup.application !== "GoldLedger" || backup.backupVersion !== 1
    || typeof backup.exportedAt !== "string" || Number.isNaN(Date.parse(backup.exportedAt))
    || !Array.isArray(backup.transactions)
    || !backup.settings || typeof backup.settings !== "object" || Array.isArray(backup.settings)) {
    return "This file is not a supported GoldLedger backup.";
  }

  if (backup.transactions.length > MAX_TRANSACTIONS) {
    return `This backup contains more than the ${MAX_TRANSACTIONS.toLocaleString()} transaction limit.`;
  }

  if (typeof backup.settings.userName !== "string"
    || !supportedCurrencies.has(backup.settings.currency)
    || (backup.settings.monthlyBudget !== undefined && backup.settings.monthlyBudget !== null
      && (typeof backup.settings.monthlyBudget !== "number" || !Number.isFinite(backup.settings.monthlyBudget)
        || backup.settings.monthlyBudget < 0 || backup.settings.monthlyBudget > MAX_AMOUNT))) {
    return "The backup contains unsupported profile or currency settings.";
  }
  return "";
}

backupFileInput.addEventListener("change", async () => {
  const [file] = backupFileInput.files;
  backupFileInput.value = "";
  if (!file) {
    return;
  }
  if (file.size > MAX_IMPORT_BYTES) {
    showNotice("This file is too large to import (maximum 5 MB)", "error");
    return;
  }

  try {
    const backup = JSON.parse(await file.text());
    const validationError = validateBackup(backup);
    if (validationError) {
      showNotice(validationError, "error");
      return;
    }

    const cleaned = sanitizeTransactionRecords(backup.transactions);
    if (backup.transactions.length > 0 && cleaned.transactions.length === 0) {
      showNotice(`No valid records to import (0 imported, ${cleaned.skipped} skipped); your existing data was not changed.`, "error");
      return;
    }

    pendingBackup = {
      transactions: cleaned.transactions,
      settings: backup.settings,
      skipped: cleaned.skipped,
    };
    restoreError.textContent = "";
    document.querySelector("#restore-summary").textContent =
      `${cleaned.transactions.length} transaction(s) are ready to import; ${cleaned.skipped} invalid record(s) will be skipped.`;
    restoreDialog.showModal();
  } catch (error) {
    console.warn("GoldLedger backup import failed.", error);
    showNotice("The file could not be read as a valid JSON backup.", "error");
  }
});

document.querySelector("[data-cancel-restore]").addEventListener("click", () => restoreDialog.close());

document.querySelector("[data-confirm-restore]").addEventListener("click", () => {
  if (!pendingBackup) {
    restoreError.textContent = "Choose and validate a backup file before restoring.";
    return;
  }

  const result = replaceAllData({
    transactions: pendingBackup.transactions,
    settings: pendingBackup.settings,
  });
  if (!result.ok) {
    restoreError.textContent = result.error;
    return;
  }

  const importedCount = pendingBackup.transactions.length;
  const skippedCount = pendingBackup.skipped;
  refreshSettingsForm();
  pendingBackup = null;
  restoreDialog.close();
  showNotice(result.saved === false
    ? `Backup loaded for this session only: ${importedCount} transaction(s) imported, ${skippedCount} invalid record(s) skipped. It could not be saved.`
    : `Backup restored: ${importedCount} transaction(s) imported, ${skippedCount} invalid record(s) skipped.`,
  result.saved === false ? "error" : "success");
});

restoreDialog.addEventListener("close", () => {
  pendingBackup = null;
  restoreError.textContent = "";
  document.querySelector("#restore-summary").textContent = "";
});

// Open a separate confirmation and require the checkbox before enabling deletion.
document.querySelector("#open-clear-data-button").addEventListener("click", () => {
  clearDataCheckbox.checked = false;
  clearDataButton.disabled = true;
  clearDataError.textContent = "";
  clearDataDialog.showModal();
});

clearDataCheckbox.addEventListener("change", () => {
  clearDataButton.disabled = !clearDataCheckbox.checked;
});

document.querySelector("[data-cancel-clear]").addEventListener("click", () => clearDataDialog.close());

clearDataButton.addEventListener("click", () => {
  if (!clearDataCheckbox.checked) {
    clearDataError.textContent = "Confirm the checkbox before deleting saved data.";
    return;
  }

  const result = clearAllData();
  if (!result.ok) {
    clearDataError.textContent = result.error;
    return;
  }

  // Reset only GoldLedger's remembered page; leave unrelated browser storage alone.
  saveData(STORAGE_KEYS.lastView, "dashboard");
  refreshSettingsForm();
  clearDataDialog.close();
  showNotice(result.saved === false
    ? "GoldLedger data was cleared for this session only; browser storage could not be updated."
    : "GoldLedger data has been cleared.",
  result.saved === false ? "error" : "success");
});

document.querySelectorAll("#restore-dialog, #clear-data-dialog").forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  });
});

