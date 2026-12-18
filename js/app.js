// Import the data store so app features can use the saved transactions and settings.
import * as store from "./store.js";
import * as reports from "./reports.js";
import { getCurrentMonthKey } from "./store.js";
import { STORAGE_KEYS } from "./constants.js";
import { DEFAULT_FILTERS, filterTransactions } from "./filters.js";
import { populateCategoryFilter, renderDashboard, renderReports, renderTransactions } from "./ui.js";
import { confirmDelete, openAddForm, openEditForm } from "./form.js";
import { resizeCharts } from "./charts.js";
import { refreshSettingsForm } from "./settings.js";
import { renderInsights } from "./insights-ui.js";
import { checkStorageAvailability, loadData, saveData } from "./storage.js";
import { areBalancesVisible, setBalancesVisible } from "./balance-visibility.js";

// Start with a fresh copy so changing filters never edits the defaults.
let currentFilters = { ...DEFAULT_FILTERS };
let searchDebounce;
const currentMonthKey = getCurrentMonthKey();
let selectedReportMonth = currentMonthKey;
let selectedInsightMonth = currentMonthKey;

// Find the navigation buttons and the page sections they control.
const navButtons = document.querySelectorAll(".nav-button[data-view]");
const views = document.querySelectorAll(".view");
const savedView = loadData(STORAGE_KEYS.lastView, "dashboard");
const storageNotice = document.querySelector("#storage-notice");
const storageNoticeMessage = document.querySelector("#storage-notice-message");
const balanceVisibilityButton = document.querySelector("#balance-visibility-toggle");

// Storage failures are visible, but do not prevent the app from working this session.
function showStorageNotice(message) {
  storageNoticeMessage.textContent = message;
  storageNotice.hidden = false;
}

document.querySelector("#storage-notice-dismiss").addEventListener("click", () => {
  storageNotice.hidden = true;
});

window.addEventListener("goldledger:storage-error", (event) => {
  showStorageNotice(event.detail?.message || "Saving failed. Changes could not be saved to this browser.");
});

if (!checkStorageAvailability()) {
  showStorageNotice("Your browser is blocking storage. Your data will not be saved after you close this page.");
}

// Keep the eye icon and accessible label in sync with the saved privacy preference.
function updateBalanceVisibilityControl() {
  const isVisible = areBalancesVisible();
  const label = isVisible ? "Hide balances" : "Show balances";
  balanceVisibilityButton.setAttribute("aria-label", label);
  balanceVisibilityButton.title = label;
  balanceVisibilityButton.setAttribute("aria-pressed", String(!isVisible));
  balanceVisibilityButton.replaceChildren();
  const icon = document.createElement("i");
  icon.setAttribute("data-lucide", isVisible ? "eye" : "eye-off");
  icon.setAttribute("aria-hidden", "true");
  balanceVisibilityButton.append(icon);
  if (globalThis.lucide && typeof globalThis.lucide.createIcons === "function") {
    globalThis.lucide.createIcons();
  }
}

function redrawFinancialDisplays() {
  renderTransactions(currentFilters);
  renderDashboard();
  if (document.querySelector("#view-reports").classList.contains("active")) {
    renderReports(selectedReportMonth);
    requestAnimationFrame(resizeCharts);
  }
  if (document.querySelector("#view-insights").classList.contains("active")) {
    renderInsights(selectedInsightMonth);
  }
}

balanceVisibilityButton.addEventListener("click", () => {
  setBalancesVisible(!areBalancesVisible());
  updateBalanceVisibilityControl();
  redrawFinancialDisplays();
});
updateBalanceVisibilityControl();

// Check that a saved page still has a matching button before using it.
function viewExists(viewName) {
  return Array.from(navButtons).some((button) => button.dataset.view === viewName);
}

// Show one page, update the highlighted button, and remember the choice.
function showView(viewName) {
  if (!viewExists(viewName)) {
    viewName = "dashboard";
  }

  views.forEach((view) => {
    view.classList.toggle("active", view.id === `view-${viewName}`);
  });

  navButtons.forEach((button) => {
    const isActive = button.dataset.view === viewName;
    button.classList.toggle("active", isActive);

    if (isActive) {
      button.setAttribute("aria-current", "page");
    } else {
      button.removeAttribute("aria-current");
    }
  });

  // Charts need visible space before Chart.js can measure their canvas sizes.
  if (viewName === "reports") {
    renderReports(selectedReportMonth);
    requestAnimationFrame(resizeCharts);
  }
  if (viewName === "insights") {
    renderInsights(selectedInsightMonth);
  }

  saveData(STORAGE_KEYS.lastView, viewName);
}

// Connect each button to the page whose name is stored in its data-view.
navButtons.forEach((button) => {
  button.addEventListener("click", () => {
    showView(button.dataset.view);
  });
});

// Restore the last page, or start on the dashboard for a first-time visitor.
showView(savedView || "dashboard");
console.log("GoldLedger started");
console.log(`GoldLedger loaded ${store.getTransactions().length} transactions`);

