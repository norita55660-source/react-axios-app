import { getLocale } from "./dates";
export const CURRENCIES = ["MAD", "EUR", "USD", "GBP", "AED", "SAR", "CAD", "CHF", "TND", "DZD", "TRY", "EGP", "QAR", "JPY"];
export function money(n: number, currency = "MAD", compact = false) {
  try {
    return new Intl.NumberFormat(getLocale(), { style: "currency", currency, maximumFractionDigits: compact ? 0 : 2, notation: compact && Math.abs(n) >= 10000 ? "compact" : "standard" }).format(n);
  } catch { return `${n.toFixed(2)} ${currency}`; }
}
/** Sum with integer cents to avoid float drift. */
export const sum = (xs: number[]) => xs.reduce((a, b) => a + Math.round((Number(b) || 0) * 100), 0) / 100;
