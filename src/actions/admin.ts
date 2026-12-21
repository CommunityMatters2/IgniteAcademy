"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, ne, or, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  announcement,
  attendanceCheckin,
  badge,
  badgeClaim,
  birthdayWish,
  BUCKS_REPEATS,
  bucksSubmission,
  bucksTask,
  type BucksRepeat,
  clockSession,
  cohort,
  counselorVerification,
  form,
  formResponse,
  helpRequest,
  idea,
  profile,
  reportCard,
  scholarOfMonth,
  schoolCheckin,
  schoolCheckinFile,
  SCHOOL_STATUSES,
  serviceEvent,
  serviceHour,
  type SchoolStatus,
  sessionSignup,
  term,
  tutorSession,
  user,
  userBadge,
  type FormField,
} from "@/db/schema";
import { auth } from "@/lib/auth";
import { audit, awardPoints, notify } from "@/lib/activity";
import { sendEmail, sendEmailToMany, sendTemplateBatch, trySendEmail, type TemplateMessage } from "@/lib/email";
import { appUrl } from "@/lib/env";
import { inviteUser, resendInvite } from "@/lib/invites";
import { requireAdmin, requireStaff, type Role } from "@/lib/session";
import { getSettings, saveSettings, type ProgramSettings } from "@/lib/settings";
import { monthLabel, prettyDate, zonedToday, zonedWallToDate } from "@/lib/dates";
import { maybeAwardVisitPoints } from "@/lib/clock";
import { awardBucks, formatHours, getTaskStates, rewardLabel, type BucksTask } from "@/lib/bucks";
import { ImportError, importServiceSheet } from "@/lib/service-import";
import { getEligibility, SCHOOL_STATUS_LABEL } from "@/lib/eligibility";
import { isMonth } from "@/lib/monthly";
import {
  adminDigestMessage,
  buildAdminDigest,
  buildMonthlyCheckinEmails,
  monthlyCheckinMessage,
  sampleMonthlyCheckin,
  sendMonthlyCheckinEmails,
  buildStudentReminders,
  SAMPLE_DIGEST,
  SAMPLE_STUDENT_REMINDER,
  sendReminders,
  studentNudgeMessage,
} from "@/lib/reminders";
import { deleteStoredFile } from "@/lib/storage";
import { normalizeUrl } from "@/lib/forms";
import type { ActionState } from "@/lib/utils";

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");
const opt = (v: FormDataEntryValue | null) => str(v) || null;
const ROLES = ["student", "tutor", "admin"] as const;

async function studentEmail(userId: string) {
  const u = await db.query.user.findFirst({ where: eq(user.id, userId) });
  return u ? { email: u.email, first: u.name.split(" ")[0], name: u.name } : null;
}

/* ───────────────────────── Users ───────────────────────── */

export async function inviteUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const parsed = z
    .object({
      name: z.string().trim().min(2, "Enter their full name."),
      email: z.string().trim().email("Enter a valid email."),
      role: z.enum(ROLES),
    })
    .safeParse({ name: fd.get("name"), email: fd.get("email"), role: fd.get("role") || "student" });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const res = await inviteUser({ ...parsed.data, cohortId: opt(fd.get("cohortId")), createdBy: me.id });
  if (!res.ok) return { error: res.error };
  await audit(me.id, "user.invite", { type: "user", id: res.userId }, { email: parsed.data.email, role: parsed.data.role });
  revalidatePath("/admin/users");
  return {
    ok: true,
    message: res.emailed ? `Invite emailed to ${parsed.data.email}.` : `Account created. Email not delivered — share this link: ${res.link}`,
  };
}

export async function bulkInviteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const lines = str(fd.get("csv"))
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => !/^name\s*,\s*email/i.test(l));
  if (!lines.length) return { error: "Paste at least one line: Full Name, email" };
  if (lines.length > 200) return { error: "Max 200 at a time." };
  const cohortId = opt(fd.get("cohortId"));
  let ok = 0;
  const problems: string[] = [];
  for (const line of lines) {
    const [name, email] = line.split(/[,\t;]/).map((s) => s?.trim());
    if (!name || !email || !z.string().email().safeParse(email).success) {
      problems.push(`“${line}” (format)`);
      continue;
    }
    const res = await inviteUser({ name, email, role: "student", cohortId, createdBy: me.id });
    if (res.ok) ok++;
    else problems.push(`${email} (${res.error})`);
  }
  await audit(me.id, "user.bulk_invite", undefined, { count: ok });
  revalidatePath("/admin/users");
  if (problems.length) return { ok: ok > 0, error: `Invited ${ok}. Skipped: ${problems.slice(0, 5).join("; ")}${problems.length > 5 ? "…" : ""}` };
  return { ok: true, message: `Invited ${ok} student${ok === 1 ? "" : "s"}. 🎉` };
}

export async function resendInviteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  const res = await resendInvite(userId, me.id);
  if (!res.ok) return { error: res.error };
  await audit(me.id, "user.reinvite", { type: "user", id: userId });
  return { ok: true, message: res.emailed ? "New invite sent." : `Email not delivered — share this link: ${res.link}` };
}

export async function sendResetAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const target = await studentEmail(str(fd.get("userId")));
  if (!target) return { error: "User not found." };
  await auth.api.requestPasswordReset({ body: { email: target.email }, headers: await headers() });
  await audit(me.id, "user.password_reset_sent", { type: "user", id: str(fd.get("userId")) });
  return { ok: true, message: `Reset link sent to ${target.email}.` };
}

export async function updateUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  const role = str(fd.get("role")) as Role;
  if (!ROLES.includes(role)) return { error: "Invalid role." };
  if (userId === me.id && role !== "admin") return { error: "You can't remove your own admin role." };
  const name = str(fd.get("name"));
  await db
    .update(user)
    .set({ role, ...(name.length >= 2 ? { name } : {}), updatedAt: new Date() })
    .where(eq(user.id, userId));
  await db
    .insert(profile)
    .values({ userId })
    .onConflictDoNothing();
  await db
    .update(profile)
    .set({ cohortId: opt(fd.get("cohortId")), updatedAt: new Date() })
    .where(eq(profile.userId, userId));
  await audit(me.id, "user.update", { type: "user", id: userId }, { role });
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Saved." };
}

const looseEmail = z.string().trim().email();

/** Staff edit of a student's contact & school info (everything the student fills in on their profile). */
export async function updateStudentInfoAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  const u = await db.query.user.findFirst({ where: eq(user.id, userId) });
  if (!u) return { error: "User not found." };

  const name = str(fd.get("name"));
  if (name.length < 2) return { error: "Enter their full name." };
  const email = str(fd.get("email")).toLowerCase();
  if (!looseEmail.safeParse(email).success) return { error: "Enter a valid login email." };
  if (email !== u.email.toLowerCase()) {
    const taken = await db.query.user.findFirst({ where: eq(user.email, email) });
    if (taken) return { error: `${email} is already used by ${taken.name}.` };
  }
  for (const k of ["guardianEmail", "counselorEmail"] as const) {
    const v = str(fd.get(k));
    if (v && !looseEmail.safeParse(v).success) return { error: `${k === "guardianEmail" ? "Guardian" : "Counselor"} email looks off.` };
  }
  const birthday = str(fd.get("birthday"));
  if (birthday && (!/^\d{4}-\d{2}-\d{2}$/.test(birthday) || birthday >= zonedToday().iso || birthday < "1990-01-01"))
    return { error: "Check the birthday." };

  const fields = {
    preferredName: opt(fd.get("preferredName")),
    birthday: birthday || null,
    phone: opt(fd.get("phone")),
    school: opt(fd.get("school")),
    gradeLevel: opt(fd.get("gradeLevel")),
    guardianName: opt(fd.get("guardianName")),
    guardianPhone: opt(fd.get("guardianPhone")),
    guardianEmail: opt(fd.get("guardianEmail")),
    counselorName: opt(fd.get("counselorName")),
    counselorEmail: opt(fd.get("counselorEmail")),
    counselorPhone: opt(fd.get("counselorPhone")),
    tshirtSize: opt(fd.get("tshirtSize")),
  };
  for (const [k, v] of Object.entries(fields)) if (v && v.length > 120) return { error: `${k} is too long.` };

  await db
    .update(user)
    .set({ name, email, ...(email !== u.email.toLowerCase() ? { emailVerified: false } : {}), updatedAt: new Date() })
    .where(eq(user.id, userId));
  await db
    .insert(profile)
    .values({ userId, ...fields })
    .onConflictDoUpdate({ target: profile.userId, set: { ...fields, updatedAt: new Date() } });
  await audit(me.id, "user.edit_info", { type: "user", id: userId }, {
    ...(email !== u.email.toLowerCase() ? { emailFrom: u.email, emailTo: email } : {}),
    ...(name !== u.name ? { nameFrom: u.name, nameTo: name } : {}),
  });
  revalidatePath("/admin", "layout");
  return {
    ok: true,
    message: email !== u.email.toLowerCase() ? `Saved. They now sign in with ${email}.` : "Student info saved.",
  };
}

/**
 * Program status (separate from pausing the account):
 *  - hold:    mark not eligible, with a reason the student sees. They can still log in.
 *  - release: take off hold and mark eligible, even if a requirement is missing.
 *  - auto:    let the app decide again from monthly school check-ins and counselor info.
 */
