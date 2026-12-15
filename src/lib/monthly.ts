/**
 * Monthly school check-in calendar.
 *
 * Each check-in covers one month ("YYYY-MM") and is due on the FIRST MONDAY of the next month:
 * e.g. November 2026 attendance, grades & GPA are due Monday, Dec 7, 2026.
 *
 * Pure functions (no server-only imports) so they can be unit-checked and used anywhere.
 */
import { monthLabel, prettyDate, shiftMonth } from "@/lib/dates";

export { monthLabel };

/** First Monday (YYYY-MM-DD) of `month` ("YYYY-MM"). */
export function firstMondayOf(month: string) {
  const [y, m] = month.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0 = Sun … 6 = Sat
  const day = 1 + ((8 - dow) % 7);
  return `${month}-${String(day).padStart(2, "0")}`;
}

/** Due date (YYYY-MM-DD) for the check-in covering `month`. */
export function dueDateFor(month: string) {
  return firstMondayOf(shiftMonth(month, 1));
}

/** The month whose check-in is coming due (or just came due): always last month. */
export function dueMonth(todayIso: string) {
  return shiftMonth(todayIso.slice(0, 7), -1);
}

/** The latest month whose due date has passed (or is today). Eligibility is judged on this month. */
export function requiredMonth(todayIso: string) {
  const last = dueMonth(todayIso);
  return todayIso >= dueDateFor(last) ? last : shiftMonth(last, -1);
}

/** Months a student may submit right now, newest first (last month and the two before it). */
export function submittableMonths(todayIso: string, startMonth: string, count = 3) {
  const last = dueMonth(todayIso);
  return Array.from({ length: count }, (_, i) => shiftMonth(last, -i)).filter((m) => m >= startMonth);
}

/** "Mon, Dec 7" */
export function prettyDue(month: string) {
  return prettyDate(dueDateFor(month), "EEE, MMM d");
}

/** "2026-11" → "November" */
export function shortMonth(month: string) {
  return monthLabel(month).split(" ")[0];
}

export const isMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

export type CheckinPhotoKind = "attendance" | "grades" | "gpa";

/** How many photos each section of the monthly check-in takes. */
export const CHECKIN_PHOTO_LIMITS: Record<CheckinPhotoKind, { min: number; max: number; label: string }> = {
  attendance: { min: 1, max: 3, label: "Attendance & tardies" },
  grades: { min: 1, max: 6, label: "Grades / report card" },
  gpa: { min: 1, max: 2, label: "GPA" },
};

/** Stored when a student says their school doesn't show a GPA (then no GPA photo is needed). */
export const NO_GPA = "N/A";
