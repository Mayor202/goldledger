// Pure filtering helpers: these functions only return results and never touch the page.
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "./constants.js";
import { roundMoney } from "./utils.js";

export const DEFAULT_FILTERS = {
  search: "",
  type: "all",
  category: "all",
  month: "",
  sort: "newest",
};

const categoryLabels = new Map(
  [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES].map((category) => [category.id, category.label]),
);

// Apply each selected condition to a copy, then sort the matches in the requested order.
export function filterTransactions(transactions, options = DEFAULT_FILTERS) {
  const filters = { ...DEFAULT_FILTERS, ...options };
  const searchText = typeof filters.search === "string" ? filters.search.trim().toLocaleLowerCase() : "";
  const results = [...transactions].filter((transaction) => {
    if (filters.type !== "all" && transaction.type !== filters.type) {
      return false;
    }
    if (filters.category !== "all" && transaction.category !== filters.category) {
      return false;
    }
    if (filters.month && !(typeof transaction.date === "string" && transaction.date.startsWith(filters.month))) {
      return false;
    }
    if (searchText) {
      const note = typeof transaction.note === "string" ? transaction.note.toLocaleLowerCase() : "";
      const categoryLabel = (categoryLabels.get(transaction.category) || "").toLocaleLowerCase();
      if (!note.includes(searchText) && !categoryLabel.includes(searchText)) {
        return false;
      }
    }
    return true;
  });

  const dateOrder = (first, second) => {
    const byDate = String(first.date || "").localeCompare(String(second.date || ""));
    const byCreated = String(first.createdAt || "").localeCompare(String(second.createdAt || ""));
    return filters.sort === "oldest" ? byDate || byCreated : byDate * -1 || byCreated * -1;
  };

  if (filters.sort === "newest" || filters.sort === "oldest") {
    results.sort(dateOrder);
  } else if (filters.sort === "highest") {
    results.sort((first, second) => second.amount - first.amount);
  } else if (filters.sort === "lowest") {
    results.sort((first, second) => first.amount - second.amount);
  }

  return results;
}

// Count visible transactions and add their income and expense amounts separately.
export function summarize(transactions) {
  const income = transactions
    .filter((transaction) => transaction.type === "income")
    .reduce((total, transaction) => total + transaction.amount, 0);
  const expenses = transactions
    .filter((transaction) => transaction.type === "expense")
    .reduce((total, transaction) => total + transaction.amount, 0);

  return {
    count: transactions.length,
    income: roundMoney(income),
    expenses: roundMoney(expenses),
  };
}
