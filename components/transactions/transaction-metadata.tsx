import { displayDay } from "@/lib/format";

const EASTERN_TIME = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

export function TransactionCategory({ category, subcategory }: { category?: string; subcategory?: string }) {
  return <span>{category || "Uncategorized"}{subcategory && <> <span aria-hidden="true">›</span> {subcategory}</>}</span>;
}

export function TransactionTimestamp({ date, timeEt }: { date: string; timeEt?: string }) {
  const day = displayDay(date);
  const time = timeEt?.match(/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
  if (!time) return <time dateTime={date}>{day}{timeEt && ` · ${timeEt} ET`}</time>;
  const localTime = `${time[1]}:${time[2]}:${time[3] ?? "00"}`;
  // Format the recorded wall time without converting it through the browser's time zone.
  const clock = EASTERN_TIME.format(new Date(`${date}T${localTime}Z`));
  return <time dateTime={`${date}T${localTime}`}>{day} · {clock} ET</time>;
}
