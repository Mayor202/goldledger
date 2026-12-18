// These helpers connect the add, edit, and delete dialogs to the data store.
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "./constants.js";
import { addTransaction, deleteTransaction, getSettings, getTransactionById, onChange, updateTransaction } from "./store.js";
import { getCurrencySymbol } from "./utils.js";

const transactionDialog = document.querySelector("#transaction-dialog");
const transactionForm = document.querySelector("#transaction-form");
const categorySelect = document.querySelector("#transaction-category");
const amountInput = document.querySelector("#transaction-amount");
const errorMessage = document.querySelector("#transaction-error");
const title = document.querySelector("#transaction-dialog-title");
const typeButtons = document.querySelectorAll("[data-transaction-type]");
const deleteDialog = document.querySelector("#delete-dialog");
const deleteError = document.querySelector("#delete-error");
let currentType = "expense";
let editingId = null;
let deletingId = null;
let transactionReturnTarget = null;
let deleteReturnTarget = null;
let focusAfterTransactionClose = false;
let focusAfterDeleteClose = false;

// Match the amount-field symbol to the saved display currency.
function updateCurrencySymbol() {
  const symbolElement = document.querySelector("#transaction-currency-symbol");
  if (!symbolElement) {
    return;
  }

  symbolElement.textContent = getCurrencySymbol(getSettings().currency);
}

updateCurrencySymbol();
onChange(updateCurrencySymbol);

// Give the date input today's local date instead of a UTC date that could shift.
function getToday() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Rebuild the category dropdown whenever the user changes between income and expense.
function updateCategories(selectedId = "") {
  const categories = currentType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  categorySelect.replaceChildren();

  categories.forEach((category) => {
    const option = document.createElement("option");
    option.value = category.id;
    option.textContent = category.label;
    categorySelect.append(option);
  });

  if (selectedId && categories.some((category) => category.id === selectedId)) {
    categorySelect.value = selectedId;
  }
}

// Keep the toggle's selected color and accessible pressed state in sync.
function setType(type, selectedCategory = "") {
  currentType = type;
  typeButtons.forEach((button) => {
    const isSelected = button.dataset.transactionType === type;
    button.classList.toggle("selected", isSelected);
    button.setAttribute("aria-pressed", String(isSelected));
  });
  updateCategories(selectedCategory);
}

function clearFormError() {
  errorMessage.textContent = "";
}

function showTransactionDialog() {
  transactionReturnTarget = document.activeElement;
  transactionDialog.showModal();
  // Wait until the dialog is visible before moving keyboard focus into it.
  requestAnimationFrame(() => amountInput.focus());
}

// Start a clean form for a new expense transaction.
export function openAddForm() {
  transactionForm.reset();
  editingId = null;
  title.textContent = "Add transaction";
  clearFormError();
  setType("expense");
  transactionForm.elements.date.value = getToday();
  showTransactionDialog();
}

// Fill the same form with an existing transaction's details for editing.
export function openEditForm(id) {
  const transaction = getTransactionById(id);
  if (!transaction) {
    return;
  }

  transactionForm.reset();
  editingId = id;
  title.textContent = "Edit transaction";
  clearFormError();
  setType(transaction.type, transaction.category);
  transactionForm.elements.amount.value = String(transaction.amount);
  transactionForm.elements.date.value = transaction.date;
  transactionForm.elements.note.value = transaction.note;
  showTransactionDialog();
}

// Change the available categories when the user chooses the other transaction type.
typeButtons.forEach((button) => {
  button.addEventListener("click", () => setType(button.dataset.transactionType));
});

// Save through the store; if it rejects the data, keep the dialog open and explain why.
transactionForm.addEventListener("submit", (event) => {
  event.preventDefault();
  clearFormError();

  const data = {
    type: currentType,
    amount: Number(transactionForm.elements.amount.value),
    category: categorySelect.value,
    date: transactionForm.elements.date.value,
    note: transactionForm.elements.note.value,
  };
  const result = editingId
    ? updateTransaction(editingId, data)
    : addTransaction(data);

  if (!result.ok) {
    errorMessage.textContent = result.error;
    return;
  }

  focusAfterTransactionClose = true;
  transactionDialog.close();
});

// Cancel buttons close the dialog without sending anything to the store.
document.querySelectorAll("[data-close-transaction]").forEach((button) => {
  button.addEventListener("click", () => transactionDialog.close());
});

transactionDialog.addEventListener("close", () => {
  editingId = null;
  clearFormError();
  if (focusAfterTransactionClose) {
    focusAfterTransactionClose = false;
    focusStableElement(transactionReturnTarget);
  }
  transactionReturnTarget = null;
});

// Open a separate confirmation step; the data is removed only after Delete is clicked.
export function confirmDelete(id) {
  deletingId = id;
  deleteReturnTarget = document.activeElement;
  deleteError.textContent = "";
  deleteDialog.showModal();
}

document.querySelector("[data-cancel-delete]").addEventListener("click", () => {
  deleteDialog.close();
});

document.querySelector("[data-confirm-delete]").addEventListener("click", () => {
  if (!deletingId) {
    deleteError.textContent = "This transaction is no longer available.";
    return;
  }

  const result = deleteTransaction(deletingId);
  if (!result.ok) {
    deleteError.textContent = result.error;
    return;
  }

  focusAfterDeleteClose = true;
  deleteDialog.close();
});

deleteDialog.addEventListener("close", () => {
  deletingId = null;
  deleteError.textContent = "";
  if (focusAfterDeleteClose) {
    focusAfterDeleteClose = false;
    focusStableElement(deleteReturnTarget);
  }
  deleteReturnTarget = null;
});

// After saving or deleting, focus a control that survived the list redraw.
function focusStableElement(preferredTarget) {
  const isVisibleTarget = preferredTarget
    && preferredTarget.isConnected
    && !preferredTarget.disabled
    && preferredTarget.getClientRects().length > 0;
  if (isVisibleTarget) {
    preferredTarget.focus();
    return;
  }

  const activeHeading = document.querySelector(".view.active h1");
  if (activeHeading) {
    activeHeading.focus();
  }
}
