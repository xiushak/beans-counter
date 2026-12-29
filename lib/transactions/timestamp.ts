import { displayDay } from "../format";

export const eastern = "America/New_York";
const easternClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: eastern, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
function formattedDay(date: string, format: string) {
  const [year, month, day] = date.split("-");
  if (format === "us") return [month, day, year].join("/");
  if (format === "international") return [day, month, year].join("/");
  return displayDay(date);
}

export function transactionTimestamp(date: string, timeEt: string | undefined, zone: string, format = "short", clock24 = false) {
  const day = formattedDay(date, format);
  if (!timeEt || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(timeEt)) {
    return { dateTime: date, label: timeEt ? `${day} · ${timeEt} ET` : day };
  }
  const time = timeEt.length === 5 ? timeEt + ":00" : timeEt;
  const local = date + "T" + time;
  const clock: Intl.DateTimeFormatOptions = {
    hour: clock24 ? "2-digit" : "numeric", minute: "2-digit", hourCycle: clock24 ? "h23" : "h12",
  };
  const wallClock = new Intl.DateTimeFormat("en-US", { ...clock, timeZone: "UTC" });
  const recorded = { dateTime: local, label: `${day} · ${wallClock.format(new Date(local + "Z"))} ET` };
  if (zone === eastern) return recorded;

  // The sheet has no offset. Only convert when exactly one Eastern offset matches.
  const matches = ["-04:00", "-05:00"].map(offset => new Date(local + offset))
    .filter(instant => easternClock.format(instant) === time);
  if (matches.length !== 1) return recorded;
  const instant = matches[0];
  const convertedDay = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(instant);
  const convertedClock = new Intl.DateTimeFormat("en-US", {
    ...clock, timeZone: zone, timeZoneName: "short",
  }).format(instant);
  return { dateTime: instant.toISOString(), label: formattedDay(convertedDay, format) + " · " + convertedClock };
}
