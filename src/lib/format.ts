const whole = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", maximumFractionDigits: 0,
});
const exact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const compact = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1,
});

/** $1,235 for headlines and charts. */
export const dollars = (cents: number) => whole.format(Math.round(cents / 100) || 0);
/** $1,234.56 for single transactions. */
export const dollarsAndCents = (cents: number) => exact.format(cents / 100);
/** $1.2K for chart axes. */
export const shortDollars = (cents: number) => compact.format(cents / 100);
/** +$50 or -$50. */
export const signed = (cents: number) => (cents > 0 ? "+" : "") + dollars(cents);
export const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;

const utc = (date: string) => new Date(`${date.length === 7 ? `${date}-01` : date}T00:00:00Z`);
const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
  return (date: string) => formatter.format(utc(date));
};

export const monthName = format({ month: "long", year: "numeric" });
export const shortMonth = format({ month: "short", year: "2-digit" });
export const day = format({ month: "short", day: "numeric", year: "numeric" });
export const shortDay = format({ month: "short", day: "numeric" });

/** "Today", "3 days ago" or "2 months ago". */
export function ago(date: string, today: string): string {
  const days = Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 60) return `${days} days ago`;
  return `${Math.floor(days / 30)} months ago`;
}
