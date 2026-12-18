// This file turns saved transactions into safe, readable page elements.
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "./constants.js";
import { DEFAULT_FILTERS, filterTransactions, summarize } from "./filters.js";
import {
  getCurrentMonthKey,
  getRecentTransactions,
  getSettings,
  getTotals,
  getTotalsForMonth,
  getTransactions,
} from "./store.js";
import { formatMoney } from "./utils.js";
import {
  addMonths,
  getCategoryBreakdown,
  getMonthlySummary,
  getMonthlyTrend,
  percentChange,
} from "./reports.js";
import { drawCategoryChart, drawTrendChart } from "./charts.js";
import { areBalancesVisible, formatBalance, HIDDEN_BALANCE_TEXT } from "./balance-visibility.js";

const categoryById = new Map(
  [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES].map((category) => [category.id, category]),
);
let dashboardHasRendered = false;
const summaryAnimationFrames = new WeakMap();

// Create a button with an icon without inserting any text as HTML.
function makeIconButton(action, label, iconName, transactionId, extraClass = "") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `row-action ${extraClass}`.trim();
  button.dataset.action = action;
  button.dataset.id = transactionId;
  button.setAttribute("aria-label", label);
  button.title = label;

  const icon = document.createElement("i");
  icon.setAttribute("data-lucide", iconName);
  icon.setAttribute("aria-hidden", "true");
  button.append(icon);
  return button;
}

// Build a transaction card once so the dashboard and history page look consistent.
function createTransactionRow(transaction, currency, showActions = true) {
  const category = categoryById.get(transaction.category);
  const row = document.createElement("article");
  row.className = "transaction-card";

  const main = document.createElement("div");
  main.className = "transaction-main";

  const iconWrap = document.createElement("div");
  iconWrap.className = "category-icon";
  iconWrap.style.setProperty("--category-color", category?.color || "var(--color-muted)");
  const icon = document.createElement("i");
  icon.setAttribute("data-lucide", category?.icon || "circle-help");
  icon.setAttribute("aria-hidden", "true");
  iconWrap.append(icon);

  const copy = document.createElement("div");
  copy.className = "transaction-copy";
  const categoryName = document.createElement("p");
  categoryName.className = "transaction-name";
  categoryName.textContent = category?.label || "Other";
  const note = document.createElement("p");
  note.className = "transaction-note";
  note.textContent = transaction.note || "No note";
  const date = document.createElement("p");
  date.className = "transaction-date";
  const [year, month, day] = transaction.date.split("-").map(Number);
  date.textContent = new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
  copy.append(categoryName, note, date);
  main.append(iconWrap, copy);

  const side = document.createElement("div");
  side.className = "transaction-side";
  const amount = document.createElement("p");
  amount.className = `transaction-amount ${transaction.type}`;
  const sign = transaction.type === "income" ? "+" : "-";
  amount.textContent = `${sign}${formatMoney(transaction.amount, currency)}`;
  side.append(amount);

  if (showActions) {
    const actions = document.createElement("div");
    actions.className = "transaction-actions";
    actions.append(
      makeIconButton("edit", `Edit ${category?.label || "transaction"}`, "pencil", transaction.id),
      makeIconButton("delete", `Delete ${category?.label || "transaction"}`, "trash-2", transaction.id, "delete-action"),
    );
    side.append(actions);
  }

  row.append(main, side);
  return row;
}

// Animate a summary value from zero the first time the dashboard appears.
function setSummaryAmount(element, amount, currency, shouldAnimate, isBalance = false) {
  const previousFrame = summaryAnimationFrames.get(element);
  if (previousFrame !== undefined) {
    cancelAnimationFrame(previousFrame);
    summaryAnimationFrames.delete(element);
  }

  element.classList.toggle("negative", isBalance && amount < 0);
  if (!shouldAnimate) {
    element.textContent = formatBalance(amount, currency);
    return;
  }

  const startedAt = performance.now();
  const duration = 700;
  const animateFrame = (now) => {
    const progress = Math.min((now - startedAt) / duration, 1);
    const easedProgress = 1 - (1 - progress) ** 3;
    element.textContent = formatBalance(amount * easedProgress, currency);
    if (progress < 1) {
      summaryAnimationFrames.set(element, requestAnimationFrame(animateFrame));
    } else {
      summaryAnimationFrames.delete(element);
    }
  };

  element.textContent = formatBalance(0, currency);
  summaryAnimationFrames.set(element, requestAnimationFrame(animateFrame));
}

