// Local, transaction-based analysis only: no API calls and no changes to saved records.
import { EXPENSE_CATEGORIES } from "./constants.js";
import { formatMoney, roundMoney } from "./utils.js";
import { addMonths, percentChange } from "./reports.js";

const categoryById = new Map(EXPENSE_CATEGORIES.map((category) => [category.id, category]));

function monthParts(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) {
    throw new TypeError("Choose a valid month in YYYY-MM format.");
  }
  return { year: Number(match[1]), month: Number(match[2]) };
}

function daysInMonth(year, month) {
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

function localMonthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function getPeriodEndDay(monthKey, today) {
  const { year, month } = monthParts(monthKey);
  return monthKey === localMonthKey(today) ? today.getDate() : daysInMonth(year, month);
}

function inMonthRange(transaction, monthKey, endDay) {
  return typeof transaction.date === "string"
    && transaction.date.slice(0, 7) === monthKey
    && Number(transaction.date.slice(8, 10)) <= endDay;
}

function sumType(transactions, type) {
  return roundMoney(transactions
    .filter((transaction) => transaction.type === type)
    .reduce((sum, transaction) => sum + transaction.amount, 0));
}

function groupExpensesByCategory(transactions) {
  const grouped = new Map();
  transactions.forEach((transaction) => {
    if (transaction.type === "expense") {
      grouped.set(transaction.category, (grouped.get(transaction.category) || 0) + transaction.amount);
    }
  });
  return grouped;
}

function groupExpensesByDate(transactions) {
  const grouped = new Map();
  transactions.forEach((transaction) => {
    if (transaction.type === "expense") {
      grouped.set(transaction.date, (grouped.get(transaction.date) || 0) + transaction.amount);
    }
  });
  return grouped;
}

function summarizeRange(transactions, monthKey, endDay) {
  const matching = transactions.filter((transaction) => inMonthRange(transaction, monthKey, endDay));
  const income = sumType(matching, "income");
  const expenses = sumType(matching, "expense");
  return {
    transactions: matching,
    income,
    expenses,
    net: roundMoney(income - expenses),
    count: matching.length,
  };
}

// Compare date strings within equivalent calendar ranges; current months are month-to-date.
export function analyzeSmartInsights(transactions, monthKey, today = new Date(), monthlyBudget = null, currency = "USD") {
  const { year, month } = monthParts(monthKey);
  const currentEndDay = getPeriodEndDay(monthKey, today);
  const previousMonthKey = addMonths(monthKey, -1);
  const previousParts = monthParts(previousMonthKey);
  const currentIsIncomplete = monthKey === localMonthKey(today);
  const previousEndDay = currentIsIncomplete
    ? Math.min(currentEndDay, daysInMonth(previousParts.year, previousParts.month))
    : daysInMonth(previousParts.year, previousParts.month);
  const current = summarizeRange(transactions, monthKey, currentEndDay);
  const previous = summarizeRange(transactions, previousMonthKey, previousEndDay);
  const observations = [];
  const alerts = [];
  const opportunities = [];
  const recommendations = [];

  const budgetIsValid = typeof monthlyBudget === "number" && Number.isFinite(monthlyBudget) && monthlyBudget > 0;
  if (budgetIsValid) {
    const budgetProgress = current.expenses / monthlyBudget * 100;
    if (budgetProgress >= 100) {
      alerts.push({
        kind: "warning",
        icon: "triangle-alert",
        title: "Monthly spending target exceeded",
        message: `Recorded expenses are ${budgetProgress.toFixed(0)}% of your ${formatMoney(roundMoney(monthlyBudget), currency)} monthly target (${formatMoney(current.expenses, currency)} spent).`,
      });
    } else if (budgetProgress >= 80) {
      alerts.push({
        kind: "warning",
        icon: "gauge",
        title: "Approaching your monthly spending target",
        message: `You have used ${budgetProgress.toFixed(0)}% of your monthly target, with ${formatMoney(monthlyBudget - current.expenses, currency)} remaining.`,
      });
    }
  }

  if (current.expenses > current.income) {
    alerts.push({
      kind: "warning",
      icon: "arrow-down-right",
      title: "Recorded expenses exceed recorded income",
      message: `This period has ${formatMoney(current.expenses, currency)} in recorded expenses and ${formatMoney(current.income, currency)} in recorded income.`,
    });
  }

  const expenseChange = previous.expenses > 0 ? percentChange(current.expenses, previous.expenses) : null;
  const incomeChange = previous.income > 0 ? percentChange(current.income, previous.income) : null;
  if (expenseChange !== null && expenseChange >= 20) {
    alerts.push({
      kind: "warning",
      icon: "trending-up",
      title: "Spending is up this period",
      message: `Expenses are ${expenseChange.toFixed(1)}% higher than the comparable period (${formatMoney(current.expenses, currency)} vs ${formatMoney(previous.expenses, currency)}).`,
    });
  }
  if (expenseChange !== null && expenseChange <= -10) {
    observations.push({
      kind: "positive",
      icon: "trending-down",
      title: "Spending has decreased",
      message: `Recorded expenses are down ${Math.abs(expenseChange).toFixed(1)}% compared with the comparable period.`,
    });
  }

  const currentCategories = groupExpensesByCategory(current.transactions);
  const previousCategories = groupExpensesByCategory(previous.transactions);
  const categoryChanges = new Set([...currentCategories.keys(), ...previousCategories.keys()]);
  const categoryIncreases = [];
  const categoryDecreases = [];
  categoryChanges.forEach((id) => {
    const currentAmount = roundMoney(currentCategories.get(id) || 0);
    const previousAmount = roundMoney(previousCategories.get(id) || 0);
    const category = categoryById.get(id);
    const label = category?.label || "Other";
    if (previousAmount > 0 && currentAmount > previousAmount) {
      const change = percentChange(currentAmount, previousAmount);
      categoryIncreases.push({ id, label, current: currentAmount, previous: previousAmount, change });
      observations.push({
        kind: "neutral",
        icon: "arrow-up-right",
        title: `${label} spending increased`,
        message: `${label} expenses rose ${change.toFixed(1)}% (${formatMoney(currentAmount, currency)} vs ${formatMoney(previousAmount, currency)}).`,
      });
    } else if (previousAmount > 0 && currentAmount < previousAmount) {
      const change = percentChange(currentAmount, previousAmount);
      categoryDecreases.push({ id, label, current: currentAmount, previous: previousAmount, change });
      observations.push({
        kind: "positive",
        icon: "arrow-down-right",
        title: `${label} spending decreased`,
        message: `Recorded ${label.toLowerCase()} expenses fell ${Math.abs(change).toFixed(1)}% (${formatMoney(previousAmount, currency)} to ${formatMoney(currentAmount, currency)}).`,
      });
    } else if (previousAmount === 0 && currentAmount > 0 && previous.transactions.length > 0) {
      categoryIncreases.push({ id, label, current: currentAmount, previous: 0, change: null });
      observations.push({
        kind: "neutral",
        icon: "circle-plus",
        title: `${label} spending appears this period`,
        message: `${formatMoney(currentAmount, currency)} in ${label.toLowerCase()} expenses are recorded; none were recorded in the comparison period.`,
      });
    }
  });

  if (current.expenses > 0 && previous.expenses > 0) {
    const currentDailyAverage = current.expenses / currentEndDay;
    const previousDailyAverage = previous.expenses / previousEndDay;
    const dailyChange = percentChange(currentDailyAverage, previousDailyAverage);
    if (dailyChange !== null && dailyChange >= 20) {
      alerts.push({
        kind: "warning",
        icon: "calendar-clock",
        title: "Daily spending is above the recent comparison",
        message: `Average spending per day is up ${dailyChange.toFixed(1)}% (${formatMoney(currentDailyAverage, currency)} vs ${formatMoney(previousDailyAverage, currency)} per day).`,
      });
    }
  }

  const categoryFrequency = new Map();
  current.transactions.forEach((transaction) => {
    if (transaction.type === "expense") {
      categoryFrequency.set(transaction.category, (categoryFrequency.get(transaction.category) || 0) + 1);
    }
  });
  const mostFrequentEntry = [...categoryFrequency.entries()].sort((first, second) => second[1] - first[1])[0];
  const mostFrequentCategory = mostFrequentEntry
    ? {
      id: mostFrequentEntry[0],
      label: categoryById.get(mostFrequentEntry[0])?.label || "Other",
      count: mostFrequentEntry[1],
      total: roundMoney(currentCategories.get(mostFrequentEntry[0]) || 0),
    }
    : null;

  const dailyTotals = groupExpensesByDate(current.transactions);
  const mostExpensiveDayEntry = [...dailyTotals.entries()].sort((first, second) => second[1] - first[1])[0];
  const mostExpensiveDay = mostExpensiveDayEntry
    ? { date: mostExpensiveDayEntry[0], total: roundMoney(mostExpensiveDayEntry[1]) }
    : null;

  // Compare average daily expense, so five weekdays are not unfairly compared with two weekend days.
  let weekendDays = 0;
  let weekdayDays = 0;
  for (let day = 1; day <= currentEndDay; day += 1) {
    const weekday = new Date(year, month - 1, day).getDay();
    if (weekday === 0 || weekday === 6) weekendDays += 1;
    else weekdayDays += 1;
  }
  let weekendSpend = 0;
  let weekdaySpend = 0;
  dailyTotals.forEach((amount, dateText) => {
    const [dateYear, dateMonth, dateDay] = dateText.split("-").map(Number);
    const weekday = new Date(dateYear, dateMonth - 1, dateDay).getDay();
    if (weekday === 0 || weekday === 6) weekendSpend += amount;
    else weekdaySpend += amount;
  });
  const weekendVsWeekday = dailyTotals.size > 0 && weekendDays && weekdayDays
    ? {
      weekendAverage: roundMoney(weekendSpend / weekendDays),
      weekdayAverage: roundMoney(weekdaySpend / weekdayDays),
      weekendSpend: roundMoney(weekendSpend),
      weekdaySpend: roundMoney(weekdaySpend),
      weekendDays,
      weekdayDays,
    }
    : null;

  if (weekendVsWeekday && weekendSpend > 0 && weekdaySpend > 0
    && weekendVsWeekday.weekendAverage > weekendVsWeekday.weekdayAverage * 1.2) {
    observations.push({
      kind: "neutral",
      icon: "calendar-days",
      title: "Weekend spending is higher on average",
      message: `Recorded weekend spending averages ${formatMoney(weekendVsWeekday.weekendAverage, currency)} per day versus ${formatMoney(weekendVsWeekday.weekdayAverage, currency)} on weekdays.`,
    });
  }

  const totalCategorySpend = [...currentCategories.values()].reduce((sum, amount) => sum + amount, 0);
  const rankedCategoryEntries = [...currentCategories.entries()].sort((first, second) => second[1] - first[1]);
  const rankedCategories = rankedCategoryEntries.map(([id, amount]) => ({
    id,
    label: categoryById.get(id)?.label || "Other",
    total: roundMoney(amount),
  }));
  const largestCategoryEntry = rankedCategoryEntries[0];
  const secondLargestCategory = rankedCategories[1] || null;
  if (largestCategoryEntry && totalCategorySpend > 0) {
    const category = categoryById.get(largestCategoryEntry[0]);
    const share = largestCategoryEntry[1] / totalCategorySpend * 100;
    if (share >= 30) {
      const label = category?.label || "Other";
      opportunities.push({
        kind: "neutral",
        icon: category?.icon || "wallet",
        title: `${label} is a large part of recorded spending`,
        message: `${label} accounts for ${share.toFixed(1)}% of this period's expenses (${formatMoney(roundMoney(largestCategoryEntry[1]), currency)}). Reviewing this category may reveal options that fit your needs.`,
      });
    }
  }

  if (secondLargestCategory) {
    observations.push({
      kind: "neutral",
      icon: categoryById.get(secondLargestCategory.id)?.icon || "wallet",
      title: `${secondLargestCategory.label} is your second-highest spending category`,
      message: `You recorded ${formatMoney(secondLargestCategory.total, currency)} in ${secondLargestCategory.label.toLowerCase()} expenses this period.`,
    });
  }

  categoryIncreases.filter((item) => item.change !== null && item.change >= 20).slice(0, 2).forEach((item) => {
    recommendations.push({
      kind: "neutral",
      icon: "lightbulb",
      title: `Review ${item.label.toLowerCase()} spending`,
      message: `${item.label} spending is ${item.change.toFixed(1)}% higher (${formatMoney(item.current, currency)} vs ${formatMoney(item.previous, currency)}). Checking recent purchases may help you decide whether to adjust this category.`,
    });
  });
  if (mostFrequentCategory && !recommendations.length && totalCategorySpend > 0) {
    recommendations.push({
      kind: "neutral",
      icon: "notebook-pen",
      title: "Keep an eye on your most-used category",
      message: `${mostFrequentCategory.label} was recorded ${mostFrequentCategory.count} times, totalling ${formatMoney(mostFrequentCategory.total, currency)} this period.`,
    });
  }

  const hasComparisonData = previous.count > 0;
  const netChange = current.net - previous.net;
  if (hasComparisonData && netChange !== 0) {
    observations.push({
      kind: netChange > 0 ? "positive" : "warning",
      icon: netChange > 0 ? "piggy-bank" : "scale",
      title: netChange > 0 ? "Net savings improved" : "Net savings decreased",
      message: `Net savings changed by ${netChange > 0 ? "+" : "-"}${formatMoney(Math.abs(roundMoney(netChange)), currency)} compared with the comparable period.`,
    });
  }

  return {
    monthKey,
    previousMonthKey,
    periodEndDay: currentEndDay,
    previousPeriodEndDay: previousEndDay,
    isIncomplete: currentIsIncomplete,
    current,
    previous,
    expenseChange,
    incomeChange: previous.income > 0 ? percentChange(current.income, previous.income) : null,
    hasComparisonData,
    categoryIncreases,
    categoryDecreases,
    mostFrequentCategory,
    mostExpensiveDay,
    rankedCategories,
    secondLargestCategory,
    weekendVsWeekday,
    alerts,
    observations,
    opportunities,
    recommendations,
    hasTransactions: current.count > 0,
  };
}
