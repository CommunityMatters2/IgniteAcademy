import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { profile, schoolCheckin, type SchoolStatus } from "@/db/schema";
import { zonedToday } from "@/lib/dates";
import { dueMonth, monthLabel, prettyDue, requiredMonth, shortMonth } from "@/lib/monthly";
import { getSettings, type ProgramSettings } from "@/lib/settings";

export type EligibilityStatus = "eligible" | "needs_action" | "on_hold";
export type CheckState = "done" | "pending" | "missing" | "failed";
/** `href` is the student's page; `adminHref` is where staff go to act on it. */
export type Check = {
  key: string;
  label: string;
  state: CheckState;
  hint: string;
  href: string;
  adminHref: string;
  adminHint: string;
  /** "monthly" items belong to this month's school check-in and reset every month. */
  group?: "monthly";
};
/** The month the school check-in items are about, for the card header. */
export type MonthlyPeriod = { month: string; label: string; due: string; overdue: boolean };
export type Eligibility = { status: EligibilityStatus; checks: Check[]; overridden: boolean; note: string | null; period?: MonthlyPeriod };

export const SCHOOL_STATUS_LABEL: Record<SchoolStatus, string> = {
  in_school: "In school",
  ged: "GED program",
  out_of_school: "Out of school",
};

type CheckinRow = { month: string; status: string; allPassing: boolean | null };

type Inputs = {
  profile:
    | {
        counselorEmail: string | null;
        counselorName: string | null;
        eligibilityOverride: string | null;
        eligibilityNote: string | null;
        schoolStatus: SchoolStatus | null;
      }
    | undefined;
  /** This student's monthly check-ins for (at least) the required and due months. */
  checkins: CheckinRow[];
  today: string;
};

/** The three uploads in each month's school check-in. They're sent together, so they share a review status. */
const MONTHLY_PARTS = [
  { key: "attendance", step: "attendance", label: "Attendance & tardies", what: "attendance & tardies screenshot" },
  { key: "report", step: "grades", label: "Report card / grades", what: "grades for every class" },
  { key: "gpa", step: "gpa", label: "GPA", what: "GPA screenshot" },
] as const;
export const MONTHLY_KEYS: string[] = MONTHLY_PARTS.map((p) => p.key);

/**
 * The monthly school check-in, shown as three items (attendance, report card, GPA) that reset every month.
 * Judged on the latest month whose due date has passed; before the first required month, nothing is due.
 */
function monthlyChecks(i: Inputs, s: ProgramSettings): { checks: Check[]; period: MonthlyPeriod } {
  const byMonth = new Map(i.checkins.map((c) => [c.month, c]));
  const required = requiredMonth(i.today);
  const upcoming = dueMonth(i.today);
  const notStarted = required < s.monthlyStartMonth;
  const month = notStarted ? (upcoming >= s.monthlyStartMonth ? upcoming : s.monthlyStartMonth) : required;
  const c = byMonth.get(month);
  const name = shortMonth(month);
  const label = monthLabel(month);
  const overdue = !notStarted && !c;
  const period: MonthlyPeriod = {
    month,
    label: `${label} check-in`,
    due: notStarted || c ? `Due ${prettyDue(month)}` : `Was due ${prettyDue(month)}`,
    overdue,
  };

  const checks = MONTHLY_PARTS.map((part): Check => {
    const base = {
      key: part.key,
      label: part.label,
      group: "monthly" as const,
      href: `/school?add=monthly&step=${part.step}`,
      adminHref: c?.status === "pending" ? "/admin/reviews?tab=monthly" : "#school-records",
    };
    if (c?.status === "approved" && c.allPassing === false && part.key === "report")
      return {
        ...base,
        state: "failed",
        hint: `A ${name} grade isn't passing yet. Let's get you tutoring support.`,
        adminHint: `${label}: approved, but not all classes are passing.`,
      };
    if (c?.status === "approved") return { ...base, state: "done", hint: `${name} approved ✓`, adminHint: `${label}: approved.` };
    if (c?.status === "pending")
      return { ...base, state: "pending", hint: `${name} sent — staff are reviewing it.`, adminHint: `${label}: waiting for review.` };
    if (c?.status === "rejected")
      return {
        ...base,
        state: "missing",
        hint: `Staff asked for a fix — check their note.`,
        adminHint: `${label}: sent back, waiting for the student to resubmit.`,
      };
    // Nothing due yet: show what's coming without counting it against the student.
    if (notStarted)
      return { ...base, state: "done", hint: `Not due yet — upload your ${name} ${part.what} by ${prettyDue(month)}.`, adminHint: `Not due yet (${label}, due ${prettyDue(month)}).` };
    return {
      ...base,
      state: "missing",
      hint: `Upload your ${name} ${part.what}.`,
      adminHint: `No ${label} upload (was due ${prettyDue(month)}).`,
    };
  });
  return { checks, period };
}

