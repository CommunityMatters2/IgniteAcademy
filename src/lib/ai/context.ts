import "server-only";
import { and, count, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { helpRequest, profile, tutorSession, user as userTable } from "@/db/schema";
import { getPendingCounts } from "@/lib/admin-data";
import { STATUS_META, getEligibility, getEligibilityMap } from "@/lib/eligibility";
import { currentMonth, monthLabel, prettyDate, zonedDateTime, zonedToday } from "@/lib/dates";
import { getLeaderboard, getUserMonthPoints } from "@/lib/leaderboard";
import { formatHours, getBucksBalance, getServiceGoal, getServiceHours } from "@/lib/bucks";
import { dueDateFor, dueMonth, prettyDue } from "@/lib/monthly";
import { shiftMonth } from "@/lib/dates";
import type { Role } from "@/lib/session";
import { getBadgeCount, getNextSignedUpSession, getOpenForms } from "@/lib/student-data";
import { firstName } from "@/lib/utils";

/**
 * The signed-in person's own status, as plain text for the AI. Students get only their own
 * data (never other students, never grade photos or numbers). Staff get program-wide counts.
 */
export async function personalContext(u: { id: string; name: string; role: Role }): Promise<string> {
  const today = zonedToday();
  const header = `Today is ${prettyDate(today.iso, "EEEE, MMMM d, yyyy")}.`;
  if (u.role === "admin") return `${header}\n${await adminContext(u)}`;
  if (u.role === "tutor") return `${header}\n${await tutorContext(u)}`;
  return `${header}\n${await studentContext(u)}`;
}

async function studentContext(u: { id: string; name: string }) {
  const month = currentMonth();
  const p = await db.query.profile.findFirst({ where: eq(profile.userId, u.id) });
  const [elig, points, board, badges, next, forms, bucks, service, goal] = await Promise.all([
    getEligibility(u.id),
    getUserMonthPoints(u.id, month),
    getLeaderboard(month, 100),
    getBadgeCount(u.id),
    getNextSignedUpSession(u.id),
    getOpenForms(u.id, p?.cohortId ?? null),
    getBucksBalance(u.id),
    getServiceHours(u.id),
    getServiceGoal(u.id),
  ]);
  const rank = board.findIndex((r) => r.userId === u.id);
  const checklist = elig.checks.map((c) => `- ${c.label}: ${c.state} — ${c.hint} (page: ${c.href})`).join("\n");
  // The check-in for last month is due the first Monday of this month; the next one, a month later.
  const due = dueMonth(today());
  const duePassed = today() > dueDateFor(due);
  const nextMonth = shiftMonth(due, 1);
  const monthlyCheck = elig.checks.find((c) => c.key === "monthly");
  const checkinLine = !monthlyCheck
    ? "Monthly school check-ins: not required for this student."
    : `${monthLabel(due)} check-in: due ${prettyDue(due)}${duePassed ? " (that date has passed)" : ""}; status: ${monthlyCheck.state}. The next one covers ${monthLabel(nextMonth)} and is due ${prettyDue(nextMonth)}.`;
  return `# The student you're talking to (their own data only)
Name: ${firstName(u.name, p?.preferredName)}
Eligibility: ${STATUS_META[elig.status].label}${elig.overridden ? " (set by staff)" : ""}
Checklist:
${checklist || "- Nothing required right now."}
${checkinLine}
Points in ${monthLabel(month)}: ${points}${rank >= 0 ? `, rank #${rank + 1}` : ""}. Badges: ${badges}.
CM2 Bucks: ${bucks}. Community service hours approved: ${formatHours(service.approved)}${service.pending ? ` (${formatHours(service.pending)} waiting for staff)` : ""}.${goal.goal != null ? ` Goal: ${formatHours(goal.goal)} hours (${formatHours(Math.max(0, goal.goal - service.approved))} to go).` : " No hours goal set yet."}
Next tutoring session they signed up for: ${next ? `${next.title}, ${zonedDateTime(next.startsAt, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "none"}.
Forms to sign: ${forms.open.length ? forms.open.map((f) => f.title).join(", ") : "none"}.`;
}

function today() {
  return zonedToday().iso;
}

async function adminContext(u: { name: string }) {
  const students = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(and(eq(userTable.role, "student"), sql`${userTable.banned} is not true`));
  const [pending, elig, open, upcoming] = await Promise.all([
    getPendingCounts(),
    getEligibilityMap(students.map((s) => s.id)),
    db.select({ n: count() }).from(helpRequest).where(eq(helpRequest.status, "open")),
    db.select({ n: count() }).from(tutorSession).where(and(gte(tutorSession.startsAt, new Date()), sql`${tutorSession.startsAt} < now() + interval '7 days'`)),
  ]);
  const tally = { eligible: 0, needs_action: 0, on_hold: 0 };
  for (const e of elig.values()) tally[e.status]++;
  return `# The staff member you're talking to: ${firstName(u.name)} (admin)
Program right now (counts only):
- Students: ${students.length} (Eligible ${tally.eligible}, Needs action ${tally.needs_action}, On hold ${tally.on_hold})
- Waiting in the review queue: ${pending.total} (monthly check-ins ${pending.monthly}, badge claims ${pending.claims}${pending.cards ? `, older report cards ${pending.cards}` : ""}${pending.checkins ? `, weekly check-ins ${pending.checkins}` : ""})
- Open help requests: ${open[0]?.n ?? 0}
- Tutoring sessions in the next 7 days: ${upcoming[0]?.n ?? 0}
For details on a specific student, send them to [Students & staff](/admin/users); you don't have individual records.`;
}

async function tutorContext(u: { name: string }) {
  const [open, upcoming] = await Promise.all([
    db.select({ n: count() }).from(helpRequest).where(eq(helpRequest.status, "open")),
    db.select({ n: count() }).from(tutorSession).where(and(gte(tutorSession.startsAt, new Date()), sql`${tutorSession.startsAt} < now() + interval '7 days'`)),
  ]);
  return `# The staff member you're talking to: ${firstName(u.name)} (tutor; Help Center pages only)
- Open help requests: ${open[0]?.n ?? 0}
- Tutoring sessions in the next 7 days: ${upcoming[0]?.n ?? 0}`;
}