export async function setEligibilityAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  const mode = str(fd.get("mode"));
  const note = opt(fd.get("note"))?.slice(0, 300) ?? null;
  if (!["hold", "release", "auto"].includes(mode)) return { error: "Pick an option." };
  if (mode === "hold" && !note) return { error: "Add a reason so the student knows what to fix." };
  await db.insert(profile).values({ userId }).onConflictDoNothing();
  await db
    .update(profile)
    .set({
      eligibilityOverride: mode === "hold" ? "on_hold" : mode === "release" ? "eligible" : null,
      eligibilityNote: mode === "auto" ? null : note,
      updatedAt: new Date(),
    })
    .where(eq(profile.userId, userId));
  if (mode === "hold") await notify(userId, "Your IGNITE status is on hold", note ?? undefined, "/home");
  if (mode === "release") await notify(userId, "You're off hold 🎉", note ?? "Welcome back — keep it up!", "/home");
  await audit(me.id, `eligibility.${mode}`, { type: "user", id: userId }, { note });
  revalidatePath("/admin", "layout");
  return {
    ok: true,
    message: mode === "hold" ? "Put on hold. Student notified." : mode === "release" ? "Taken off hold. Student notified." : "Back to automatic status.",
  };
}

/**
 * GED / out-of-school students have no report card or school attendance, so they skip every
 * school requirement (monthly check-in and counselor). Staff set this; students can't.
 */
export async function setSchoolStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  const status = str(fd.get("schoolStatus")) as SchoolStatus;
  if (!SCHOOL_STATUSES.includes(status)) return { error: "Pick a school status." };
  const u = await db.query.user.findFirst({ where: eq(user.id, userId) });
  if (!u) return { error: "User not found." };
  const before = await db.query.profile.findFirst({ where: eq(profile.userId, userId) });
  if ((before?.schoolStatus ?? "in_school") === status) return { ok: true, message: "No change." };
  await db
    .insert(profile)
    .values({ userId, schoolStatus: status })
    .onConflictDoUpdate({ target: profile.userId, set: { schoolStatus: status, updatedAt: new Date() } });
  await audit(me.id, "user.school_status", { type: "user", id: userId }, { from: before?.schoolStatus ?? "in_school", to: status });
  if (status !== "in_school")
    await notify(userId, "No school uploads needed", `You're marked as ${SCHOOL_STATUS_LABEL[status]}, so you can skip the monthly school check-in.`, "/school");
  revalidatePath("/admin", "layout");
  revalidatePath("/school");
  revalidatePath("/home");
  return {
    ok: true,
    message:
      status === "in_school"
        ? `${u.name.split(" ")[0]} is back to “In school” — monthly check-ins are required again.`
        : `Marked ${SCHOOL_STATUS_LABEL[status]}. School requirements are skipped.`,
  };
}

/** Email the student what they still need to do. */
export async function remindStudentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  const target = await studentEmail(userId);
  if (!target) return { error: "User not found." };
  const elig = await getEligibility(userId);
  const todo = elig.checks.filter((c) => c.state === "missing" || c.state === "failed");
  if (!todo.length) return { error: "Nothing missing that the student can fix right now." };
  await notify(userId, "Action needed to stay eligible", todo.map((c) => c.label).join(", "), "/home");
  const res = await sendEmail({
    to: target.email,
    subject: "IGNITE: action needed to stay eligible",
    preview: todo.map((c) => c.label).join(", "),
    heading: `Hi ${target.first}, a quick reminder`,
    paragraphs: [
      "To stay in good standing with IGNITE Academy, please finish these:",
      ...todo.map((c) => `• ${c.label}: ${c.hint}`),
    ],
    cta: { label: "Open IGNITE", href: `${appUrl()}/home` },
  });
  await audit(me.id, "user.remind", { type: "user", id: userId }, { items: todo.map((c) => c.key) });
  if (!res.ok) return { error: "Couldn't send the email. They still got an in-app notification." };
  return { ok: true, message: `Reminder sent to ${target.email}.` };
}

export async function banUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  if (userId === me.id) return { error: "You can't pause your own account." };
  await auth.api.banUser({
    body: { userId, banReason: opt(fd.get("reason")) ?? undefined },
    headers: await headers(),
  });
  await audit(me.id, "user.pause", { type: "user", id: userId }, { reason: opt(fd.get("reason")) });
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Account paused and signed out everywhere." };
}

export async function unbanUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  await auth.api.unbanUser({ body: { userId }, headers: await headers() });
  await audit(me.id, "user.unpause", { type: "user", id: userId });
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Account re-activated." };
}

export async function removeUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  if (userId === me.id) return { error: "You can't delete yourself." };
  if (str(fd.get("confirm")).toUpperCase() !== "DELETE") return { error: "Type DELETE to confirm." };
  const target = await studentEmail(userId);
  // Remove their private uploads too (minors' documents shouldn't linger).
  const [monthly, cards, checks, claims, prof] = await Promise.all([
    db
      .select({ k: schoolCheckinFile.fileKey })
      .from(schoolCheckinFile)
      .innerJoin(schoolCheckin, eq(schoolCheckin.id, schoolCheckinFile.checkinId))
      .where(eq(schoolCheckin.userId, userId)),
    db.select({ k: reportCard.fileKey }).from(reportCard).where(eq(reportCard.userId, userId)),
    db.select({ k: attendanceCheckin.proofKey }).from(attendanceCheckin).where(eq(attendanceCheckin.userId, userId)),
    db.select({ k: badgeClaim.proofKey }).from(badgeClaim).where(eq(badgeClaim.userId, userId)),
    db.select({ k: profile.avatarKey }).from(profile).where(eq(profile.userId, userId)),
  ]);
  await Promise.all([...monthly, ...cards, ...checks, ...claims, ...prof].map((r) => deleteStoredFile(r.k)));
  await auth.api.removeUser({ body: { userId }, headers: await headers() });
  await audit(me.id, "user.delete", { type: "user", id: userId }, { email: target?.email });
  redirect("/admin/users");
}

export async function impersonateAction(fd: FormData) {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  await auth.api.impersonateUser({ body: { userId }, headers: await headers() });
  await audit(me.id, "user.impersonate", { type: "user", id: userId });
  redirect("/home");
}

export async function stopImpersonatingAction() {
  await auth.api.stopImpersonating({ headers: await headers() });
  redirect("/admin/users");
}

export async function adjustPointsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  const points = Number(str(fd.get("points")));
  const reason = str(fd.get("reason"));
  if (!Number.isInteger(points) || points === 0 || Math.abs(points) > 500) return { error: "Enter a whole number (±500)." };
  if (!reason) return { error: "Add a reason." };
  await awardPoints(userId, points, reason, "manual");
  if (points > 0) await notify(userId, `+${points} points ⭐`, reason, "/leaderboard");
  await audit(me.id, "points.adjust", { type: "user", id: userId }, { points, reason });
  revalidatePath("/admin", "layout");
  return { ok: true, message: `${points > 0 ? "+" : ""}${points} points recorded.` };
}

/* ───────────────────────── Reviews ───────────────────────── */

const decisionSchema = z.enum(["approved", "rejected"]);

async function reviewMeta(fd: FormData) {
  const decision = decisionSchema.parse(fd.get("decision"));
  const note = opt(fd.get("note"));
  if (decision === "rejected" && !note) throw new Error("Add a short note so the student knows what to fix.");
  return { decision, note };
}

const optCount = (v: FormDataEntryValue | null) => {
  const raw = str(v);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 31 ? n : undefined;
};

export async function reviewMonthlyCheckinAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  let meta;
  try {
    meta = await reviewMeta(fd);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const id = str(fd.get("id"));
  const c = await db.query.schoolCheckin.findFirst({ where: eq(schoolCheckin.id, id) });
  if (!c) return { error: "Not found." };
  if (c.status !== "pending") return { error: "This check-in was already reviewed (or the student is changing it)." };

  // Staff confirm what the screenshots show; blank keeps what the student reported.
  const passingField = str(fd.get("allPassing"));
  const allPassing = passingField === "yes" ? true : passingField === "no" ? false : passingField === "unknown" ? null : c.allPassing;
  const daysAbsent = optCount(fd.get("daysAbsent"));
  const timesLate = optCount(fd.get("timesLate"));
  if (daysAbsent === undefined || timesLate === undefined) return { error: "Absences and tardies must be numbers from 0 to 31." };
  const gpa = opt(fd.get("gpa"))?.slice(0, 10) ?? c.gpa;
  if (meta.decision === "approved" && allPassing == null)
    return { error: "Before approving, choose whether the grades show every class passing." };

  const [updated] = await db
    .update(schoolCheckin)
    .set({
      status: meta.decision,
      reviewNote: meta.note,
      reviewedBy: me.id,
      reviewedAt: new Date(),
      allPassing,
      daysAbsent: daysAbsent ?? c.daysAbsent,
      timesLate: timesLate ?? c.timesLate,
      gpa,
    })
    .where(and(eq(schoolCheckin.id, id), eq(schoolCheckin.status, "pending")))
    .returning({ id: schoolCheckin.id });
  if (!updated) return { error: "This check-in was already reviewed (or the student is changing it)." };

  const month = monthLabel(c.month);
  const target = await studentEmail(c.userId);
  if (meta.decision === "approved") {
    const s = await getSettings();
    await awardPoints(c.userId, s.points.monthlyCheckin, `School check-in: ${month}`, "checkin");
    if (allPassing) await awardPoints(c.userId, s.points.allPassing, `Passing every class (${month})`, "report_card");
    await notify(
      c.userId,
      allPassing ? `${month} check-in approved ✅` : `${month} check-in reviewed`,
      meta.note ?? (allPassing ? "Nice work — points added!" : "Staff will reach out about tutoring support."),
      "/school",
    );
  } else {
    await notify(c.userId, `${month} check-in needs a fix`, meta.note ?? undefined, "/school?add=monthly");
  }
  if (target)
    await trySendEmail({
      to: target.email,
      subject: meta.decision === "approved" ? `Your ${month} school check-in was approved ✅` : `Your ${month} school check-in needs a fix`,
      preview: meta.note ?? "Open IGNITE for details.",
      heading: meta.decision === "approved" ? `Nice work, ${target.first}!` : `Quick fix needed, ${target.first}`,
      paragraphs:
        meta.decision === "approved"
          ? [
              `Your ${month} attendance, grades & GPA were approved and points were added to your Scholar of the Month total.`,
              ...(allPassing === false ? ["Your grades show a class that isn't passing yet. Staff will help you get tutoring support."] : []),
              ...(meta.note ? [`Staff note: ${meta.note}`] : []),
            ]
          : [`Staff note: ${meta.note}`, "Open the School tab, fix the photos staff asked about, and resubmit. Your other photos are saved."],
      cta: { label: meta.decision === "approved" ? "Open School" : "Fix my check-in", href: `${appUrl()}/school${meta.decision === "approved" ? "" : "?add=monthly"}` },
    });
  await audit(me.id, `monthly_checkin.${meta.decision}`, { type: "school_checkin", id }, {
    month: c.month,
    note: meta.note,
    allPassing,
    corrected:
      allPassing !== c.allPassing || (daysAbsent ?? c.daysAbsent) !== c.daysAbsent || (timesLate ?? c.timesLate) !== c.timesLate || gpa !== c.gpa
        ? { allPassing: [c.allPassing, allPassing], daysAbsent: [c.daysAbsent, daysAbsent ?? c.daysAbsent], timesLate: [c.timesLate, timesLate ?? c.timesLate], gpa: [c.gpa, gpa] }
        : undefined,
  });
  revalidatePath("/admin", "layout");
  return { ok: true, message: meta.decision === "approved" ? `Approved ${month}. Student notified.` : "Sent back to student." };
}

