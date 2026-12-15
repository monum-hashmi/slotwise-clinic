// The only place that knows what "now" is. Never use new Date() for clinic logic.
export const clinicToday = () => process.env.CLINIC_TODAY || "2026-12-15";
export const clinicNow = () => `${clinicToday()} ${process.env.CLINIC_TIME || "09:00"}`;

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const utc = (date: string) => new Date(`${date}T00:00:00Z`);

/** True only for a real date written YYYY-MM-DD (2026-02-30 is rejected). */
export function isDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = utc(s);
  return !isNaN(+d) && d.toISOString().slice(0, 10) === s;
}
export const isTime = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export function addDays(date: string, n: number) {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** 1 = Monday ... 7 = Sunday */
export const weekday = (date: string) => utc(date).getUTCDay() || 7;
export const weekdayName = (n: number) => DAYS[n - 1];
/** "Friday 18 December 2026" */
export function longDate(date: string) {
  const d = utc(date);
  return `${DAYS[weekday(date) - 1]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
/** "2026-12-18 11:00" -> "Friday 18 December 2026 at 11:00" */
export const longDateTime = (start: string) => `${longDate(start.slice(0, 10))} at ${start.slice(11, 16)}`;
export const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