export function evaluate(i: Inputs, s: ProgramSettings): Eligibility {
  const checks: Check[] = [];
  let period: MonthlyPeriod | undefined;
  const schoolStatus = i.profile?.schoolStatus ?? "in_school";

  if (schoolStatus !== "in_school") {
    // GED / out-of-school students have no report card, school attendance or counselor to show.
    checks.push({
      key: "school_exempt",
      label: "School requirements",
      state: "done",
      hint: `Not required — you're marked as ${SCHOOL_STATUS_LABEL[schoolStatus]}.`,
      href: "/school",
      adminHref: "#school-status",
      adminHint: `Not required — marked ${SCHOOL_STATUS_LABEL[schoolStatus]}.`,
    });
  } else {
    if (s.requireMonthlyCheckin) {
      const m = monthlyChecks(i, s);
      checks.push(...m.checks);
      period = m.period;
    }

    if (s.requireCounselor) {
      const ok = Boolean(i.profile?.counselorEmail && i.profile?.counselorName);
      checks.push({
        key: "counselor",
        label: "Guidance counselor",
        state: ok ? "done" : "missing",
        hint: ok ? "Counselor contact on file." : "Add your guidance counselor's name and email.",
        href: "/me/profile",
        adminHref: "#counselor",
        adminHint: ok ? "Counselor contact on file." : "No counselor name/email — you can add it with “Edit info”.",
      });
    }
  }

  const override = i.profile?.eligibilityOverride;
  if (override === "eligible" || override === "on_hold") {
    return { status: override, checks, overridden: true, note: i.profile?.eligibilityNote ?? null, period };
  }
  let status: EligibilityStatus = "eligible";
  if (checks.some((c) => c.state === "failed")) status = "on_hold";
  else if (checks.some((c) => c.state !== "done")) status = "needs_action";
  return { status, checks, overridden: false, note: null, period };
}

/** Months the eligibility check may look at (required, due and the first month). */
function monthsToLoad(today: string, s: ProgramSettings) {
  return [...new Set([requiredMonth(today), dueMonth(today), s.monthlyStartMonth])];
}

async function loadCheckins(userIds: string[], months: string[]) {
  return db
    .select({ userId: schoolCheckin.userId, month: schoolCheckin.month, status: schoolCheckin.status, allPassing: schoolCheckin.allPassing })
    .from(schoolCheckin)
    .where(and(inArray(schoolCheckin.userId, userIds), inArray(schoolCheckin.month, months)));
}

export async function getEligibility(userId: string): Promise<Eligibility> {
  const settings = await getSettings();
  const today = zonedToday().iso;
  const [p, checkins] = await Promise.all([
    db.query.profile.findFirst({ where: eq(profile.userId, userId) }),
    loadCheckins([userId], monthsToLoad(today, settings)),
  ]);
  return evaluate({ profile: p, checkins, today }, settings);
}

/** Bulk evaluation for admin views. */
export async function getEligibilityMap(userIds: string[]) {
  const map = new Map<string, Eligibility>();
  if (!userIds.length) return map;
  const settings = await getSettings();
  const today = zonedToday().iso;
  const [profiles, checkins] = await Promise.all([
    db.select().from(profile).where(inArray(profile.userId, userIds)),
    loadCheckins(userIds, monthsToLoad(today, settings)),
  ]);
  for (const id of userIds) {
    map.set(
      id,
      evaluate(
        {
          profile: profiles.find((p) => p.userId === id),
          checkins: checkins.filter((c) => c.userId === id),
          today,
        },
        settings,
      ),
    );
  }
  return map;
}

export const STATUS_META: Record<EligibilityStatus, { label: string; tone: "green" | "gold" | "red" }> = {
  eligible: { label: "Eligible", tone: "green" },
  needs_action: { label: "Needs action", tone: "gold" },
  on_hold: { label: "On hold", tone: "red" },
};