export async function reviewReportCardAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  let meta;
  try {
    meta = await reviewMeta(fd);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const id = str(fd.get("id"));
  const card = await db.query.reportCard.findFirst({ where: eq(reportCard.id, id) });
  if (!card) return { error: "Not found." };
  const passingField = str(fd.get("allPassing"));
  const allPassing = passingField === "yes" ? true : passingField === "no" ? false : card.allPassing;
  await db
    .update(reportCard)
    .set({ status: meta.decision, reviewNote: meta.note, reviewedBy: me.id, reviewedAt: new Date(), allPassing })
    .where(eq(reportCard.id, id));

  const target = await studentEmail(card.userId);
  if (meta.decision === "approved" && card.status !== "approved") {
    const s = await getSettings();
    await awardPoints(card.userId, s.points.reportCard, "Report card approved", "report_card");
    if (allPassing) await awardPoints(card.userId, s.points.allPassing, "Passing every class", "report_card");
    await notify(card.userId, "Report card approved ✅", meta.note ?? "Nice work — points added!", "/school");
  } else if (meta.decision === "rejected") {
    await notify(card.userId, "Report card needs another look", meta.note ?? undefined, "/school");
  }
  if (target)
    await trySendEmail({
      to: target.email,
      subject: meta.decision === "approved" ? "Your report card was approved ✅" : "Your report card needs another upload",
      preview: meta.note ?? "Open IGNITE for details.",
      heading: meta.decision === "approved" ? `Nice work, ${target.first}!` : `Quick fix needed, ${target.first}`,
      paragraphs:
        meta.decision === "approved"
          ? ["Your report card was approved and points were added to your Scholar of the Month total.", ...(meta.note ? [`Staff note: ${meta.note}`] : [])]
          : [`Staff note: ${meta.note}`, "Please upload a clearer or updated copy in the School tab."],
      cta: { label: "Open School", href: `${appUrl()}/school` },
    });
  await audit(me.id, `report_card.${meta.decision}`, { type: "report_card", id }, { note: meta.note });
  revalidatePath("/admin", "layout");
  return { ok: true, message: meta.decision === "approved" ? "Approved." : "Sent back to student." };
}

export async function reviewCheckinAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  let meta;
  try {
    meta = await reviewMeta(fd);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const id = str(fd.get("id"));
  const c = await db.query.attendanceCheckin.findFirst({ where: eq(attendanceCheckin.id, id) });
  if (!c) return { error: "Not found." };
  if (c.status !== "pending") return { error: "This check-in was already reviewed." };

  let verifiedPresent: number | null = null;
  let verifiedLate: number | null = null;
  let mismatch = false;
  if (meta.decision === "approved") {
    const verify = str(fd.get("verify"));
    if (verify === "match") {
      verifiedPresent = c.daysPresent;
      verifiedLate = c.daysLate;
    } else if (verify === "different") {
      verifiedPresent = Number(str(fd.get("verifiedPresent")));
      verifiedLate = Number(str(fd.get("verifiedLate")));
      if (![verifiedPresent, verifiedLate].every((n) => Number.isInteger(n) && n >= 0 && n <= 5) || verifiedLate > verifiedPresent)
        return { error: "Enter the days at school and days late shown on the proof (late can't be more than days at school)." };
      mismatch = verifiedPresent !== c.daysPresent || verifiedLate !== c.daysLate;
    } else if (verify === "no_proof") {
      return { error: "If you can't verify it from the proof, use “Needs redo” and ask for a clearer screenshot." };
    } else {
      return { error: "Check the proof first: does it match what the student reported?" };
    }
  }

  await db
    .update(attendanceCheckin)
    .set({ status: meta.decision, reviewNote: meta.note, reviewedBy: me.id, reviewedAt: new Date(), verifiedPresent, verifiedLate, mismatch })
    .where(eq(attendanceCheckin.id, id));
  const week = prettyDate(c.weekOf, "MMM d");
  if (meta.decision === "approved") {
    const s = await getSettings();
    await awardPoints(c.userId, s.points.checkin, `Attendance week of ${week}`, "checkin");
    if (verifiedLate === 0 && (verifiedPresent ?? 0) > 0) await awardPoints(c.userId, s.points.onTimeWeek, "On time all week (verified)", "checkin");
    await notify(
      c.userId,
      mismatch ? "Check-in approved with corrections" : "Check-in verified 🔥",
      mismatch
        ? `Week of ${week}: your school record shows ${verifiedPresent} day(s) at school, ${verifiedLate} late.${meta.note ? ` ${meta.note}` : ""}`
        : `Week of ${week}`,
      "/school#attendance",
    );
  } else {
    await notify(c.userId, "Check-in needs another look", meta.note ?? undefined, "/school#attendance");
  }
  await audit(me.id, `checkin.${meta.decision}`, { type: "checkin", id }, {
    note: meta.note,
    claimed: { present: c.daysPresent, late: c.daysLate },
    verified: meta.decision === "approved" ? { present: verifiedPresent, late: verifiedLate } : undefined,
    mismatch: mismatch || undefined,
  });
  revalidatePath("/admin", "layout");
  return {
    ok: true,
    message: meta.decision === "approved" ? (mismatch ? "Approved with corrected numbers. Student notified." : "Verified & approved.") : "Sent back.",
  };
}

async function grantBadge(userId: string, badgeId: string, awardedBy: string, note: string | null) {
  const b = await db.query.badge.findFirst({ where: eq(badge.id, badgeId) });
  if (!b) throw new Error("Badge not found.");
  await db.insert(userBadge).values({ userId, badgeId, awardedBy, note });
  await awardPoints(userId, b.points, `Badge: ${b.name}`, "badge");
  await notify(userId, `You earned a badge: ${b.emoji} ${b.name}`, note ?? b.description, "/awards");
  const target = await studentEmail(userId);
  if (target)
    await trySendEmail({
      to: target.email,
      subject: `${b.emoji} You earned the “${b.name}” badge!`,
      preview: b.description,
      heading: `${b.emoji} Badge unlocked, ${target.first}!`,
      paragraphs: [`You earned “${b.name}”: ${b.description}`, `+${b.points} points toward Scholar of the Month.`],
      cta: { label: "See your trophy case", href: `${appUrl()}/awards` },
      accent: "gold",
    });
  return b;
}

export async function reviewClaimAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  let meta;
  try {
    meta = await reviewMeta(fd);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const id = str(fd.get("id"));
  const c = await db.query.badgeClaim.findFirst({ where: eq(badgeClaim.id, id) });
  if (!c || c.status !== "pending") return { error: "This claim was already reviewed." };
  await db
    .update(badgeClaim)
    .set({ status: meta.decision, reviewNote: meta.note, reviewedBy: me.id, reviewedAt: new Date() })
    .where(eq(badgeClaim.id, id));
  if (meta.decision === "approved") await grantBadge(c.userId, c.badgeId, me.id, meta.note);
  else await notify(c.userId, "Badge claim not approved yet", meta.note ?? undefined, "/awards");
  await audit(me.id, `badge_claim.${meta.decision}`, { type: "badge_claim", id });
  revalidatePath("/admin", "layout");
  return { ok: true, message: meta.decision === "approved" ? "Badge awarded! ⭐" : "Claim declined." };
}

export async function awardBadgeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  const badgeId = str(fd.get("badgeId"));
  if (!userId || !badgeId) return { error: "Pick a student and a badge." };
  const b = await grantBadge(userId, badgeId, me.id, opt(fd.get("note")));
  await audit(me.id, "badge.award", { type: "user", id: userId }, { badge: b.slug });
  revalidatePath("/admin", "layout");
  return { ok: true, message: `${b.emoji} ${b.name} awarded.` };
}

