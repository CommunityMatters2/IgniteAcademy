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
export type Check = { key: string; label: string; state: CheckState; hint: string; href: string; adminHref: string; adminHint: string };
export type Eligibility = { status: EligibilityStatus; checks: Check[]; overridden: boolean; note: string | null };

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

/** The monthly school check-in requirement, judged on the latest month whose due date has passed. */
function monthlyCheck(i: Inputs, s: ProgramSettings): Check {
  const byMonth = new Map(i.checkins.map((c) => [c.month, c]));
  const required = requiredMonth(i.today);
  const upcoming = dueMonth(i.today);
  const base = { key: "monthly", label: "Monthly school check-in", href: "/school?add=monthly", adminHref: "#school-records" };

  // Nothing overdue yet (the program's first required month hasn't come due).
  if (required < s.monthlyStartMonth) {
    const first = upcoming >= s.monthlyStartMonth ? upcoming : s.monthlyStartMonth;
    const c = byMonth.get(first);
    if (c?.status === "pending")
      return { ...base, state: "pending", hint: `${shortMonth(first)} check-in sent — staff are reviewing it.`, adminHref: "/admin/reviews?tab=monthly", adminHint: `${monthLabel(first)} check-in waiting for review.` };
    const hint = c?.status === "approved" ? `${shortMonth(first)} check-in approved. Great work!` : `First check-in: ${monthLabel(first)}, due ${prettyDue(first)}.`;
    return { ...base, state: "done", hint, adminHint: c?.status === "approved" ? `${monthLabel(first)} approved.` : `Not due yet — first check-in (${monthLabel(first)}) is due ${prettyDue(first)}.` };
  }

  const c = byMonth.get(required);
  const label = monthLabel(required);
  const next = upcoming !== required && !byMonth.has(upcoming) ? ` Next: ${shortMonth(upcoming)} check-in due ${prettyDue(upcoming)}.` : "";
  if (c?.status === "approved" && c.allPassing === false)
    return {
      ...base,
      state: "failed",
      hint: `Your ${shortMonth(required)} grades show a class not passing. Let's get you tutoring support.`,
      adminHint: `${label} check-in approved, but not all classes are passing.`,
    };
  if (c?.status === "approved")
    return { ...base, state: "done", hint: `${shortMonth(required)} check-in approved. Great work!${next}`, adminHint: `${label} check-in approved.` };
  if (c?.status === "pending")
    return {
      ...base,
      state: "pending",
      hint: `${shortMonth(required)} check-in sent — staff are reviewing it.`,
      adminHref: "/admin/reviews?tab=monthly",
      adminHint: `${label} check-in waiting for review — open the review queue.`,
    };
  if (c?.status === "rejected")
    return {
      ...base,
      state: "missing",
      hint: `Your ${shortMonth(required)} check-in needs a fix — check the note from staff.`,
      adminHint: `${label} check-in sent back — waiting for the student to resubmit.`,
    };
  return {
    ...base,
    state: "missing",
    hint: `Upload your ${shortMonth(required)} attendance, grades & GPA (was due ${prettyDue(required)}).`,
    adminHint: `No ${label} check-in yet (was due ${prettyDue(required)}).`,
  };
}

export function evaluate(i: Inputs, s: ProgramSettings): Eligibility {
  const checks: Check[] = [];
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
    if (s.requireMonthlyCheckin) checks.push(monthlyCheck(i, s));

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
    return { status: override, checks, overridden: true, note: i.profile?.eligibilityNote ?? null };
  }
  let status: EligibilityStatus = "eligible";
  if (checks.some((c) => c.state === "failed")) status = "on_hold";
  else if (checks.some((c) => c.state !== "done")) status = "needs_action";
  return { status, checks, overridden: false, note: null };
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