// Write the current date without converting a YYYY-MM-DD string through UTC.
function getTodayLabel() {
  const today = new Date();
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(today);
}

function getMonthLabel(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" })
    .format(new Date(year, month - 1, 1));
}

// Draw an encouraging message and a shortcut when the user has no transactions yet.
function renderEmptyState(list) {
  const emptyState = document.createElement("div");
  emptyState.className = "empty-state";

  const iconWrap = document.createElement("div");
  iconWrap.className = "empty-state-icon";
  const icon = document.createElement("i");
  icon.setAttribute("data-lucide", "wallet-cards");
  icon.setAttribute("aria-hidden", "true");
  iconWrap.append(icon);

  const heading = document.createElement("h2");
  heading.textContent = "Your history starts here";
  const message = document.createElement("p");
  message.textContent = "Add your first transaction to keep your money organized.";

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "button button-primary";
  addButton.dataset.action = "add";
  const addIcon = document.createElement("i");
  addIcon.setAttribute("data-lucide", "plus");
  addIcon.setAttribute("aria-hidden", "true");
  const buttonText = document.createElement("span");
  buttonText.textContent = "Add your first transaction";
  addButton.append(addIcon, buttonText);

  emptyState.append(iconWrap, heading, message, addButton);
  list.append(emptyState);
}

// Rebuild the category filter so it only offers categories allowed by the Type choice.
export function populateCategoryFilter(type, selectedCategory = "all") {
  const select = document.querySelector("#transaction-category-filter");
  if (!select) {
    return "all";
  }

  const options = [
    { type: "expense", categories: EXPENSE_CATEGORIES, label: "Expenses" },
    { type: "income", categories: INCOME_CATEGORIES, label: "Income" },
  ];
  const allowedGroups = type === "all" ? options : options.filter((group) => group.type === type);
  const isSelectedCategoryAllowed = selectedCategory === "all"
    || allowedGroups.some((group) => group.categories.some((category) => category.id === selectedCategory));
  const safeSelection = isSelectedCategoryAllowed ? selectedCategory : "all";

  select.replaceChildren();
  const allOption = document.createElement("option");
  allOption.value = "all";
  allOption.textContent = "All categories";
  select.append(allOption);

  allowedGroups.forEach((group) => {
    const optionGroup = document.createElement("optgroup");
    optionGroup.label = group.label;
    group.categories.forEach((category) => {
      const option = document.createElement("option");
      option.value = category.id;
      option.textContent = category.label;
      optionGroup.append(option);
    });
    select.append(optionGroup);
  });

  select.value = safeSelection;
  return safeSelection;
}

// Render transaction history from the store; all user-provided words use textContent.
export function renderTransactions(options = DEFAULT_FILTERS) {
  const list = document.querySelector("#transaction-list");
  if (!list) {
    return;
  }

  list.replaceChildren();
  const allTransactions = getTransactions();
  const visibleTransactions = filterTransactions(allTransactions, options);
  const visibleSummary = summarize(visibleTransactions);
  const currency = getSettings().currency;
  document.querySelector("#transaction-results-count").textContent =
    `Showing ${visibleSummary.count} of ${allTransactions.length} transactions`;
  document.querySelector("#transaction-results-income").textContent = formatBalance(visibleSummary.income, currency);
  document.querySelector("#transaction-results-expenses").textContent = formatBalance(visibleSummary.expenses, currency);

  if (allTransactions.length === 0) {
    renderEmptyState(list);
  } else if (visibleTransactions.length === 0) {
    const emptyState = document.createElement("div");
    emptyState.className = "empty-state filter-empty-state";
    const message = document.createElement("p");
    message.textContent = "No transactions match your filters";
    const clearButton = document.createElement("button");
    clearButton.type = "button";
    clearButton.className = "button button-secondary";
    clearButton.dataset.action = "clear-filters";
    clearButton.textContent = "Clear filters";
    emptyState.append(message, clearButton);
    list.append(emptyState);
  } else {
    visibleTransactions.forEach((transaction) => {
      list.append(createTransactionRow(transaction, currency));
    });
  }

  // Lucide replaces the icon markers with accessible inline SVG icons.
  if (globalThis.lucide && typeof globalThis.lucide.createIcons === "function") {
    globalThis.lucide.createIcons();
  }
}

