import "server-only";
import { asc, count, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  attendanceCheckin,
  badgeClaim,
  bucksSubmission,
  cohort,
  helpRequest,
  invite,
  profile,
  reportCard,
  schoolCheckin,
  serviceHour,
  user,
} from "@/db/schema";

export async function getStudents() {
  return db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      banned: user.banned,
      createdAt: user.createdAt,
      emailVerified: user.emailVerified,
      school: profile.school,
      gradeLevel: profile.gradeLevel,
      cohortId: profile.cohortId,
      avatarKey: profile.avatarKey,
      onboardedAt: profile.onboardedAt,
      birthday: profile.birthday,
      preferredName: profile.preferredName,
      schoolStatus: profile.schoolStatus,
    })
    .from(user)
    .leftJoin(profile, eq(profile.userId, user.id))
    .orderBy(asc(user.name));
}

export async function getPendingCounts() {
  const [[monthly], [cards], [checkins], [claims], [help], [bucks], [hours]] = await Promise.all([
    db.select({ n: count() }).from(schoolCheckin).where(eq(schoolCheckin.status, "pending")),
    db.select({ n: count() }).from(reportCard).where(eq(reportCard.status, "pending")),
    db.select({ n: count() }).from(attendanceCheckin).where(eq(attendanceCheckin.status, "pending")),
    db.select({ n: count() }).from(badgeClaim).where(eq(badgeClaim.status, "pending")),
    db.select({ n: count() }).from(helpRequest).where(eq(helpRequest.status, "open")),
    db.select({ n: count() }).from(bucksSubmission).where(eq(bucksSubmission.status, "pending")),
    db.select({ n: count() }).from(serviceHour).where(eq(serviceHour.status, "pending")),
  ]);
  return {
    monthly: monthly.n,
    /** Retired uploads still waiting from before the monthly check-in. */
    cards: cards.n,
    checkins: checkins.n,
    claims: claims.n,
    help: help.n,
    bucks: bucks.n,
    hours: hours.n,
    total: monthly.n + cards.n + checkins.n + claims.n + bucks.n + hours.n,
  };
}

export async function getCohorts() {
  return db.select().from(cohort).orderBy(asc(cohort.name));
}

export async function getAcceptedInviteUserIds() {
  const rows = await db.select({ userId: invite.userId, acceptedAt: invite.acceptedAt }).from(invite);
  return new Set(rows.filter((r) => r.acceptedAt).map((r) => r.userId));
}

/** Active students for pickers (e.g. sending a form to specific people). */
export async function getPickableStudents() {
  const all = await getStudents();
  return all
    .filter((s) => (s.role ?? "student") === "student" && !s.banned)
    .map((s) => ({ id: s.id, name: s.name, cohortId: s.cohortId, school: s.school }));
}
