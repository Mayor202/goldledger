// Turn locally calculated insight data into cards using safe text-only DOM updates.
import { getSettings, getTransactions } from "./store.js";
import { formatMoney } from "./utils.js";
import { analyzeSmartInsights } from "./insights.js";
import { protectFinancialText } from "./balance-visibility.js";

function makeInsightCard(item, currency) {
  const card = document.createElement("article");
  card.className = `insight-card ${item.kind || "neutral"}`;
  const iconWrap = document.createElement("span");
  iconWrap.className = "insight-card-icon";
  const icon = document.createElement("i");
  icon.setAttribute("data-lucide", item.icon || "sparkles");
  icon.setAttribute("aria-hidden", "true");
  iconWrap.append(icon);

  const content = document.createElement("div");
  content.className = "insight-card-copy";
  const title = document.createElement("h3");
  title.textContent = item.title;
  const message = document.createElement("p");
  message.textContent = protectFinancialText(item.message);
  content.append(title, message);
  card.append(iconWrap, content);
  return card;
}

function renderCards(container, items, emptyMessage, currency) {
  container.replaceChildren();
  if (items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "insight-list-empty";
    empty.textContent = emptyMessage;
    container.append(empty);
    return;
  }
  items.forEach((item) => container.append(makeInsightCard(item, currency)));
}

function makeHabitCard(iconName, label, value, detail) {
  const card = document.createElement("article");
  card.className = "insight-habit-card";
  const icon = document.createElement("i");
  icon.setAttribute("data-lucide", iconName);
  icon.setAttribute("aria-hidden", "true");
  const title = document.createElement("p");
  title.className = "insight-habit-label";
  title.textContent = label;
  const mainValue = document.createElement("p");
  mainValue.className = "insight-habit-value";
  mainValue.textContent = protectFinancialText(value);
  const caption = document.createElement("p");
  caption.className = "insight-habit-caption";
  caption.textContent = protectFinancialText(detail);
  card.append(icon, title, mainValue, caption);
  return card;
}