export async function saveBadgeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const name = str(fd.get("name"));
  const description = str(fd.get("description"));
  if (name.length < 2 || description.length < 3) return { error: "Add a name and description." };
  const values = {
    name,
    description,
    emoji: str(fd.get("emoji")) || "⭐",
    color: ["gold", "green", "blue", "purple"].includes(str(fd.get("color"))) ? str(fd.get("color")) : "gold",
    points: Math.max(0, Math.min(500, Number(str(fd.get("points"))) || 0)),
    claimable: fd.get("claimable") === "on",
    active: fd.get("active") !== null ? fd.get("active") === "on" : true,
  };
  const id = str(fd.get("id"));
  if (id) await db.update(badge).set(values).where(eq(badge.id, id));
  else
    await db.insert(badge).values({
      ...values,
      slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${crypto.randomUUID().slice(0, 4)}`,
    });
  await audit(me.id, id ? "badge.update" : "badge.create", id ? { type: "badge", id } : undefined, { name });
  revalidatePath("/admin/awards");
  return { ok: true, message: "Badge saved." };
}

/* ───────────────────────── CM2 Bucks & service hours ───────────────────────── */

const clampInt = (v: FormDataEntryValue | null, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(Number(str(v))) || 0));

export async function saveBucksTaskAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const title = str(fd.get("title"));
  if (title.length < 3) return { error: "Give the task a short title." };
  const repeat = str(fd.get("repeat")) as BucksRepeat;
  const values = {
    title: title.slice(0, 120),
    description: str(fd.get("description")).slice(0, 500),
    emoji: str(fd.get("emoji")) || "💵",
    bucks: clampInt(fd.get("bucks"), 0, 1000),
    points: clampInt(fd.get("points"), 0, 500),
    proofRequired: fd.get("proofRequired") === "on",
    repeat: BUCKS_REPEATS.includes(repeat) ? repeat : "once",
    active: fd.get("active") === "on",
    sortOrder: clampInt(fd.get("sortOrder"), 0, 999),
  };
  if (!values.bucks && !values.points) return { error: "Give the task CM2 Bucks, points, or both." };
  const id = str(fd.get("id"));
  if (id) await db.update(bucksTask).set(values).where(eq(bucksTask.id, id));
  else await db.insert(bucksTask).values(values);
  await audit(me.id, id ? "bucks_task.update" : "bucks_task.create", id ? { type: "bucks_task", id } : undefined, {
    title,
    active: values.active,
  });
  revalidatePath("/admin/bucks");
  revalidatePath("/bucks");
  return { ok: true, message: values.active ? "Task saved. It's live for students. ✅" : "Task saved as a draft." };
}

export async function toggleBucksTaskAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const id = str(fd.get("id"));
  const t = await db.query.bucksTask.findFirst({ where: eq(bucksTask.id, id) });
  if (!t) return { error: "Task not found." };
  await db.update(bucksTask).set({ active: !t.active }).where(eq(bucksTask.id, id));
  await audit(me.id, t.active ? "bucks_task.unpublish" : "bucks_task.publish", { type: "bucks_task", id });
  revalidatePath("/admin/bucks");
  revalidatePath("/bucks");
  return { ok: true, message: t.active ? `“${t.title}” is now a draft.` : `“${t.title}” is live! 🚀` };
}

/** Pays out a task: Bucks, optional points, and a notification. */
async function grantTask(userId: string, t: BucksTask, by: string, note: string | null) {
  await awardBucks({ userId, amount: t.bucks, reason: `${t.emoji} ${t.title}`, source: "task", taskId: t.id, by });
  if (t.points > 0) await awardPoints(userId, t.points, `Task: ${t.title}`, "bucks_task");
  await notify(userId, `${rewardLabel(t)} ${t.bucks ? "💵" : "⭐"}`, `${t.emoji} ${t.title}${note ? ` · ${note}` : ""}`, "/bucks");
}

export async function reviewBucksSubmissionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  let meta;
  try {
    meta = await reviewMeta(fd);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const id = str(fd.get("id"));
  const sub = await db.query.bucksSubmission.findFirst({ where: eq(bucksSubmission.id, id), with: { task: true } });
  if (!sub || sub.status !== "pending") return { error: "This was already reviewed." };
  await db
    .update(bucksSubmission)
    .set({ status: meta.decision, reviewNote: meta.note, reviewedBy: me.id, reviewedAt: new Date() })
    .where(eq(bucksSubmission.id, id));
  if (meta.decision === "approved") await grantTask(sub.userId, sub.task, me.id, meta.note);
  else await notify(sub.userId, `“${sub.task.title}” needs another try`, meta.note ?? undefined, "/bucks");
  await audit(me.id, `bucks_submission.${meta.decision}`, { type: "bucks_submission", id });
  revalidatePath("/admin", "layout");
  revalidatePath("/bucks");
  return { ok: true, message: meta.decision === "approved" ? `Approved: ${rewardLabel(sub.task)} sent!` : "Sent back." };
}

export async function giveTaskToStudentsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const t = await db.query.bucksTask.findFirst({ where: eq(bucksTask.id, str(fd.get("taskId"))) });
  if (!t) return { error: "Pick a task." };
  const userIds = [...new Set(fd.getAll("userIds").map((v) => str(v)).filter(Boolean))];
  if (!userIds.length) return { error: "Pick at least one student." };
  const note = opt(fd.get("note"));
  let given = 0;
  const skipped: string[] = [];
  for (const userId of userIds) {
    const state = (await getTaskStates(userId, [t])).get(t.id);
    if (state === "done" || state === "next_month") {
      skipped.push(userId);
      continue;
    }
    // A waiting submission for the same task counts as approved now.
    await db
      .update(bucksSubmission)
      .set({ status: "approved", reviewNote: note, reviewedBy: me.id, reviewedAt: new Date() })
      .where(and(eq(bucksSubmission.userId, userId), eq(bucksSubmission.taskId, t.id), eq(bucksSubmission.status, "pending")));
    await grantTask(userId, t, me.id, note);
    given++;
  }
  await audit(me.id, "bucks_task.give", { type: "bucks_task", id: t.id }, { given, skipped: skipped.length });
  revalidatePath("/admin", "layout");
  revalidatePath("/bucks");
  if (!given) return { error: "Everyone you picked already earned this task (for this month)." };
  return {
    ok: true,
    message: `${rewardLabel(t)} given to ${given} student${given === 1 ? "" : "s"}.${skipped.length ? ` ${skipped.length} skipped (already earned).` : ""}`,
  };
}

export async function adjustBucksAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  const amount = Number(str(fd.get("amount")));
  const reason = str(fd.get("reason"));
  const kind = str(fd.get("kind")) === "redeem" ? "redeem" : "manual";
  if (!userId) return { error: "Pick a student." };
  if (!Number.isInteger(amount) || amount <= 0 || amount > 1000) return { error: "Enter a whole number from 1 to 1000." };
  if (!reason) return { error: kind === "redeem" ? "What did they get with their Bucks?" : "Add a reason." };
  const signed = kind === "redeem" || str(fd.get("direction")) === "remove" ? -amount : amount;
  await awardBucks({ userId, amount: signed, reason, source: kind, by: me.id });
  await notify(
    userId,
    signed > 0 ? `+${signed} CM2 Bucks 💵` : kind === "redeem" ? `You spent ${amount} CM2 Bucks 🎁` : `${signed} CM2 Bucks`,
    reason,
    "/bucks",
  );
  await audit(me.id, `bucks.${kind}`, { type: "user", id: userId }, { amount: signed, reason });
  revalidatePath("/admin", "layout");
  revalidatePath("/bucks");
  return { ok: true, message: `${signed > 0 ? "+" : ""}${signed} CM2 Bucks recorded.` };
}

export async function reviewServiceHoursAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  let meta;
  try {
    meta = await reviewMeta(fd);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const id = str(fd.get("id"));
  const h = await db.query.serviceHour.findFirst({ where: eq(serviceHour.id, id) });
  if (!h || h.status !== "pending") return { error: "These hours were already reviewed." };
  // Staff may correct the number of hours before approving.
  const fixed = Number(str(fd.get("hours")));
  const hours = meta.decision === "approved" && fixed > 0 && fixed <= 24 ? Math.round(fixed * 4) / 4 : h.hours;
  await db
    .update(serviceHour)
    .set({ status: meta.decision, hours, reviewNote: meta.note, reviewedBy: me.id, reviewedAt: new Date() })
    .where(eq(serviceHour.id, id));
  await notify(
    h.userId,
    meta.decision === "approved" ? `${formatHours(hours)} service hours approved 🌱` : "Service hours need another look",
    meta.note ?? h.organization,
    "/bucks#service",
  );
  await audit(me.id, `service_hours.${meta.decision}`, { type: "service_hour", id }, { hours });
  revalidatePath("/admin", "layout");
  revalidatePath("/bucks");
  return { ok: true, message: meta.decision === "approved" ? `${formatHours(hours)} hours approved.` : "Sent back." };
}

export async function addServiceHoursAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  const organization = str(fd.get("organization"));
  const date = str(fd.get("date"));
  const hours = Number(str(fd.get("hours")));
  if (!userId) return { error: "Pick a student." };
  if (organization.length < 2) return { error: "Where did they volunteer?" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Pick the date." };
  if (!(hours > 0 && hours <= 24 && Number.isInteger(hours * 4))) return { error: "Hours must be 0.25 to 24, in quarter hours." };
  const [row] = await db
    .insert(serviceHour)
    .values({
      userId,
      organization: organization.slice(0, 120),
      activity: opt(fd.get("activity")),
      date,
      hours,
      status: "approved",
      reviewedBy: me.id,
      reviewedAt: new Date(),
      createdBy: me.id,
    })
    .returning({ id: serviceHour.id });
  await notify(userId, `${formatHours(hours)} service hours added 🌱`, organization, "/bucks#service");
  await audit(me.id, "service_hours.add", { type: "service_hour", id: row.id }, { userId, hours });
  revalidatePath("/admin", "layout");
  revalidatePath("/bucks");
  return { ok: true, message: `${formatHours(hours)} hours added.` };
}

/* ───────────── Service events, editing hours & goals ───────────── */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Hours in quarter steps, 0.25–24; null when invalid. */
function readHours(v: FormDataEntryValue | null) {
  const h = Number(str(v));
  return h > 0 && h <= 24 && Number.isInteger(h * 4) ? h : null;
}
/** Goal hours 1–500 in quarter steps; blank = null (no goal). undefined = invalid. */
function readGoal(v: FormDataEntryValue | null) {
  const raw = str(v);
  if (!raw) return null;
  const g = Number(raw);
  return g > 0 && g <= 500 && Number.isInteger(g * 4) ? g : undefined;
}
function revalidateService() {
  revalidatePath("/admin", "layout");
  revalidatePath("/bucks");
  revalidatePath("/home");
}

export async function saveServiceEventAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const name = str(fd.get("name")).slice(0, 120);
  const date = str(fd.get("date")) || null;
  const defaultHours = readHours(fd.get("defaultHours"));
  if (name.length < 2) return { error: "Give the event a name." };
  if (date && !ISO_DATE.test(date)) return { error: "Check the date." };
  if (defaultHours == null) return { error: "Default hours must be 0.25 to 24." };
  const values = { name, date, defaultHours, active: fd.get("active") === "on" };
  const id = str(fd.get("id"));
  if (id) {
    const before = await db.query.serviceEvent.findFirst({ where: eq(serviceEvent.id, id) });
    if (!before) return { error: "Event not found." };
    await db.update(serviceEvent).set(values).where(eq(serviceEvent.id, id));
    // Keep the hours recorded for this event in step with its name and date.
    const patch: Partial<typeof serviceHour.$inferInsert> = {};
    if (before.name !== name) patch.organization = name;
    if (date && before.date !== date) patch.date = date;
    if (Object.keys(patch).length) await db.update(serviceHour).set(patch).where(eq(serviceHour.eventId, id));
  } else {
    await db.insert(serviceEvent).values(values);
  }
  await audit(me.id, id ? "service_event.update" : "service_event.create", id ? { type: "service_event", id } : undefined, { name, date });
  revalidateService();
  return { ok: true, message: "Event saved." };
}

export async function deleteServiceEventAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const id = str(fd.get("id"));
  const ev = await db.query.serviceEvent.findFirst({ where: eq(serviceEvent.id, id) });
  if (!ev) return { error: "Event not found." };
  // Hours already recorded stay on students' records (the event link is cleared).
  await db.delete(serviceEvent).where(eq(serviceEvent.id, id));
  await audit(me.id, "service_event.delete", { type: "service_event", id }, { name: ev.name });
  revalidateService();
  return { ok: true, message: `“${ev.name}” removed. Hours already recorded were kept.` };
}

export async function recordEventHoursAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const ev = await db.query.serviceEvent.findFirst({ where: eq(serviceEvent.id, str(fd.get("eventId"))) });
  if (!ev) return { error: "Pick an event." };
  const hours = readHours(fd.get("hours"));
  if (hours == null) return { error: "Hours must be 0.25 to 24, in quarter hours." };
  const date = str(fd.get("date")) || ev.date;
  if (!date || !ISO_DATE.test(date)) return { error: "Pick the date of the event." };
  const userIds = [...new Set(fd.getAll("userIds").map((v) => str(v)).filter(Boolean))];
  if (!userIds.length) return { error: "Pick at least one student." };
  const existing = await db
    .select({ userId: serviceHour.userId })
    .from(serviceHour)
    .where(and(eq(serviceHour.eventId, ev.id), inArray(serviceHour.userId, userIds), ne(serviceHour.status, "rejected")));
  const have = new Set(existing.map((e) => e.userId));
  const add = userIds.filter((u) => !have.has(u));
  if (add.length) {
    await db.insert(serviceHour).values(
      add.map((userId) => ({
        userId,
        organization: ev.name,
        eventId: ev.id,
        date,
        hours,
        status: "approved" as const,
        reviewedBy: me.id,
        reviewedAt: new Date(),
        createdBy: me.id,
      })),
    );
    for (const userId of add) await notify(userId, `${formatHours(hours)} service hours added 🌱`, ev.name, "/bucks#service");
  }
  await audit(me.id, "service_event.record", { type: "service_event", id: ev.id }, { added: add.length, skipped: have.size });
  revalidateService();
  if (!add.length) return { error: "Everyone you picked already has hours for this event." };
  return {
    ok: true,
    message: `${formatHours(hours)} hours added for ${add.length} student${add.length === 1 ? "" : "s"}.${have.size ? ` ${have.size} already had this event.` : ""}`,
  };
}

export async function updateServiceHourAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const id = str(fd.get("id"));
  const h = await db.query.serviceHour.findFirst({ where: eq(serviceHour.id, id) });
  if (!h) return { error: "Entry not found." };
  const hours = readHours(fd.get("hours"));
  const date = str(fd.get("date"));
  if (hours == null) return { error: "Hours must be 0.25 to 24, in quarter hours." };
  if (!ISO_DATE.test(date)) return { error: "Pick the date." };
  const eventId = str(fd.get("eventId")) || null;
  const ev = eventId ? await db.query.serviceEvent.findFirst({ where: eq(serviceEvent.id, eventId) }) : null;
  const organization = ev?.name ?? str(fd.get("organization")).slice(0, 120);
  if (organization.length < 2) return { error: "Pick an event or type where they volunteered." };
  const status = str(fd.get("status"));
  await db
    .update(serviceHour)
    .set({
      hours,
      date,
      organization,
      eventId: ev?.id ?? null,
      activity: opt(fd.get("activity")),
      ...(status === "approved" || status === "pending" || status === "rejected" ? { status } : {}),
    })
    .where(eq(serviceHour.id, id));
  await audit(me.id, "service_hours.update", { type: "service_hour", id }, { from: { hours: h.hours, date: h.date }, to: { hours, date } });
  revalidateService();
  return { ok: true, message: "Entry updated." };
}

export async function deleteServiceHourAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const id = str(fd.get("id"));
  const h = await db.query.serviceHour.findFirst({ where: eq(serviceHour.id, id) });
  if (!h) return { error: "Entry not found." };
  await db.delete(serviceHour).where(eq(serviceHour.id, id));
  await audit(me.id, "service_hours.delete", { type: "service_hour", id }, { userId: h.userId, hours: h.hours, organization: h.organization, date: h.date });
  revalidateService();
  return { ok: true, message: "Entry deleted." };
}

export async function importServiceSheetAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const file = fd.get("sheet");
  if (!(file instanceof File) || !file.size) return { error: "Choose the CSV file first." };
  if (!/\.csv$/i.test(file.name)) return { error: "Save the sheet as CSV first (Excel: File → Save As → CSV)." };
  if (file.size > 1_000_000) return { error: "That file is too big for an hours sheet (1 MB max)." };
  const apply = str(fd.get("mode")) === "apply";
  try {
    const res = await importServiceSheet(new Uint8Array(await file.arrayBuffer()), { apply, by: me.id });
    if (apply) {
      await audit(me.id, "service_hours.import", undefined, { file: file.name, added: res.added, skipped: res.skipped, unmatched: res.unmatched });
      revalidateService();
    }
    return { ok: true, message: [apply ? "✅ Imported." : "👀 Preview only. Nothing saved yet.", ...res.report].join("\n") };
  } catch (err) {
    if (err instanceof ImportError) return { error: err.message };
    console.error(err);
    return { error: "Couldn't read that file. Make sure it's the Community Service Hours tab saved as CSV." };
  }
}

export async function saveServiceGoalAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const goal = readGoal(fd.get("goal"));
  if (goal === undefined) return { error: "Enter a number of hours from 1 to 500, or leave it blank." };
  const cur = await getSettings();
  await saveSettings({ ...cur, serviceHoursGoal: goal });
  await audit(me.id, "service_goal.update", undefined, { goal });
  revalidateService();
  return { ok: true, message: goal == null ? "Goal cleared. Students see their hours without a goal." : `Goal set: ${formatHours(goal)} hours.` };
}

export async function setStudentServiceGoalAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  const goal = readGoal(fd.get("goal"));
  if (!userId) return { error: "Pick a student." };
  if (goal === undefined) return { error: "Enter a number of hours from 1 to 500, or leave it blank to use the program goal." };
  await db.update(profile).set({ serviceHoursGoal: goal }).where(eq(profile.userId, userId));
  await audit(me.id, "service_goal.student", { type: "user", id: userId }, { goal });
  revalidateService();
  return { ok: true, message: goal == null ? "Using the program goal." : `Custom goal: ${formatHours(goal)} hours.` };
}

/* ───────────────────────── Counselor verification ───────────────────────── */

export async function sendCounselorVerificationAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const userId = str(fd.get("userId"));
  const [p, u] = await Promise.all([
    db.query.profile.findFirst({ where: eq(profile.userId, userId) }),
    db.query.user.findFirst({ where: eq(user.id, userId) }),
  ]);
  if (!p?.counselorEmail || !u) return { error: "This student has no counselor email on file." };
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64url");
  await db.insert(counselorVerification).values({
    userId,
    token,
    counselorName: p.counselorName,
    counselorEmail: p.counselorEmail,
    createdBy: me.id,
    expiresAt: new Date(Date.now() + 21 * 86_400_000),
  });
  const res = await sendEmail({
    to: p.counselorEmail,
    subject: `Quick verification for ${u.name} — IGNITE Academy`,
    preview: "Three yes/no questions. Takes 30 seconds.",
    heading: `Hello${p.counselorName ? ` ${p.counselorName}` : ""},`,
    paragraphs: [
      `${u.name} is a participant in IGNITE Academy, a youth program run by Community Matters 2. To stay in the program, students must be enrolled, attending on time, and passing their classes.`,
      "Could you confirm their status? It's three quick questions — no account or login needed.",
    ],
    cta: { label: "Verify student status", href: `${appUrl()}/verify/${token}` },
    footnote: "This secure link expires in 21 days. Questions? Reply to this email.",
  });
  await audit(me.id, "counselor.request", { type: "user", id: userId }, { to: p.counselorEmail });
  revalidatePath(`/admin/users/${userId}`);
  if (!res.ok || "dev" in res) return { ok: true, message: `Created. Email not delivered — link: ${appUrl()}/verify/${token}` };
  return { ok: true, message: `Verification request sent to ${p.counselorEmail}.` };
}

/* ───────────────────────── Help center ───────────────────────── */

export async function saveSessionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireStaff();
  const parsed = z
    .object({
      title: z.string().trim().min(2, "Add a title."),
      subject: z.string().trim().min(2, "Add a subject."),
      startsAt: z.string().min(1, "Pick a date and time."),
      durationMin: z.coerce.number().int().min(15).max(240),
      meetingUrl: z.string().trim().url("Meeting link must be a full URL (https://…).").or(z.literal("")),
      capacity: z.coerce.number().int().min(0).max(500),
      repeatWeeks: z.coerce.number().int().min(1).max(16),
    })
    .safeParse({
      title: fd.get("title"),
      subject: fd.get("subject"),
      startsAt: fd.get("startsAt"),
      durationMin: fd.get("durationMin") || 60,
      meetingUrl: fd.get("meetingUrl") ?? "",
      capacity: fd.get("capacity") || 0,
      repeatWeeks: fd.get("repeatWeeks") || 1,
    });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  // datetime-local has no zone; the browser sends its UTC offset alongside.
  const offset = Number(str(fd.get("tzOffset")) || "0");
  const base = new Date(`${parsed.data.startsAt}:00Z`).getTime() + offset * 60_000;
  if (Number.isNaN(base)) return { error: "Invalid date." };
  const common = {
    title: parsed.data.title,
    subject: parsed.data.subject,
    durationMin: parsed.data.durationMin,
    meetingUrl: parsed.data.meetingUrl || null,
    capacity: parsed.data.capacity || null,
    tutorName: opt(fd.get("tutorName")),
    provider: opt(fd.get("provider")) ?? "ORBIT",
    description: opt(fd.get("description")),
  };
  const id = str(fd.get("id"));
  if (id) {
    await db.update(tutorSession).set({ ...common, startsAt: new Date(base) }).where(eq(tutorSession.id, id));
  } else {
    await db.insert(tutorSession).values(
      Array.from({ length: parsed.data.repeatWeeks }, (_, i) => ({
        ...common,
        startsAt: new Date(base + i * 7 * 86_400_000),
        createdBy: me.id,
      })),
    );
  }
  await audit(me.id, id ? "session.update" : "session.create", id ? { type: "session", id } : undefined, {
    title: common.title,
    repeat: parsed.data.repeatWeeks,
  });
  revalidatePath("/admin/sessions");
  return { ok: true, message: id ? "Session updated." : `Created ${parsed.data.repeatWeeks} session(s).` };
}

export async function deleteSessionAction(fd: FormData) {
  const { user: me } = await requireStaff();
  const id = str(fd.get("id"));
  await db.delete(tutorSession).where(eq(tutorSession.id, id));
  await audit(me.id, "session.delete", { type: "session", id });
  redirect("/admin/sessions");
}

export async function markAttendanceAction(fd: FormData) {
  const { user: me } = await requireStaff();
  const sessionId = str(fd.get("sessionId"));
  const userId = str(fd.get("userId"));
  const attended = str(fd.get("attended")) === "yes";
  const row = await db.query.sessionSignup.findFirst({
    where: and(eq(sessionSignup.sessionId, sessionId), eq(sessionSignup.userId, userId)),
  });
  if (!row) return;
  await db
    .update(sessionSignup)
    .set({ attended })
    .where(and(eq(sessionSignup.sessionId, sessionId), eq(sessionSignup.userId, userId)));
  if (attended && row.attended !== true) {
    const s = await getSettings();
    const session = await db.query.tutorSession.findFirst({ where: eq(tutorSession.id, sessionId) });
    await awardPoints(userId, s.points.tutoring, `Tutoring: ${session?.title ?? "session"}`, "tutoring");
  }
  await audit(me.id, "session.attendance", { type: "session", id: sessionId }, { userId, attended });
  revalidatePath(`/admin/sessions/${sessionId}`);
}

export async function resolveHelpRequestAction(fd: FormData) {
  const { user: me } = await requireStaff();
  const id = str(fd.get("id"));
  await db.update(helpRequest).set({ status: "resolved" }).where(eq(helpRequest.id, id));
  await audit(me.id, "help_request.resolve", { type: "help_request", id });
  revalidatePath("/admin/sessions");
}

/* ───────────────────────── Scholar of the month ───────────────────────── */

export async function crownScholarAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const month = str(fd.get("month"));
  const userId = str(fd.get("userId"));
  if (!/^\d{4}-\d{2}$/.test(month) || !userId) return { error: "Pick a student." };
  const note = opt(fd.get("note"));
  await db
    .insert(scholarOfMonth)
    .values({ month, userId, note, crownedBy: me.id })
    .onConflictDoUpdate({ target: scholarOfMonth.month, set: { userId, note, crownedBy: me.id, createdAt: new Date() } });
  const target = await studentEmail(userId);
  if (fd.get("announce") === "on" && target) {
    await db.insert(announcement).values({
      title: `👑 ${monthLabel(month)} Scholar of the Month: ${target.name.split(" ")[0]} ${target.name.split(" ").slice(-1)[0][0]}.`,
      body: note ?? "Congratulations on an incredible month! Keep shining. 🔥",
      pinned: true,
      createdBy: me.id,
    });
  }
  await notify(userId, `👑 You're ${monthLabel(month)} Scholar of the Month!`, note ?? undefined, "/leaderboard");
  if (target)
    await trySendEmail({
      to: target.email,
      subject: `👑 You're the IGNITE Scholar of the Month!`,
      preview: `${monthLabel(month)} — congratulations!`,
      heading: `Congratulations, ${target.first}! 👑`,
      paragraphs: [
        `You've been named IGNITE Academy's Scholar of the Month for ${monthLabel(month)}.`,
        note ?? "Your hard work in school and at IGNITE did not go unnoticed. We're so proud of you.",
      ],
      cta: { label: "See the leaderboard", href: `${appUrl()}/leaderboard` },
      accent: "gold",
    });
  await audit(me.id, "scholar.crown", { type: "user", id: userId }, { month });
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Crowned! 👑" };
}

/* ───────────────────────── Ideas ───────────────────────── */

export async function updateIdeaAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const id = str(fd.get("id"));
  const status = z.enum(["new", "reviewing", "planned", "done", "declined"]).parse(fd.get("status"));
  const row = await db.query.idea.findFirst({ where: eq(idea.id, id) });
  if (!row) return { error: "Not found." };
  await db.update(idea).set({ status, adminNote: opt(fd.get("adminNote")) }).where(eq(idea.id, id));
  if (status === "done" && row.status !== "done") {
    const s = await getSettings();
    await awardPoints(row.userId, s.points.ideaShipped, `Idea shipped: ${row.title}`, "idea");
    await notify(row.userId, "Your idea is happening! 💡", row.title, "/voice");
  } else if (status !== row.status) {
    await notify(row.userId, `Idea update: ${status}`, row.title, "/voice");
  }
  await audit(me.id, "idea.update", { type: "idea", id }, { status });
  revalidatePath("/admin/ideas");
  return { ok: true, message: "Idea updated." };
}