// Fill in the dashboard summary and its five most recent transactions.
export function renderDashboard() {
  const recentList = document.querySelector("#dashboard-recent-list");
  if (!recentList) {
    return;
  }

  const settings = getSettings();
  const monthKey = getCurrentMonthKey();
  const monthLabel = getMonthLabel(monthKey);
  const totals = getTotals();
  const monthTotals = getTotalsForMonth(monthKey);
  const nameElement = document.querySelector("#dashboard-user-name");
  const name = settings.userName.trim();
  nameElement.textContent = name ? name : "";
  document.querySelector("#dashboard-today").textContent = getTodayLabel();
  document.querySelector("#dashboard-month-income-caption").textContent = monthLabel;
  document.querySelector("#dashboard-month-expense-caption").textContent = monthLabel;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const shouldAnimate = !dashboardHasRendered && !reducedMotion;
  setSummaryAmount(document.querySelector("#dashboard-balance"), totals.balance, settings.currency, shouldAnimate, true);
  setSummaryAmount(document.querySelector("#dashboard-income"), monthTotals.income, settings.currency, shouldAnimate);
  setSummaryAmount(document.querySelector("#dashboard-expenses"), monthTotals.expenses, settings.currency, shouldAnimate);
  dashboardHasRendered = true;

  recentList.replaceChildren();
  const recentTransactions = getRecentTransactions(5);
  if (recentTransactions.length === 0) {
    const emptyState = document.createElement("div");
    emptyState.className = "empty-state dashboard-empty-state";
    const message = document.createElement("p");
    message.textContent = "No transactions yet. Add your first one to see it here.";
    const addButton = document.createElement("button");
    addButton.type = "button";
    addButton.className = "button button-primary";
    addButton.id = "dashboard-add-first";
    addButton.dataset.action = "add";
    const icon = document.createElement("i");
    icon.setAttribute("data-lucide", "plus");
    icon.setAttribute("aria-hidden", "true");
    const buttonText = document.createElement("span");
    buttonText.textContent = "Add your first transaction";
    addButton.append(icon, buttonText);
    emptyState.append(message, addButton);
    recentList.append(emptyState);
  } else {
    recentTransactions.forEach((transaction) => {
      recentList.append(createTransactionRow(transaction, settings.currency, false));
    });
  }

  // Update all dashboard and page icons after adding their placeholder elements.
  if (globalThis.lucide && typeof globalThis.lucide.createIcons === "function") {
    globalThis.lucide.createIcons();
  }
}

function setMonthlyComparison(element, change, expenseComparison = false) {
  element.replaceChildren();
  element.className = "month-comparison";
  if (change === null) {
    element.classList.add("neutral");
    element.textContent = "No data last month";
    return;
  }

  const isUp = change > 0;
  const isDown = change < 0;
  const isGood = expenseComparison ? isDown : isUp;
  element.classList.add(isGood ? "positive" : isUp || isDown ? "negative" : "neutral");
  if (isUp || isDown) {
    const icon = document.createElement("i");
    icon.setAttribute("data-lucide", isUp ? "arrow-up" : "arrow-down");
    icon.setAttribute("aria-hidden", "true");
    element.append(icon);
  }
  const changeText = document.createElement("span");
  changeText.textContent = `${change > 0 ? "+" : ""}${change.toFixed(1)}% vs last month`;
  element.append(changeText);
}

