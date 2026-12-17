import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { setting } from "@/db/schema";

export type ProgramSettings = {
  /** Require an approved monthly school check-in (attendance, grades & GPA), due the first Monday of each month. */
  requireMonthlyCheckin: boolean;
  /** "YYYY-MM": the first month students must check in for. Earlier months aren't required or offered. */
  monthlyStartMonth: string;
  /** Require counselor contact info on the profile. */
  requireCounselor: boolean;
  points: {
    /** Monthly school check-in approved. */
    monthlyCheckin: number;
    reportCard: number;
    allPassing: number;
    checkin: number;
    onTimeWeek: number;
    tutoring: number;
    ideaShipped: number;
    birthday: number;
    clockVisit: number;
  };
  /** Community service hours each student needs. Null = no goal shown (staff can still set one per student). */
  serviceHoursGoal: number | null;
  /** Program site for location-checked clock in / out. lat/lng null = not set up yet. */
  clock: {
    enabled: boolean;
    siteName: string;
    lat: number | null;
    lng: number | null;
    /** How close (meters) a phone must be to the site. */
    radiusM: number;
    /** Minimum visit length (minutes) to earn the daily visit points. */
    minMinutes: number;
  };
};

export const DEFAULT_SETTINGS: ProgramSettings = {
  requireMonthlyCheckin: true,
  monthlyStartMonth: "2026-11",
  requireCounselor: true,
  points: {
    monthlyCheckin: 30,
    reportCard: 25,
    allPassing: 25,
    checkin: 10,
    onTimeWeek: 5,
    tutoring: 15,
    ideaShipped: 20,
    birthday: 10,
    clockVisit: 10,
  },
  serviceHoursGoal: null,
  clock: {
    enabled: true,
    siteName: "IGNITE Academy",
    lat: null,
    lng: null,
    radiusM: 150,
    minMinutes: 30,
  },
};

export async function getSettings(): Promise<ProgramSettings> {
  const row = await db.query.setting.findFirst({ where: eq(setting.key, "program") });
  // Older saved settings may still carry the retired weekly fields (minCheckins, requireReportCard).
  const { minCheckins: _m, requireReportCard: legacyReport, ...saved } = (row?.value ?? {}) as Partial<ProgramSettings> & {
    minCheckins?: number;
    requireReportCard?: boolean;
  };
  void _m;
  return {
    ...DEFAULT_SETTINGS,
    ...(saved.requireMonthlyCheckin === undefined && legacyReport !== undefined ? { requireMonthlyCheckin: legacyReport } : {}),
    ...saved,
    points: { ...DEFAULT_SETTINGS.points, ...(saved.points ?? {}) },
    clock: { ...DEFAULT_SETTINGS.clock, ...(saved.clock ?? {}) },
  };
}

export async function saveSettings(value: ProgramSettings) {
  await db
    .insert(setting)
    .values({ key: "program", value })
    .onConflictDoUpdate({ target: setting.key, set: { value, updatedAt: new Date() } });
}