function formatCalendarDate(dateText) {
  const [year, month, day] = dateText.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function makeComparisonItem(label, current, previous, currency, type, change) {
  const item = document.createElement("article");
  item.className = `comparison-metric ${type}`;
  const name = document.createElement("p");
  name.textContent = label;
  const values = document.createElement("strong");
  values.textContent = protectFinancialText(`${formatMoney(current, currency)} vs ${formatMoney(previous, currency)}`);
  const difference = document.createElement("small");
  if (change === null) {
    difference.textContent = "No prior amount to compare";
  } else {
    const direction = change > 0 ? "increase" : change < 0 ? "decrease" : "no change";
    difference.textContent = protectFinancialText(`${Math.abs(change).toFixed(1)}% ${direction}`);
  }
  item.append(name, values, difference);
  return item;
}

// Render insights for the requested month, with an empty state and recoverable error state.
export function renderInsights(monthKey, today = new Date()) {
  const loading = document.querySelector("#insights-loading");
  const error = document.querySelector("#insights-error");
  const empty = document.querySelector("#insights-empty");
  const content = document.querySelector("#insights-content");
  loading.hidden = false;
  error.hidden = true;
  empty.hidden = true;
  content.hidden = true;

  try {
    const transactions = getTransactions();
    const settings = getSettings();
    const result = analyzeSmartInsights(
      transactions,
      monthKey,
      today,
      settings.monthlyBudget,
      settings.currency,
    );
    const [year, month] = monthKey.split("-").map(Number);
    const monthLabel = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" })
      .format(new Date(year, month - 1, 1));
    document.querySelector("#insights-period-caption").textContent = `Insights for ${monthLabel}, based on your saved transactions.`;

    if (transactions.length === 0) {
      empty.hidden = false;
      loading.hidden = true;
      if (globalThis.lucide && typeof globalThis.lucide.createIcons === "function") {
        globalThis.lucide.createIcons();
      }
      return;
    }

    content.hidden = false;
    const comparisonNote = document.querySelector("#insights-comparison-note");
    comparisonNote.textContent = result.isIncomplete
      ? `Current month is in progress through day ${result.periodEndDay}. Month-over-month figures use the same calendar days for a fair comparison.`
      : "This is a completed month; comparison figures use the full previous month.";

    const alerts = [...result.alerts];
    if (!result.current.count) {
      alerts.push({
        kind: "neutral",
        icon: "calendar-x",
        title: "No entries for this month yet",
        message: "There are no saved transactions in the selected month. Historical comparisons are shown only when there is data to compare.",
      });
    }
    renderCards(
      document.querySelector("#insights-alerts"),
      alerts,
      "No spending alerts right now. We will highlight a pattern only when your records support it.",
      settings.currency,
    );
    renderCards(
      document.querySelector("#insights-opportunities"),
      result.opportunities,
      "No standout category opportunity was found in the recorded expenses for this period.",
      settings.currency,
    );
    renderCards(
      document.querySelector("#insights-recommendations"),
      result.recommendations,
      "No specific next step stands out yet. A little more transaction history can reveal useful patterns.",
      settings.currency,
    );
    const categoryChangeTitles = new Set(
      result.categoryIncreases.concat(result.categoryDecreases).map((category) => category.label),
    );
    const generalObservations = result.observations.filter((item) => {
      const isCategoryChange = [...categoryChangeTitles].some((label) => item.title.startsWith(`${label} spending`));
      const isCategoryAppearance = item.title.endsWith("spending appears this period");
      const isCategoryRank = item.title.includes("second-highest spending category");
      return !isCategoryChange && !isCategoryAppearance && !isCategoryRank;
    });
    renderCards(
      document.querySelector("#insights-observations"),
      generalObservations,
      result.hasComparisonData
        ? "No additional standout pattern was found in the selected month."
        : "More transaction history is needed before comparing trends or weekend habits.",
      settings.currency,
    );

    const habits = document.querySelector("#insights-habits");
    habits.replaceChildren();
    if (result.mostFrequentCategory) {
      habits.append(makeHabitCard(
        "repeat-2",
        "Most frequently used category",
        result.mostFrequentCategory.label,
        `${result.mostFrequentCategory.count} expense entries · ${formatMoney(result.mostFrequentCategory.total, settings.currency)}`,
      ));
    }
    if (result.mostExpensiveDay) {
      habits.append(makeHabitCard(
        "calendar-days",
        "Most expensive day",
        formatCalendarDate(result.mostExpensiveDay.date),
        `${formatMoney(result.mostExpensiveDay.total, settings.currency)} in recorded expenses that day`,
      ));
    }
    if (result.secondLargestCategory) {
      habits.append(makeHabitCard(
        "list-ordered",
        "Second-highest spending category",
        result.secondLargestCategory.label,
        `${formatMoney(result.secondLargestCategory.total, settings.currency)} in recorded expenses this period`,
      ));
    }
    if (result.weekendVsWeekday) {
      const { weekendAverage, weekdayAverage, weekendSpend, weekdaySpend } = result.weekendVsWeekday;
      const weekdayWeekendDetail = weekendSpend === 0
        ? "No weekend expenses recorded this month. Averages are per calendar day."
        : weekdaySpend === 0
          ? "No weekday expenses recorded this month. Averages are per calendar day."
          : "Average per calendar day · weekend first, then weekday";
      habits.append(makeHabitCard(
        "calendar-range",
        "Weekend vs weekday average",
        `${formatMoney(weekendAverage, settings.currency)} / ${formatMoney(weekdayAverage, settings.currency)}`,
        weekdayWeekendDetail,
      ));
    }
    if (habits.children.length === 0) {
      const emptyHabit = document.createElement("p");
      emptyHabit.className = "insight-list-empty";
      emptyHabit.textContent = "Add expense entries to discover spending habits for this month.";
      habits.append(emptyHabit);
    }

    document.querySelector("#insights-comparison-title").textContent = result.isIncomplete
      ? `Month to date compared with ${new Intl.DateTimeFormat(undefined, { month: "long" }).format(new Date(Number(result.previousMonthKey.slice(0, 4)), Number(result.previousMonthKey.slice(5, 7)) - 1, 1))} through day ${result.previousPeriodEndDay}`
      : `Full ${monthLabel} compared with the full previous month`;
    const comparisonSummary = document.querySelector("#insights-comparison-summary");
    comparisonSummary.replaceChildren();
    comparisonSummary.append(
      makeComparisonItem("Income", result.current.income, result.previous.income, settings.currency, "income-metric", result.incomeChange),
      makeComparisonItem("Expenses", result.current.expenses, result.previous.expenses, settings.currency, "expense-metric", result.expenseChange),
      makeComparisonItem(
        "Net savings",
        result.current.net,
        result.previous.net,
        settings.currency,
        "net-metric",
        result.previous.net === 0 ? null : Math.round(((result.current.net - result.previous.net) / Math.abs(result.previous.net)) * 1000) / 10,
      ),
    );

    const categoryChanges = result.observations.filter((item) =>
      item.title.includes("spending increased") || item.title.includes("spending decreased") || item.title.includes("spending appears"),
    );
    renderCards(
      document.querySelector("#insights-category-changes"),
      categoryChanges,
      result.hasComparisonData
        ? "No category spending changes were found in this comparison."
        : "Not enough previous-month records to compare spending categories yet.",
      settings.currency,
    );

    loading.hidden = true;
    if (globalThis.lucide && typeof globalThis.lucide.createIcons === "function") {
      globalThis.lucide.createIcons();
    }
  } catch (renderError) {
    console.error("GoldLedger could not calculate Smart Money Insights.", renderError);
    loading.hidden = true;
    error.textContent = "Insights could not be calculated right now. Please try selecting the month again.";
    error.hidden = false;
  }
}
