import { dayKey } from "../daily/plan";

const DAY_MS = 86_400_000;

/** Monday 00:00 local time of the week that contains `d`. A week runs Monday to Sunday. */
export function weekStart(d: Date): Date {
  const sinceMonday = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - sinceMonday);
}

/** The local date of the Monday that starts the week, like 2026-12-07. It names the week in saved events. */
export const weekKey = (d: Date): string => dayKey(weekStart(d));

/** Days left in the week, today included: 7 on a Monday, 1 on a Sunday. */
export const daysLeftInWeek = (d: Date): number => 7 - ((d.getDay() + 6) % 7);

/**
 * Whole weeks since the first Monday of 1970. It is the same for every day of one week and goes up by one each week,
 * also across clock changes, because it counts calendar days and not milliseconds. Missions rotate by it.
 */
export function weekIndex(d: Date): number {
  const m = weekStart(d);
  const days = Math.round(Date.UTC(m.getFullYear(), m.getMonth(), m.getDate()) / DAY_MS);
  // 1970-01-05 is a Monday and is day 4 since the epoch.
  return Math.round((days - 4) / 7);
}
