import "server-only";
import { and, count, eq, gte, inArray, isNotNull, isNull, lt, max, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  account,
  attendanceCheckin,
  badgeClaim,
  clockSession,
  helpRequest,
  idea,
  postReport,
  profile,
  reminderLog,
  reportCard,
  schoolCheckin,
  user,
  type ReminderKind,
} from "@/db/schema";
import { AdminDigest, type DigestItem } from "@/emails/admin-digest";
import { StudentNudge, type NudgeItem } from "@/emails/student-nudge";
import { MonthlyCheckinEmail, type MonthlyCheckinEmailProps, type MonthlyItem } from "@/emails/monthly-checkin";
import { getEligibilityMap, type Eligibility } from "@/lib/eligibility";
import { sendTemplateBatch, type TemplateMessage } from "@/lib/email";
import { appUrl } from "@/lib/env";
import { addDaysIso, monthLabel, prettyDate, shiftMonth, zonedToday } from "@/lib/dates";
import { dueDateFor, prettyDue, requiredMonth, shortMonth } from "@/lib/monthly";
import { getActivationLink } from "@/lib/invites";
import { getSettings } from "@/lib/settings";

/** Nobody gets the same kind of reminder more often than this (unless staff force it). */
export const REMINDER_COOLDOWN_DAYS = 3;
/** A student with no visit for this many days gets a "we miss you" nudge. */
const INACTIVE_DAYS = 7;
/** The email shows at most this many to-dos; the rest become "+N more". */
const MAX_TODOS = 4;

export type StudentReminder = {
  userId: string;
  name: string;
  email: string;
  firstName: string;
  todos: NudgeItem[];
  clock: NudgeItem[];
  progress: { done: number; total: number };
};

const abs = (href: string) => (href.startsWith("http") ? href : `${appUrl()}${href}`);
const first = (name: string, preferred?: string | null) => preferred?.trim() || name.split(" ")[0];

/** Users who have set a password (an invited account has none until it's activated). */
async function activatedUserIds(userIds: string[]) {
  if (!userIds.length) return new Set<string>();
  const rows = await db
    .select({ userId: account.userId })
    .from(account)
    .where(and(inArray(account.userId, userIds), eq(account.providerId, "credential"), isNotNull(account.password)));
  return new Set(rows.map((r) => r.userId));
}

/**
 * What each active student still needs to do. Students with nothing to do are left out.
 * `withLinks: false` skips creating activation links (used for on-screen previews).
 */