export async function deleteIdeaAction(fd: FormData) {
  const { user: me } = await requireAdmin();
  const id = str(fd.get("id"));
  await db.delete(idea).where(eq(idea.id, id));
  await audit(me.id, "idea.delete", { type: "idea", id });
  revalidatePath("/admin/ideas");
}

/* ───────────────────────── Forms ───────────────────────── */

const fieldSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["text", "textarea", "choice", "checkbox", "date"]),
  label: z.string().trim().min(1, "Every field needs a label."),
  required: z.boolean(),
  options: z.array(z.string().trim().min(1)).optional(),
});

const linkSchema = z.object({ label: z.string().trim().max(120), url: z.string().trim().max(2000) });

/** Active students a form is assigned to. */
async function formRecipients(f: { audience: string; recipientIds: string[] }) {
  if (f.audience === "selected" && !f.recipientIds.length) return [];
  return db
    .select({ id: user.id, email: user.email, name: user.name })
    .from(user)
    .leftJoin(profile, eq(profile.userId, user.id))
    .where(
      and(
        eq(user.role, "student"),
        or(eq(user.banned, false), isNull(user.banned)),
        f.audience === "all"
          ? undefined
          : f.audience === "selected"
            ? inArray(user.id, f.recipientIds)
            : eq(profile.cohortId, f.audience),
      ),
    );
}

