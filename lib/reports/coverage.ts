import { chartToday } from "../charts/ranges";

// A quiet stretch is a signal to check source coverage, never proof of a missing payment.
export function activityGap(month: string, dates: string[], today = chartToday()) {
  if (month >= today.slice(0, 7)) return 0;
  const [year, number] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const active = new Set(dates.filter(date => date.startsWith(month + "-")).map(date => Number(date.slice(-2))));
  let longest = 0, quiet = 0;
  for (let day = 1; day <= last; day++) {
    quiet = active.has(day) ? 0 : quiet + 1;
    longest = Math.max(longest, quiet);
  }
  return longest >= 14 ? longest : 0;
}