export async function buildStudentReminders({ withLinks = true } = {}): Promise<StudentReminder[]> {
  const settings = await getSettings();
  const students = await db
    .select({ id: user.id, name: user.name, email: user.email, p: profile })
    .from(user)
    .leftJoin(profile, eq(profile.userId, user.id))
    .where(and(eq(user.role, "student"), or(isNull(user.banned), eq(user.banned, false))));
  if (!students.length) return [];
  const ids = students.map((s) => s.id);
  const today = zonedToday().iso;
  const weekAgo = addDaysIso(today, -INACTIVE_DAYS);

  const [activated, eligibility, staleRows, lastVisits] = await Promise.all([
    activatedUserIds(ids),
    getEligibilityMap(ids),
    // Forgotten clock-outs from the past week (older ones were covered by earlier emails).
    db
      .select({ userId: clockSession.userId, day: clockSession.day })
      .from(clockSession)
      .where(and(inArray(clockSession.userId, ids), isNull(clockSession.clockOutAt), lt(clockSession.day, today), gte(clockSession.day, weekAgo))),
    db
      .select({ userId: clockSession.userId, last: max(clockSession.day) })
      .from(clockSession)
      .where(inArray(clockSession.userId, ids))
      .groupBy(clockSession.userId),
  ]);
  const clockReady = settings.clock.enabled && settings.clock.lat != null && settings.clock.lng != null;

  const out: StudentReminder[] = [];
  for (const s of students) {
    const firstName = first(s.name, s.p?.preferredName);
    const todos: NudgeItem[] = [];
    const clock: NudgeItem[] = [];
    let done = 0;
    let total = 0;

    if (!activated.has(s.id)) {
      // Can't sign in yet, so the only useful step is activating the account.
      const href = withLinks ? await getActivationLink(s.id) : `${appUrl()}/invite/…`;
      todos.push({ key: "activate", emoji: "🔑", title: "Activate your account", detail: "Set your password. It takes 2 minutes.", href });
      out.push({ userId: s.id, name: s.name, email: s.email, firstName, todos, clock, progress: { done: 0, total: 1 } });
      continue;
    }

    total++;
    if (s.p?.onboardedAt) done++;
    else todos.push({ key: "welcome", emoji: "👋", title: "Finish your welcome setup", detail: "Your school, grade and birthday.", href: abs("/welcome") });

    const elig = eligibility.get(s.id);
    // The three monthly items (attendance, report card, GPA) are one upload, so they become one to-do.
    let monthlyTodo = false;
    for (const c of elig?.checks ?? []) {
      total++;
      // "pending" means staff are reviewing it: nothing for the student to do.
      if (c.state === "done" || c.state === "pending") {
        done++;
        continue;
      }
      if (c.group === "monthly") {
        if (c.state === "failed")
          todos.push({ key: "grades", emoji: "📚", title: "Let's get your grades up", detail: "Book a tutoring session in the Help Center.", href: abs("/help") });
        else if (!monthlyTodo) {
          monthlyTodo = true;
          const p = elig?.period;
          const month = p ? p.label.replace(/ check-in$/, "").split(" ")[0] : "your";
          todos.push({
            key: "monthly",
            emoji: "📅",
            title: "Send your monthly school check-in",
            detail: c.hint.startsWith("Staff")
              ? c.hint
              : `Upload your ${month} attendance, report card & GPA${p ? ` (${p.due[0].toLowerCase()}${p.due.slice(1)})` : ""}.`,
            href: abs("/school?add=monthly"),
          });
        }
      } else if (c.key === "counselor") {
        todos.push({ key: "counselor", emoji: "🧑‍🏫", title: "Add your guidance counselor", detail: "Their name and email.", href: abs(c.href) });
      }
    }

    const missing = [
      !s.p?.avatarKey && "a photo",
      !s.p?.phone && "your phone",
      !(s.p?.guardianName && s.p?.guardianPhone) && "a parent or guardian",
    ].filter(Boolean) as string[];
    total++;
    if (!missing.length) done++;
    else {
      const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}` : missing[0];
      todos.push({ key: "profile", emoji: "✨", title: "Complete your profile", detail: `Add ${list}.`, href: abs("/me/profile") });
    }

    const stale = staleRows.filter((r) => r.userId === s.id).map((r) => r.day).sort();
    if (stale.length) {
      const days = stale.map((d) => prettyDate(d, "EEE, MMM d"));
      const label = days.length > 2 ? `${days.slice(0, 2).join(", ")} and ${days.length - 2} more` : days.join(" and ");
      clock.push({
        key: "clock_out",
        emoji: "⏰",
        title: `You forgot to clock out on ${label}`,
        detail: "Staff will fix your hours. Tap Clock out when you leave next time.",
        href: abs("/clock"),
      });
    }
    const last = lastVisits.find((v) => v.userId === s.id)?.last ?? null;
    const settledIn = s.p?.onboardedAt && s.p.onboardedAt.getTime() < Date.now() - INACTIVE_DAYS * 86_400_000;
    if (clockReady && settledIn && (!last || last <= weekAgo)) {
      clock.push({
        key: "inactive",
        emoji: "📍",
        title: last ? `We haven't seen you since ${prettyDate(last, "EEE, MMM d")}` : "You haven't clocked in yet",
        detail: `Clock in when you get to ${settings.clock.siteName}. We miss you!`,
        href: abs("/clock"),
      });
    }

    if (todos.length || clock.length) {
      out.push({ userId: s.id, name: s.name, email: s.email, firstName, todos, clock, progress: { done, total } });
    }
  }
  return out;
}

