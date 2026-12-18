// Pure report calculations live here; this module does not read or change the page.
import { EXPENSE_CATEGORIES } from "./constants.js";
import { roundMoney } from "./utils.js";

const expenseCategoryById = new Map(
  EXPENSE_CATEGORIES.map((category) => [category.id, category]),
);

function parseMonthKey(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) {
    throw new TypeError("Month must use the YYYY-MM format.");
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new TypeError("Month must be between 01 and 12.");
  }
  return { year, month };
}

function monthKeyFromParts(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function daysInMonth(year, month) {
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

function currentMonthKey(today) {
  return monthKeyFromParts(today.getFullYear(), today.getMonth() + 1);
}

// Move through months with number arithmetic, without timezone-sensitive date parsing.
export function addMonths(monthKey, n) {
  const { year, month } = parseMonthKey(monthKey);
  const offset = Number.isFinite(n) ? Math.trunc(n) : 0;
  const zeroBasedMonth = year * 12 + month - 1 + offset;
  const nextYear = Math.floor(zeroBasedMonth / 12);
  const nextMonth = ((zeroBasedMonth % 12) + 12) % 12 + 1;
  return monthKeyFromParts(nextYear, nextMonth);
}

// Sum one month's income and expenses by comparing date text prefixes only.
export function getMonthlySummary(transactions, monthKey, today = new Date()) {
  const matchingTransactions = transactions.filter((transaction) =>
    typeof transaction.date === "string" && transaction.date.slice(0, 7) === monthKey,
  );
  const income = matchingTransactions
    .filter((transaction) => transaction.type === "income")
    .reduce((total, transaction) => total + transaction.amount, 0);
  const expenses = matchingTransactions
    .filter((transaction) => transaction.type === "expense")
    .reduce((total, transaction) => total + transaction.amount, 0);
  const { year, month } = parseMonthKey(monthKey);
  const days = monthKey === currentMonthKey(today) ? today.getDate() : daysInMonth(year, month);
  const net = roundMoney(income - expenses);

  return {
    income: roundMoney(income),
    expenses: roundMoney(expenses),
    net,
    savingsRate: income === 0 ? null : Math.round((net / income) * 1000) / 10,
    transactionCount: matchingTransactions.length,
    averagePerDay: roundMoney(expenses / days),
  };
}

// Group only expense transactions and calculate each category's share of spending.
export function getCategoryBreakdown(transactions, monthKey) {
  const totalsByCategory = new Map();
  transactions.forEach((transaction) => {
    if (transaction.type !== "expense"
      || typeof transaction.date !== "string"
      || transaction.date.slice(0, 7) !== monthKey) {
      return;
    }
    totalsByCategory.set(
      transaction.category,
      (totalsByCategory.get(transaction.category) || 0) + transaction.amount,
    );
  });

  const totalExpenses = [...totalsByCategory.values()].reduce((total, amount) => total + amount, 0);
  return [...totalsByCategory.entries()]
    .map(([id, total]) => {
      const category = expenseCategoryById.get(id);
      return {
        id,
        label: category?.label || "Other",
        color: category?.color || "#A3B4CC",
        total: roundMoney(total),
        percent: totalExpenses === 0 ? 0 : Math.round((total / totalExpenses) * 1000) / 10,
      };
    })
    .sort((first, second) => second.total - first.total);
}

// Return chronological monthly income and expense totals for charting.
export function getMonthlyTrend(transactions, endMonthKey, count = 6) {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  const months = [];
  for (let offset = safeCount - 1; offset >= 0; offset -= 1) {
    const monthKey = addMonths(endMonthKey, -offset);
    const { year, month } = parseMonthKey(monthKey);
    const matchingTransactions = transactions.filter((transaction) =>
      typeof transaction.date === "string" && transaction.date.slice(0, 7) === monthKey,
    );
    const income = matchingTransactions
      .filter((transaction) => transaction.type === "income")
      .reduce((total, transaction) => total + transaction.amount, 0);
    const expenses = matchingTransactions
      .filter((transaction) => transaction.type === "expense")
      .reduce((total, transaction) => total + transaction.amount, 0);

    months.push({
      monthKey,
      label: new Intl.DateTimeFormat(undefined, { month: "short" }).format(new Date(year, month - 1, 1)),
      income: roundMoney(income),
      expenses: roundMoney(expenses),
    });
  }
  return months;
}

// Compare amounts safely; a zero previous amount has no meaningful percentage change.
export function percentChange(current, previous) {
  if (previous === 0) {
    return null;
  }
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}
