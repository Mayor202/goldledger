// Keep storage names and category details in one place for the whole app.
export const STORAGE_KEYS = {
  transactions: "goldledger:transactions",
  transactionsBackup: "goldledger:transactions:backup",
  settings: "goldledger:settings",
  lastView: "goldledger:lastView",
  balanceVisibility: "goldledger:balanceVisibility",
};

// Set practical limits so one malformed record cannot overwhelm the app.
export const MAX_AMOUNT = 1000000000;
export const MAX_TRANSACTIONS = 20000;
export const MAX_IMPORT_BYTES = 5242880;
export const SUPPORTED_CURRENCIES = ["NGN", "USD", "GBP", "EUR"];

// Lucide icon names and bright colors stay visible against a dark navy background.
export const EXPENSE_CATEGORIES = [
  { id: "food", label: "Food", icon: "utensils", color: "#FF9F43" },
  { id: "transport", label: "Transport", icon: "car", color: "#4DA3FF" },
  { id: "shopping", label: "Shopping", icon: "shopping-bag", color: "#E879F9" },
  { id: "bills", label: "Bills", icon: "receipt", color: "#F87171" },
  { id: "entertainment", label: "Entertainment", icon: "clapperboard", color: "#A78BFA" },
  { id: "health", label: "Health", icon: "heart-pulse", color: "#FB7185" },
  { id: "education", label: "Education", icon: "graduation-cap", color: "#38BDF8" },
  { id: "other", label: "Other", icon: "ellipsis", color: "#A3B4CC" },
];

// Income categories use the same shape so they are easy to display consistently.
export const INCOME_CATEGORIES = [
  { id: "salary", label: "Salary", icon: "briefcase-business", color: "#3DDC97" },
  { id: "business", label: "Business", icon: "building-2", color: "#60A5FA" },
  { id: "gift", label: "Gift", icon: "gift", color: "#F472B6" },
  { id: "investment", label: "Investment", icon: "chart-no-axes-combined", color: "#D4AF37" },
  { id: "other", label: "Other", icon: "ellipsis", color: "#A3B4CC" },
];

// These are the preferences used for a new installation or a reset.
export const DEFAULT_SETTINGS = {
  userName: "",
  currency: "USD",
  monthlyBudget: null,
};