async function notifyFormRecipients(
  formId: string,
  title: string,
  dueDate: string | null,
  recipients: { id: string; email: string }[],
  reminder = false,
) {
  for (const r of recipients)
    await notify(r.id, `${reminder ? "Reminder" : "New form"}: ${title}`, dueDate ? `Due ${prettyDate(dueDate)}` : undefined, `/forms/${formId}`);
  return sendEmailToMany(
    recipients.map((r) => r.email),
    {
      subject: reminder ? `Reminder: please fill out “${title}”` : `New form to fill: ${title}`,
      preview: "Takes a minute on your phone.",
      heading: reminder ? "Friendly reminder 📝" : "You have a new form 📝",
      paragraphs: [
        reminder ? `We still need your “${title}” form.` : `“${title}” is waiting for you in IGNITE.`,
        ...(dueDate ? [`Due ${prettyDate(dueDate)}.`] : []),
      ],
      cta: { label: "Fill it out", href: `${appUrl()}/forms/${formId}` },
    },
  );
}

export async function saveFormAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const title = str(fd.get("title"));
  if (title.length < 2) return { error: "Give the form a title." };
  let fields: FormField[];
  try {
    const rawFields = JSON.parse(str(fd.get("fields")) || "[]");
    // Drop untouched blank fields (e.g. the default empty one) so link/signature-only forms can be saved.
    const filled = Array.isArray(rawFields)
      ? rawFields.filter((f) => f && typeof f.label === "string" && f.label.trim())
      : rawFields;
    fields = z.array(fieldSchema).parse(filled);
  } catch (e) {
    return { error: e instanceof z.ZodError ? e.issues[0].message : "Fields are invalid." };
  }
  if (fields.some((f) => f.type === "choice" && !f.options?.length)) return { error: "Choice fields need options." };

  let links: { label: string; url: string }[] = [];
  try {
    const raw = z.array(linkSchema).max(10).parse(JSON.parse(str(fd.get("links")) || "[]"));
    for (const l of raw) {
      if (!l.url && !l.label) continue;
      const url = normalizeUrl(l.url);
      if (!url) return { error: `“${l.url || l.label}” isn't a valid link. Paste the full web address (https://…).` };
      links.push({ label: l.label || "Open link", url });
    }
  } catch {
    return { error: "Links are invalid." };
  }
  links = links.slice(0, 10);
  if (!fields.length && !links.length && fd.get("requireSignature") !== "on")
    return { error: "Add at least one field, a link, or require a signature." };

  const audience = str(fd.get("audience")) || "all";
  const recipientIds = audience === "selected" ? [...new Set(fd.getAll("recipientIds").map(String).filter(Boolean))] : [];
  if (audience === "selected" && !recipientIds.length) return { error: "Pick at least one student to send this form to." };

  const values = {
    title,
    description: opt(fd.get("description")),
    fields,
    links,
    requireSignature: fd.get("requireSignature") === "on",
    audience,
    recipientIds,
    dueDate: opt(fd.get("dueDate")),
    status: (["draft", "published", "closed"].includes(str(fd.get("status"))) ? str(fd.get("status")) : "draft") as
      | "draft"
      | "published"
      | "closed",
  };
  const id = str(fd.get("id"));
  let formId = id;
  if (id) await db.update(form).set(values).where(eq(form.id, id));
  else {
    const [row] = await db.insert(form).values({ ...values, createdBy: me.id }).returning({ id: form.id });
    formId = row.id;
  }
  let notified = 0;
  if (values.status === "published" && fd.get("notify") === "on") {
    const recipients = await formRecipients(values);
    const res = await notifyFormRecipients(formId, title, values.dueDate, recipients);
    notified = res.sent;
  }
  await audit(me.id, id ? "form.update" : "form.create", { type: "form", id: formId }, {
    status: values.status,
    audience,
    recipients: recipientIds.length || undefined,
    notified,
  });
  revalidatePath("/admin/forms");
  revalidatePath(`/admin/forms/${formId}`);
  revalidatePath("/forms");
  if (!id) redirect(`/admin/forms/${formId}`);
  return { ok: true, message: notified ? `Form saved and sent to ${notified} student${notified === 1 ? "" : "s"}.` : "Form saved." };
}

