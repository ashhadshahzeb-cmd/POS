const parts = (d: Date, timeZone: string) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d).map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
};

/** The trading day a moment belongs to. With startHour 5, sales at 1am count for the day before. */
export function businessDateOf(d: Date, timeZone: string, startHour: number) {
  const { date, minutes } = parts(d, timeZone);
  return minutes < startHour * 60 ? addDays(date, -1) : date;
}

export function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export type DayHours = { closed: boolean; open: string; close: string };
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** hours[0] is Sunday. A close time at or before the open time means it closes the next day. */
export function isOpenAt(hours: DayHours[], d: Date, timeZone: string) {
  const { date, minutes } = parts(d, timeZone);
  const today = hours[weekday(date)], yesterday = hours[weekday(addDays(date, -1))];
  if (today && !today.closed) {
    const o = mins(today.open), c = mins(today.close);
    if (minutes >= o && (c <= o || minutes < c)) return true;
  }
  if (yesterday && !yesterday.closed) {
    const o = mins(yesterday.open), c = mins(yesterday.close);
    if (c <= o && minutes < c) return true;
  }
  return false;
}
