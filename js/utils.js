// Create unique IDs, using the browser's secure helper when it is available.
export function generateId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  // This fallback is not cryptographic, but is sufficient for local transaction IDs.
  return `goldledger-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Use matching English locale variants so supported currency symbols are consistent.
const currencyLocales = {
  NGN: "en-NG",
  USD: "en-US",
  GBP: "en-GB",
  EUR: "en-IE",
};

// Format all app amounts through one reusable currency-aware function.
export function formatMoney(amount, currency = "USD") {
  return new Intl.NumberFormat(currencyLocales[currency] || undefined, {
    style: "currency",
    currency,
  }).format(Number.isFinite(amount) ? amount : 0);
}

// Reuse the same locale rules for the small symbol next to the amount input.
export function getCurrencySymbol(currency = "USD") {
  try {
    return new Intl.NumberFormat(currencyLocales[currency] || undefined, {
      style: "currency",
      currency,
      currencyDisplay: "symbol",
    }).formatToParts(0).find((part) => part.type === "currency")?.value || currency;
  } catch {
    return currency;
  }
}

// Accept a date only if it has the exact shape and is a real calendar date.
export function isValidDate(text) {
  if (typeof text !== "string") {
    return false;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12) {
    return false;
  }

  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysPerMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day >= 1 && day <= daysPerMonth[month - 1];
}

// Reduce common floating-point rounding errors when working with cents.
export function roundMoney(number) {
  if (!Number.isFinite(number)) {
    return 0;
  }

  const sign = Math.sign(number);
  return Math.round((number + sign * Number.EPSILON) * 100) / 100;
}