// Keep both transaction history and dashboard totals in sync with the store.
store.onChange(() => {
  renderTransactions(currentFilters);
  renderDashboard();
  if (document.querySelector("#view-reports").classList.contains("active")) {
    renderReports(selectedReportMonth);
    requestAnimationFrame(resizeCharts);
  }
  if (document.querySelector("#view-insights").classList.contains("active")) {
    renderInsights(selectedInsightMonth);
  }
});
populateCategoryFilter(currentFilters.type, currentFilters.category);
renderTransactions(currentFilters);
renderDashboard();

// The main action button opens a clean form for a new transaction.
document.querySelector("#add-transaction-button").addEventListener("click", openAddForm);

// Handle edit, delete, and empty-state actions from the list with one listener.
const transactionList = document.querySelector("#transaction-list");
transactionList.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) {
    return;
  }

  const actionButton = event.target.closest("[data-action]");
  if (!actionButton || !transactionList.contains(actionButton)) {
    return;
  }

  const { action, id } = actionButton.dataset;
  if (action === "add") {
    openAddForm();
  } else if (action === "edit") {
    openEditForm(id);
  } else if (action === "delete") {
    confirmDelete(id);
  } else if (action === "clear-filters") {
    clearFilters();
  }
});

// Reset every filter control and the in-memory filter settings together.
function clearFilters() {
  currentFilters = { ...DEFAULT_FILTERS };
  document.querySelector("#transaction-search").value = "";
  document.querySelector("#transaction-type-filter").value = "all";
  document.querySelector("#transaction-month-filter").value = "";
  document.querySelector("#transaction-sort-filter").value = "newest";
  populateCategoryFilter("all", "all");
  clearTimeout(searchDebounce);
  renderTransactions(currentFilters);
}

// Delay search rendering until typing pauses briefly, so each keystroke feels smooth.
const searchInput = document.querySelector("#transaction-search");
searchInput.addEventListener("input", () => {
  currentFilters.search = searchInput.value;
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => renderTransactions(currentFilters), 200);
});

document.querySelector("#transaction-type-filter").addEventListener("change", (event) => {
  currentFilters.type = event.target.value;
  currentFilters.category = populateCategoryFilter(currentFilters.type, currentFilters.category);
  renderTransactions(currentFilters);
});

document.querySelector("#transaction-category-filter").addEventListener("change", (event) => {
  currentFilters.category = event.target.value;
  renderTransactions(currentFilters);
});

document.querySelector("#transaction-month-filter").addEventListener("change", (event) => {
  currentFilters.month = event.target.value;
  renderTransactions(currentFilters);
});

document.querySelector("#transaction-sort-filter").addEventListener("change", (event) => {
  currentFilters.sort = event.target.value;
  renderTransactions(currentFilters);
});

document.querySelector("#clear-transaction-filters").addEventListener("click", clearFilters);

// Change report months while keeping the next button from going into the future.
function updateReportMonth(monthKey) {
  selectedReportMonth = monthKey;
  document.querySelector("#reports-next-month").disabled = selectedReportMonth >= currentMonthKey;
  renderReports(selectedReportMonth);
  requestAnimationFrame(resizeCharts);
}

document.querySelector("#reports-previous-month").addEventListener("click", () => {
  updateReportMonth(reports.addMonths(selectedReportMonth, -1));
});

document.querySelector("#reports-next-month").addEventListener("click", () => {
  if (selectedReportMonth < currentMonthKey) {
    updateReportMonth(reports.addMonths(selectedReportMonth, 1));
  }
});

document.querySelector("#reports-next-month").disabled = true;

// Let users review any month without storing this temporary view preference.
const insightsMonthInput = document.querySelector("#insights-month");
insightsMonthInput.value = selectedInsightMonth;
insightsMonthInput.max = currentMonthKey;
insightsMonthInput.addEventListener("change", () => {
  if (!insightsMonthInput.value || insightsMonthInput.value > currentMonthKey) {
    insightsMonthInput.value = selectedInsightMonth;
    return;
  }
  selectedInsightMonth = insightsMonthInput.value;
  renderInsights(selectedInsightMonth);
});

document.querySelector("#insights-add-transaction").addEventListener("click", openAddForm);

// Dashboard shortcuts use the existing page switcher and add form.
document.querySelector("#dashboard-view-all").addEventListener("click", () => {
  showView("transactions");
});

document.querySelector("#dashboard-recent-list").addEventListener("click", (event) => {
  if (event.target instanceof Element && event.target.closest("[data-action='add']")) {
    openAddForm();
  }
});

// Refresh from safe storage helpers when another tab edits GoldLedger records.
window.addEventListener("storage", (event) => {
  if (event.key === STORAGE_KEYS.balanceVisibility) {
    const savedVisibility = loadData(STORAGE_KEYS.balanceVisibility, true);
    setBalancesVisible(savedVisibility !== false, false);
    updateBalanceVisibilityControl();
    redrawFinancialDisplays();
    showStorageNotice("Balance visibility updated from another tab");
    return;
  }
  if (event.key !== STORAGE_KEYS.transactions && event.key !== STORAGE_KEYS.settings) {
    return;
  }

  store.reloadData();
  if (event.key === STORAGE_KEYS.settings) {
    refreshSettingsForm();
  }
  showStorageNotice("Updated with changes from another tab");
});