/** Re-send the form to assigned students who haven't responded yet. */
export async function remindFormAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const f = await db.query.form.findFirst({ where: eq(form.id, str(fd.get("id"))) });
  if (!f) return { error: "Form not found." };
  if (f.status !== "published") return { error: "Publish the form first." };
  const [recipients, responded] = await Promise.all([
    formRecipients(f),
    db.select({ userId: formResponse.userId }).from(formResponse).where(eq(formResponse.formId, f.id)),
  ]);
  const done = new Set(responded.map((r) => r.userId));
  const onlyIds = fd.getAll("userId").map(String).filter(Boolean);
  const waiting = recipients.filter((r) => !done.has(r.id) && (!onlyIds.length || onlyIds.includes(r.id)));
  if (!waiting.length) return { ok: true, message: "Everyone has responded. 🎉" };
  const res = await notifyFormRecipients(f.id, f.title, f.dueDate, waiting, true);
  await audit(me.id, "form.remind", { type: "form", id: f.id }, { count: waiting.length });
  return { ok: true, message: `Reminder sent to ${res.sent || waiting.length} student${waiting.length === 1 ? "" : "s"}.` };
}

export async function deleteFormAction(fd: FormData) {
  const { user: me } = await requireAdmin();
  const id = str(fd.get("id"));
  await db.delete(form).where(eq(form.id, id));
  await audit(me.id, "form.delete", { type: "form", id });
  redirect("/admin/forms");
}

/* ───────────────────────── Announcements ───────────────────────── */

export async function createAnnouncementAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const title = str(fd.get("title"));
  const body = str(fd.get("body"));
  if (!title || !body) return { error: "Add a title and message." };
  const emailIt = fd.get("email") === "on";
  await db.insert(announcement).values({ title, body, pinned: fd.get("pinned") === "on", emailed: emailIt, createdBy: me.id });
  let sent = 0;
  if (emailIt) {
    const recipients = await db
      .select({ email: user.email })
      .from(user)
      .where(and(eq(user.role, "student"), or(eq(user.banned, false), isNull(user.banned))));
    const res = await sendEmailToMany(
      recipients.map((r) => r.email),
      {
        subject: `📣 ${title}`,
        preview: body.slice(0, 90),
        heading: title,
        paragraphs: body.split(/\n{2,}/),
        cta: { label: "Open IGNITE", href: `${appUrl()}/home` },
      },
    );
    sent = res.sent;
  }
  await audit(me.id, "announcement.create", undefined, { title, emailed: sent });
  revalidatePath("/admin/announcements");
  revalidatePath("/home");
  return { ok: true, message: emailIt ? `Posted and emailed to ${sent} students.` : "Posted." };
}

export async function announcementToggleAction(fd: FormData) {
  const { user: me } = await requireAdmin();
  const id = str(fd.get("id"));
  const op = str(fd.get("op"));
  if (op === "delete") await db.delete(announcement).where(eq(announcement.id, id));
  else if (op === "pin" || op === "unpin") await db.update(announcement).set({ pinned: op === "pin" }).where(eq(announcement.id, id));
  await audit(me.id, `announcement.${op}`, { type: "announcement", id });
  revalidatePath("/admin/announcements");
}

export async function hideWishAction(fd: FormData) {
  const { user: me } = await requireAdmin();
  const id = str(fd.get("id"));
  await db.update(birthdayWish).set({ hidden: true }).where(eq(birthdayWish.id, id));
  await audit(me.id, "birthday_wish.hide", { type: "birthday_wish", id });
  revalidatePath("/admin/birthdays");
}

/* ───────────────────────── Settings ───────────────────────── */

export async function saveSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const n = (k: string, d: number) => {
    const v = Number(str(fd.get(k)));
    return Number.isFinite(v) && v >= 0 ? Math.round(v) : d;
  };
  const cur = await getSettings();
  const startMonth = str(fd.get("monthlyStartMonth"));
  if (!isMonth(startMonth)) return { error: "Pick the first month students must check in for." };
  const next: ProgramSettings = {
    ...cur,
    requireMonthlyCheckin: fd.get("requireMonthlyCheckin") === "on",
    monthlyStartMonth: startMonth,
    requireCounselor: fd.get("requireCounselor") === "on",
    points: {
      monthlyCheckin: n("p_monthlyCheckin", cur.points.monthlyCheckin),
      // Retired weekly / report-card point values are kept for history.
      reportCard: cur.points.reportCard,
      allPassing: n("p_allPassing", cur.points.allPassing),
      checkin: cur.points.checkin,
      onTimeWeek: cur.points.onTimeWeek,
      tutoring: n("p_tutoring", cur.points.tutoring),
      ideaShipped: n("p_ideaShipped", cur.points.ideaShipped),
      birthday: n("p_birthday", cur.points.birthday),
      clockVisit: n("p_clockVisit", cur.points.clockVisit),
    },
    clock: cur.clock,
  };
  await saveSettings(next);
  await audit(me.id, "settings.update", undefined, next as unknown as Record<string, unknown>);
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Settings saved." };
}

export async function saveClockSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const latRaw = str(fd.get("lat"));
  const lngRaw = str(fd.get("lng"));
  const lat = latRaw ? Number(latRaw) : null;
  const lng = lngRaw ? Number(lngRaw) : null;
  if ((lat == null) !== (lng == null)) return { error: "Enter both latitude and longitude (or neither)." };
  if (lat != null && (!Number.isFinite(lat) || Math.abs(lat) > 90)) return { error: "Latitude must be between -90 and 90." };
  if (lng != null && (!Number.isFinite(lng) || Math.abs(lng) > 180)) return { error: "Longitude must be between -180 and 180." };
  const radiusM = Math.round(Number(str(fd.get("radiusM"))));
  if (!Number.isFinite(radiusM) || radiusM < 25 || radiusM > 2000) return { error: "Distance must be between 25 and 2000 meters." };
  const minMinutes = Math.round(Number(str(fd.get("minMinutes"))));
  if (!Number.isFinite(minMinutes) || minMinutes < 0 || minMinutes > 600) return { error: "Minimum visit must be 0–600 minutes." };

  const cur = await getSettings();
  const next: ProgramSettings = {
    ...cur,
    clock: {
      enabled: fd.get("enabled") === "on",
      siteName: str(fd.get("siteName")).slice(0, 60) || "IGNITE Academy",
      lat: lat == null ? null : Math.round(lat * 1e6) / 1e6,
      lng: lng == null ? null : Math.round(lng * 1e6) / 1e6,
      radiusM,
      minMinutes,
    },
  };
  await saveSettings(next);
  await audit(me.id, "settings.clock", undefined, next.clock as unknown as Record<string, unknown>);
  revalidatePath("/", "layout");
  return { ok: true, message: "Clock-in location saved." };
}

/* ───────────────────────── Clock in / out (staff) ───────────────────────── */

function readWallTime(fd: FormData, key: string) {
  const v = str(fd.get(key));
  return v ? zonedWallToDate(v) : null;
}

function validateVisitTimes(clockInAt: Date | null, clockOutAt: Date | null): string | null {
  if (!clockInAt) return "Enter a clock-in time.";
  if (clockInAt.getTime() > Date.now() + 5 * 60_000) return "Clock-in can't be in the future.";
  if (clockOutAt) {
    if (clockOutAt <= clockInAt) return "Clock-out must be after clock-in.";
    if (clockOutAt.getTime() > Date.now() + 5 * 60_000) return "Clock-out can't be in the future.";
    if (clockOutAt.getTime() - clockInAt.getTime() > 16 * 3_600_000) return "A visit can't be longer than 16 hours.";
  }
  return null;
}