/** Everything waiting for staff, with links into the admin console. Zero counts are left out. */
export async function buildAdminDigest(): Promise<DigestItem[]> {
  const n = (rows: { n: number }[]) => Number(rows[0]?.n ?? 0);
  const today = zonedToday().iso;
  const students = await db
    .select({ id: user.id, onboardedAt: profile.onboardedAt })
    .from(user)
    .leftJoin(profile, eq(profile.userId, user.id))
    .where(and(eq(user.role, "student"), or(isNull(user.banned), eq(user.banned, false))));
  const [monthly, cards, checkins, claims, help, ideas, reports, stale, activated] = await Promise.all([
    db.select({ n: count() }).from(schoolCheckin).where(eq(schoolCheckin.status, "pending")),
    db.select({ n: count() }).from(reportCard).where(eq(reportCard.status, "pending")),
    db.select({ n: count() }).from(attendanceCheckin).where(eq(attendanceCheckin.status, "pending")),
    db.select({ n: count() }).from(badgeClaim).where(eq(badgeClaim.status, "pending")),
    db.select({ n: count() }).from(helpRequest).where(eq(helpRequest.status, "open")),
    db.select({ n: count() }).from(idea).where(eq(idea.status, "new")),
    db.select({ n: count() }).from(postReport).where(eq(postReport.status, "open")),
    db.select({ n: count() }).from(clockSession).where(and(isNull(clockSession.clockOutAt), lt(clockSession.day, today))),
    activatedUserIds(students.map((s) => s.id)),
  ]);
  const notSetUp = students.filter((s) => !activated.has(s.id) || !s.onboardedAt).length;
  const items: DigestItem[] = [
    { key: "monthly", emoji: "📅", label: "Monthly school check-ins to review", count: n(monthly), href: abs("/admin/reviews?tab=monthly") },
    { key: "cards", emoji: "📄", label: "Older report cards to review", count: n(cards), href: abs("/admin/reviews?tab=cards") },
    { key: "checkins", emoji: "🏫", label: "Older weekly check-ins to verify", count: n(checkins), href: abs("/admin/reviews?tab=checkins") },
    { key: "claims", emoji: "🏅", label: "Badge claims", count: n(claims), href: abs("/admin/reviews?tab=claims") },
    { key: "help", emoji: "🙋", label: "Open help requests", count: n(help), href: abs("/admin/sessions") },
    { key: "clock", emoji: "⏰", label: "Missed clock-outs to fix", count: n(stale), href: abs("/admin/clock") },
    { key: "reports", emoji: "🚩", label: "Reported feed posts", count: n(reports), href: abs("/admin/feed") },
    { key: "ideas", emoji: "💡", label: "New ideas", count: n(ideas), href: abs("/admin/ideas") },
    { key: "setup", emoji: "👋", label: "Students not set up yet", count: notSetUp, href: abs("/admin/users") },
  ];
  return items.filter((i) => i.count > 0);
}

export async function getAdminRecipients() {
  return db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(and(eq(user.role, "admin"), or(isNull(user.banned), eq(user.banned, false))));
}

/** User ids that already got this kind of reminder within the cooldown. */
async function recentlyReminded(kind: ReminderKind) {
  const since = new Date(Date.now() - REMINDER_COOLDOWN_DAYS * 86_400_000);
  const rows = await db
    .select({ userId: reminderLog.userId })
    .from(reminderLog)
    .where(and(eq(reminderLog.kind, kind), gte(reminderLog.sentAt, since)));
  return new Set(rows.map((r) => r.userId));
}

export function studentNudgeMessage(r: StudentReminder): TemplateMessage {
  const steps = r.todos.length;
  const subject = r.todos.some((t) => t.key === "activate")
    ? `${r.firstName}, your IGNITE account is waiting 🔑`
    : steps
      ? `${r.firstName}, ${steps === 1 ? "1 quick thing" : `${steps} quick things`} to finish 🔥`
      : `${r.firstName}, a quick clock-in reminder ⏰`;
  return {
    to: r.email,
    subject,
    element: StudentNudge({
      appUrl: appUrl(),
      firstName: r.firstName,
      todos: r.todos.slice(0, MAX_TODOS),
      moreCount: Math.max(0, r.todos.length - MAX_TODOS),
      clock: r.clock,
      progress: r.progress,
    }),
  };
}

export function adminDigestMessage(to: { name: string; email: string }, items: DigestItem[]): TemplateMessage {
  const total = items.reduce((a, i) => a + i.count, 0);
  return {
    to: to.email,
    subject: `${total} ${total === 1 ? "thing is" : "things are"} waiting for you in IGNITE`,
    element: AdminDigest({ appUrl: appUrl(), firstName: first(to.name), items }),
  };
}

export type SendSummary = {
  students: number;
  admins: number;
  skippedRecent: number;
  /** Emails Resend rejected (not logged, so the next send retries them). */
  failed: number;
  error: string | null;
  dev: boolean;
};