// Render the selected month using the pure calculations and chart drawing helpers.
export function renderReports(monthKey) {
  const transactions = getTransactions();
  const settings = getSettings();
  const summary = getMonthlySummary(transactions, monthKey);
  const previousMonthKey = addMonths(monthKey, -1);
  const previousSummary = getMonthlySummary(transactions, previousMonthKey);
  const breakdown = getCategoryBreakdown(transactions, monthKey);
  const trend = getMonthlyTrend(transactions, monthKey, 6);
  const [year, month] = monthKey.split("-").map(Number);

  document.querySelector("#reports-month-label").textContent =
    new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(new Date(year, month - 1, 1));
  document.querySelector("#report-income").textContent = formatBalance(summary.income, settings.currency);
  document.querySelector("#report-expenses").textContent = formatBalance(summary.expenses, settings.currency);
  const netElement = document.querySelector("#report-net");
  netElement.textContent = formatBalance(summary.net, settings.currency);
  netElement.classList.toggle("negative", summary.net < 0);
  document.querySelector("#report-savings-rate").textContent =
    summary.savingsRate === null ? "—" : areBalancesVisible() ? `${summary.savingsRate.toFixed(1)}%` : HIDDEN_BALANCE_TEXT;
  document.querySelector("#report-average-per-day").textContent = formatBalance(summary.averagePerDay, settings.currency);
  setMonthlyComparison(
    document.querySelector("#report-income-change"),
    percentChange(summary.income, previousSummary.income),
  );
  setMonthlyComparison(
    document.querySelector("#report-expenses-change"),
    percentChange(summary.expenses, previousSummary.expenses),
    true,
  );
  if (!areBalancesVisible()) {
    document.querySelector("#report-income-change").textContent = HIDDEN_BALANCE_TEXT;
    document.querySelector("#report-expenses-change").textContent = HIDDEN_BALANCE_TEXT;
  }

  const biggestCategory = breakdown[0];
  document.querySelector("#report-biggest-category").textContent = biggestCategory?.label || "No spending";
  document.querySelector("#report-biggest-category-total").textContent = biggestCategory
    ? formatBalance(biggestCategory.total, settings.currency)
    : "No expenses recorded";

  // This table exposes the bar-chart values as plain text for screen-reader users.
  const trendTableBody = document.querySelector("#trend-chart-data");
  trendTableBody.replaceChildren();
  trend.forEach((monthData) => {
    const [trendYear, trendMonth] = monthData.monthKey.split("-").map(Number);
    const row = document.createElement("tr");
    const monthCell = document.createElement("th");
    monthCell.scope = "row";
    monthCell.textContent = new Intl.DateTimeFormat(undefined, {
      month: "long",
      year: "numeric",
    }).format(new Date(trendYear, trendMonth - 1, 1));
    const incomeCell = document.createElement("td");
    incomeCell.textContent = formatBalance(monthData.income, settings.currency);
    const expenseCell = document.createElement("td");
    expenseCell.textContent = formatBalance(monthData.expenses, settings.currency);
    row.append(monthCell, incomeCell, expenseCell);
    trendTableBody.append(row);
  });

  const breakdownList = document.querySelector("#category-breakdown-list");
  breakdownList.replaceChildren();
  breakdown.forEach((category) => {
    const item = document.createElement("li");
    item.className = "category-breakdown-item";
    const dot = document.createElement("span");
    dot.className = "category-breakdown-dot";
    dot.style.setProperty("--category-color", category.color);
    dot.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.className = "category-breakdown-name";
    name.textContent = category.label;
    const value = document.createElement("span");
    value.className = "category-breakdown-value";
    value.textContent = formatBalance(category.total, settings.currency);
    const percent = document.createElement("small");
    percent.textContent = areBalancesVisible() ? `${category.percent.toFixed(1)}%` : HIDDEN_BALANCE_TEXT;
    value.append(percent);
    item.append(dot, name, value);
    breakdownList.append(item);
  });
  if (breakdown.length === 0) {
    const emptyItem = document.createElement("li");
    emptyItem.className = "category-breakdown-empty";
    emptyItem.textContent = "No expenses recorded this month.";
    breakdownList.append(emptyItem);
  }

  document.querySelector("#reports-empty-state").hidden = summary.transactionCount > 0;
  document.querySelectorAll(".chart-wrap").forEach((chartWrap) => {
    chartWrap.classList.toggle("balances-hidden", !areBalancesVisible());
    chartWrap.setAttribute("aria-label", areBalancesVisible()
      ? "Chart displaying financial amounts"
      : "Chart values hidden by balance privacy setting");
  });
  drawCategoryChart(breakdown, settings.currency);
  drawTrendChart(trend, settings.currency);

  if (globalThis.lucide && typeof globalThis.lucide.createIcons === "function") {
    globalThis.lucide.createIcons();
  }
}