const OPEN_CONFLICT = "This student already has an open visit that day.";

function revalidateClock(userId: string) {
  revalidatePath("/admin/clock");
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/home");
  revalidatePath("/clock");
}

/** Edit a visit's times (also how staff close a visit someone forgot to clock out of). */
export async function saveVisitAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const row = await db.query.clockSession.findFirst({ where: eq(clockSession.id, str(fd.get("id"))) });
  if (!row) return { error: "Visit not found." };
  const clockInAt = readWallTime(fd, "clockInAt");
  const clockOutAt = readWallTime(fd, "clockOutAt");
  const invalid = validateVisitTimes(clockInAt, clockOutAt);
  if (invalid) return { error: invalid };
  const day = zonedToday(clockInAt!).iso;
  if (!clockOutAt && day !== zonedToday().iso) return { error: "Add a clock-out time for a past day." };

  let updated;
  try {
    [updated] = await db
      .update(clockSession)
      .set({ clockInAt: clockInAt!, clockOutAt, day, editedBy: me.id, staffNote: opt(fd.get("note")) })
      .where(eq(clockSession.id, row.id))
      .returning();
  } catch {
    return { error: OPEN_CONFLICT };
  }
  const pts = await maybeAwardVisitPoints(updated, await getSettings());
  await audit(me.id, "clock.edit", { type: "user", id: row.userId }, {
    visitId: row.id,
    from: { in: row.clockInAt, out: row.clockOutAt },
    to: { in: clockInAt, out: clockOutAt },
  });
  revalidateClock(row.userId);
  return { ok: true, message: pts ? `Visit saved. +${pts} points awarded.` : "Visit saved." };
}

/** Add a visit by hand (e.g. the student's phone died). */
export async function addVisitAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const student = await db.query.user.findFirst({ where: eq(user.id, str(fd.get("userId"))) });
  if (!student || student.role !== "student") return { error: "Pick a student." };
  const clockInAt = readWallTime(fd, "clockInAt");
  const clockOutAt = readWallTime(fd, "clockOutAt");
  if (!clockOutAt) return { error: "Enter a clock-out time." };
  const invalid = validateVisitTimes(clockInAt, clockOutAt);
  if (invalid) return { error: invalid };

  const [row] = await db
    .insert(clockSession)
    .values({
      userId: student.id,
      day: zonedToday(clockInAt!).iso,
      clockInAt: clockInAt!,
      clockOutAt,
      editedBy: me.id,
      staffNote: opt(fd.get("note")),
    })
    .returning();
  const pts = await maybeAwardVisitPoints(row, await getSettings());
  await audit(me.id, "clock.add", { type: "user", id: student.id }, { visitId: row.id, in: clockInAt, out: clockOutAt });
  revalidateClock(student.id);
  return { ok: true, message: pts ? `Visit added. +${pts} points awarded.` : "Visit added." };
}

export async function deleteVisitAction(fd: FormData) {
  const { user: me } = await requireAdmin();
  const row = await db.query.clockSession.findFirst({ where: eq(clockSession.id, str(fd.get("id"))) });
  if (!row) return;
  await db.delete(clockSession).where(eq(clockSession.id, row.id));
  if (row.pointsAwarded > 0) await awardPoints(row.userId, -row.pointsAwarded, "Visit removed by staff", "clock");
  await audit(me.id, "clock.delete", { type: "user", id: row.userId }, { visitId: row.id, in: row.clockInAt, out: row.clockOutAt });
  revalidateClock(row.userId);
}

export async function createTermAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const name = str(fd.get("name"));
  const startsOn = str(fd.get("startsOn"));
  const endsOn = str(fd.get("endsOn"));
  if (!name || !startsOn || !endsOn) return { error: "Name, start and end are required." };
  if (endsOn < startsOn) return { error: "End date is before start date." };
  const makeCurrent = fd.get("isCurrent") === "on";
  if (makeCurrent) await db.update(term).set({ isCurrent: false });
  await db.insert(term).values({ name, startsOn, endsOn, isCurrent: makeCurrent });
  await audit(me.id, "term.create", undefined, { name });
  revalidatePath("/admin/settings");
  return { ok: true, message: "Grading period added." };
}

export async function termOpAction(fd: FormData) {
  const { user: me } = await requireAdmin();
  const id = str(fd.get("id"));
  const op = str(fd.get("op"));
  if (op === "current") {
    await db.update(term).set({ isCurrent: false }).where(ne(term.id, id));
    await db.update(term).set({ isCurrent: true }).where(eq(term.id, id));
  } else if (op === "delete") {
    await db.delete(term).where(eq(term.id, id));
  }
  await audit(me.id, `term.${op}`, { type: "term", id });
  revalidatePath("/admin/settings");
}

export async function createCohortAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const name = str(fd.get("name"));
  if (!name) return { error: "Name the group." };
  await db.insert(cohort).values({ name });
  await audit(me.id, "cohort.create", undefined, { name });
  revalidatePath("/admin/settings");
  return { ok: true, message: "Group added." };
}

export async function deleteCohortAction(fd: FormData) {
  const { user: me } = await requireAdmin();
  const id = str(fd.get("id"));
  await db.delete(cohort).where(eq(cohort.id, id));
  await audit(me.id, "cohort.delete", { type: "cohort", id });
  revalidatePath("/admin/settings");
}

/* ───────────────────────── Reminder emails ───────────────────────── */

export async function sendRemindersAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  if (fd.get("confirm") !== "on") return { error: "Tick the box to confirm you've checked the preview." };
  const force = fd.get("force") === "on";
  const res = await sendReminders({ force });
  await audit(me.id, "reminders.send", undefined, { ...res, force });
  revalidatePath("/admin/reminders");
  const total = res.students + res.admins;
  if (res.failed) {
    return {
      error: `${res.failed} email${res.failed === 1 ? "" : "s"} couldn't be sent${total ? ` (${total} went out)` : ""}: ${res.error ?? "Resend rejected them"}. Check the Resend settings and try again.`,
    };
  }
  if (!total) {
    return { ok: true, message: res.skippedRecent ? "Everyone on the list was emailed recently, so nothing was sent." : "Nobody needs a reminder right now. 🎉" };
  }
  const parts = [`${res.students} student${res.students === 1 ? "" : "s"}`, `${res.admins} admin${res.admins === 1 ? "" : "s"}`];
  return {
    ok: true,
    message: `${res.dev ? "Logged (no email key set)" : "Sent"}: ${parts.join(" and ")}${res.skippedRecent ? ` · ${res.skippedRecent} skipped (emailed recently)` : ""}.`,
  };
}

/** Sends one example of either email to the signed-in admin only. */
export async function sendTestReminderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const kind = str(fd.get("kind"));
  let message: TemplateMessage;
  if (kind === "student") {
    const list = await buildStudentReminders({ withLinks: false });
    const sample = list.find((s) => !s.todos.some((t) => t.key === "activate")) ?? list[0] ?? SAMPLE_STUDENT_REMINDER();
    message = studentNudgeMessage(sample);
  } else {
    const items = await buildAdminDigest();
    message = adminDigestMessage(me, items.length ? items : SAMPLE_DIGEST());
  }
  const res = await sendTemplateBatch([{ ...message, to: me.email, subject: `[Test] ${message.subject}` }]);
  if (!res.accepted.length) return { error: `The test email couldn't be sent: ${res.error ?? "unknown error"}. Check the Resend settings.` };
  await audit(me.id, "reminders.test", undefined, { kind });
  return { ok: true, message: res.dev ? `Logged a test for ${me.email} (no email key set).` : `Test sent to ${me.email}. Check your inbox!` };
}

/* ───────────────────────── Monthly check-in email (+ IGNITE AI announcement) ───────────────────────── */

/** Sends one example of the monthly check-in email to the signed-in admin only. */
export async function sendMonthlyCheckinTestAction(): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  const list = await buildMonthlyCheckinEmails();
  const sample = list[0] ?? { email: me.email, firstName: me.name.split(" ")[0], props: sampleMonthlyCheckin(me.name.split(" ")[0]) };
  const message = monthlyCheckinMessage(sample);
  const res = await sendTemplateBatch([{ ...message, to: me.email, subject: `[Test] ${message.subject}` }]);
  if (!res.accepted.length) return { error: `The test email couldn't be sent: ${res.error ?? "unknown error"}. Check the Resend settings.` };
  await audit(me.id, "monthly_checkin_email.test", undefined, {});
  return { ok: true, message: res.dev ? `Logged a test for ${me.email} (no email key set).` : `Test sent to ${me.email}. Check your inbox!` };
}

/** Emails every student whose monthly check-in needs action. */
export async function sendMonthlyCheckinEmailsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user: me } = await requireAdmin();
  if (fd.get("confirm") !== "on") return { error: "Tick the box to confirm you've checked the preview." };
  const res = await sendMonthlyCheckinEmails({ force: fd.get("force") === "on" });
  await audit(me.id, "monthly_checkin_email.send", undefined, res);
  revalidatePath("/admin/reminders");
  if (res.failed) return { error: `${res.failed} email${res.failed === 1 ? "" : "s"} couldn't be sent${res.sent ? ` (${res.sent} went out)` : ""}: ${res.error ?? "Resend rejected them"}.` };
  if (!res.sent) return { ok: true, message: res.skippedRecent ? "Everyone on the list got this email in the last 3 days, so nothing was sent." : "Nobody needs this email right now. 🎉" };
  return {
    ok: true,
    message: `${res.dev ? "Logged (no email key set)" : "Sent"} to ${res.sent} student${res.sent === 1 ? "" : "s"}${res.skippedRecent ? ` · ${res.skippedRecent} skipped (emailed in the last 3 days)` : ""}.`,
  };
}