/** Builds and sends both reminder emails, and logs who got what. */
export async function sendReminders({ force = false } = {}): Promise<SendSummary> {
  const [students, digest, admins, recentStudents, recentAdmins] = await Promise.all([
    buildStudentReminders(),
    buildAdminDigest(),
    getAdminRecipients(),
    force ? new Set<string>() : recentlyReminded("student_nudge"),
    force ? new Set<string>() : recentlyReminded("admin_digest"),
  ]);
  const studentsToSend = students.filter((s) => !recentStudents.has(s.userId));
  const adminsToSend = digest.length ? admins.filter((a) => !recentAdmins.has(a.id)) : [];
  const skippedRecent = students.length - studentsToSend.length + (digest.length ? admins.length - adminsToSend.length : 0);

  const res = await sendTemplateBatch([
    ...studentsToSend.map(studentNudgeMessage),
    ...adminsToSend.map((a) => adminDigestMessage(a, digest)),
  ]);
  const accepted = new Set(res.accepted);
  const logs = [
    ...studentsToSend
      .filter((s) => accepted.has(s.email))
      .map((s) => ({ userId: s.userId, kind: "student_nudge" as const, items: [...s.todos, ...s.clock].map((t) => t.key) })),
    ...adminsToSend
      .filter((a) => accepted.has(a.email))
      .map((a) => ({ userId: a.id, kind: "admin_digest" as const, items: digest.map((d) => d.key) })),
  ];
  if (logs.length) await db.insert(reminderLog).values(logs);
  return {
    students: logs.filter((l) => l.kind === "student_nudge").length,
    admins: logs.filter((l) => l.kind === "admin_digest").length,
    skippedRecent,
    failed: res.failed.length,
    error: res.error,
    dev: res.dev,
  };
}

/** Recent sends for the admin page, grouped by the minute they went out. */
export async function getRecentReminderSends(limit = 8) {
  const minute = sql`date_trunc('minute', ${reminderLog.sentAt})`;
  return db
    .select({
      sentAt: sql<Date>`${minute}`.mapWith((v: string | Date) => new Date(v)),
      students: sql<number>`count(*) filter (where ${reminderLog.kind} = 'student_nudge')`.mapWith(Number),
      admins: sql<number>`count(*) filter (where ${reminderLog.kind} = 'admin_digest')`.mapWith(Number),
    })
    .from(reminderLog)
    .groupBy(minute)
    .orderBy(sql`${minute} desc`)
    .limit(limit);
}

/** Example content for previews and test sends when nobody currently needs a reminder. */
export const SAMPLE_STUDENT_REMINDER = (): StudentReminder => ({
  userId: "sample",
  name: "Sample Student",
  email: "sample@example.com",
  firstName: "Jordan",
  progress: { done: 2, total: 5 },
  todos: [
    {
      key: "monthly",
      emoji: "📅",
      title: "Send your monthly school check-in",
      detail: "Upload your November attendance, grades & GPA (was due Mon, Dec 7).",
      href: abs("/school?add=monthly"),
    },
    { key: "counselor", emoji: "🧑‍🏫", title: "Add your guidance counselor", detail: "Their name and email.", href: abs("/me/profile") },
    { key: "profile", emoji: "✨", title: "Complete your profile", detail: "Add a photo and a parent or guardian.", href: abs("/me/profile") },
  ],
  clock: [
    {
      key: "clock_out",
      emoji: "⏰",
      title: "You forgot to clock out on Tue, Dec 9",
      detail: "Staff will fix your hours. Tap Clock out when you leave next time.",
      href: abs("/clock"),
    },
  ],
});

export const SAMPLE_DIGEST = (): DigestItem[] => [
  { key: "monthly", emoji: "📅", label: "Monthly school check-ins to review", count: 6, href: abs("/admin/reviews?tab=monthly") },
  { key: "clock", emoji: "⏰", label: "Missed clock-outs to fix", count: 3, href: abs("/admin/clock") },
];

/* ───────────────────────── Monthly school check-in announcement ───────────────────────── */

export type MonthlyCheckinRecipient = { userId: string; email: string; firstName: string; props: Omit<MonthlyCheckinEmailProps, "appUrl"> };

const ITEM_EMOJI: Record<string, string> = { attendance: "📅", report: "📚", gpa: "🏅", counselor: "🧑‍🏫" };

function monthlyProps(firstName: string, elig: Eligibility): Omit<MonthlyCheckinEmailProps, "appUrl"> | null {
  const p = elig.period;
  if (!p) return null;
  const items: MonthlyItem[] = elig.checks
    .filter((c) => c.group === "monthly" || (c.key === "counselor" && c.state !== "done"))
    .map((c) => ({ key: c.key, emoji: ITEM_EMOJI[c.key] ?? "•", label: c.label, hint: c.hint, state: c.state, href: abs(c.href) }));
  return {
    firstName,
    monthName: shortMonth(p.month),
    periodLabel: p.label,
    due: p.due,
    overdue: p.overdue,
    items,
    calendar: [0, 1, 2, 3].map((i) => {
      const m = shiftMonth(p.month, i);
      return { month: shortMonth(m).slice(0, 3), due: prettyDate(dueDateFor(m), "MMM d") };
    }),
  };
}

/**
 * Students who need to act on their monthly school check-in: active, activated (they can sign in),
 * in school (GED / out-of-school students are exempt) and with an attendance, report card or GPA
 * item still to do. Students whose check-in is approved or in review are left out.
 */
export async function buildMonthlyCheckinEmails(): Promise<MonthlyCheckinRecipient[]> {
  const students = await db
    .select({ id: user.id, name: user.name, email: user.email, preferredName: profile.preferredName })
    .from(user)
    .innerJoin(profile, eq(profile.userId, user.id))
    .where(and(eq(user.role, "student"), or(isNull(user.banned), eq(user.banned, false)), eq(profile.schoolStatus, "in_school")));
  if (!students.length) return [];
  const ids = students.map((s) => s.id);
  const [activated, eligibility] = await Promise.all([activatedUserIds(ids), getEligibilityMap(ids)]);
  const out: MonthlyCheckinRecipient[] = [];
  for (const s of students) {
    const e = eligibility.get(s.id);
    if (!activated.has(s.id) || !e) continue;
    if (!e.checks.some((c) => c.group === "monthly" && (c.state === "missing" || c.state === "failed"))) continue;
    const firstName = first(s.name, s.preferredName);
    const props = monthlyProps(firstName, e);
    if (props) out.push({ userId: s.id, email: s.email, firstName, props });
  }
  return out;
}

export function monthlyCheckinMessage(r: { email: string; firstName: string; props: Omit<MonthlyCheckinEmailProps, "appUrl"> }): TemplateMessage {
  return {
    to: r.email,
    subject: r.props.overdue
      ? `${r.firstName}, your ${r.props.monthName} school check-in is due 📅 (+ meet IGNITE AI ✨)`
      : `${r.firstName}, school check-ins are now monthly 📅 (+ meet IGNITE AI ✨)`,
    element: MonthlyCheckinEmail({ appUrl: appUrl(), ...r.props }),
  };
}

/** Example for previews and tests when nobody currently needs the email. */
export function sampleMonthlyCheckin(firstName = "Jordan"): Omit<MonthlyCheckinEmailProps, "appUrl"> {
  const today = zonedToday().iso;
  const month = requiredMonth(today);
  const name = shortMonth(month);
  return {
    firstName,
    monthName: name,
    periodLabel: `${monthLabel(month)} check-in`,
    due: `Was due ${prettyDue(month)}`,
    overdue: true,
    items: [
      { key: "attendance", emoji: "📅", label: "Attendance & tardies", hint: `Upload your ${name} attendance & tardies screenshot.`, state: "missing", href: abs("/school?add=monthly&step=attendance") },
      { key: "report", emoji: "📚", label: "Report card / grades", hint: `Upload your ${name} grades for every class.`, state: "missing", href: abs("/school?add=monthly&step=grades") },
      { key: "gpa", emoji: "🏅", label: "GPA", hint: `Upload your ${name} GPA screenshot.`, state: "missing", href: abs("/school?add=monthly&step=gpa") },
    ],
    calendar: [0, 1, 2, 3].map((i) => {
      const m = shiftMonth(month, i);
      return { month: shortMonth(m).slice(0, 3), due: prettyDate(dueDateFor(m), "MMM d") };
    }),
  };
}

/** Sends the monthly check-in email to everyone who needs it, skipping anyone who got it in the last 3 days. */
export async function sendMonthlyCheckinEmails({ force = false } = {}) {
  const [list, recent] = await Promise.all([buildMonthlyCheckinEmails(), force ? new Set<string>() : recentlyReminded("monthly_checkin")]);
  const toSend = list.filter((r) => !recent.has(r.userId));
  const res = await sendTemplateBatch(toSend.map(monthlyCheckinMessage));
  const accepted = new Set(res.accepted);
  const logs = toSend.filter((r) => accepted.has(r.email)).map((r) => ({ userId: r.userId, kind: "monthly_checkin" as const, items: ["monthly"] }));
  if (logs.length && !res.dev) await db.insert(reminderLog).values(logs);
  return { sent: logs.length || (res.dev ? res.accepted.length : 0), skippedRecent: list.length - toSend.length, failed: res.failed.length, error: res.error, dev: res.dev };
}
