import "server-only";
import { and, asc, desc, eq, ne, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { bucksEvent, bucksSubmission, bucksTask, profile, serviceEvent, serviceHour } from "@/db/schema";
import { getSettings } from "@/lib/settings";
import { currentMonth } from "@/lib/dates";

export type BucksTask = typeof bucksTask.$inferSelect;
/** Where a student stands on one task. */
export type TaskState = "available" | "pending" | "done" | "next_month";

export const REPEAT_LABEL = { once: "One time", monthly: "Once a month", unlimited: "Every time" } as const;

export async function getBucksBalance(userId: string) {
  const [row] = await db.select({ n: sum(bucksEvent.amount) }).from(bucksEvent).where(eq(bucksEvent.userId, userId));
  return Number(row?.n ?? 0);
}

export async function getServiceHours(userId: string) {
  const rows = await db
    .select({ status: serviceHour.status, n: sum(serviceHour.hours) })
    .from(serviceHour)
    .where(eq(serviceHour.userId, userId))
    .groupBy(serviceHour.status);
  const of = (s: string) => Number(rows.find((r) => r.status === s)?.n ?? 0);
  return { approved: of("approved"), pending: of("pending") };
}

export function formatHours(h: number) {
  return Number.isInteger(h) ? String(h) : h.toFixed(2).replace(/0$/, "");
}

/** What a task pays: "+25 CM2 Bucks · +10 points", "+10 points" or "+25 CM2 Bucks". */
export function rewardLabel(t: { bucks: number; points: number }, short = false) {
  const parts = [];
  if (t.bucks > 0) parts.push(`+${t.bucks} ${short ? "Bucks" : "CM2 Bucks"}`);
  if (t.points > 0) parts.push(`+${t.points} ${short ? "pts" : "points"}`);
  return parts.join(" · ");
}

export async function awardBucks(opts: {
  userId: string;
  amount: number;
  reason: string;
  source: "task" | "manual" | "redeem";
  taskId?: string | null;
  by?: string | null;
}) {
  // A 0-Bucks row is still written for tasks: it records that the task was completed
  // (for one-time / monthly limits) even when the task only gives points.
  if (!opts.amount && opts.source !== "task") return;
  await db.insert(bucksEvent).values({
    userId: opts.userId,
    amount: opts.amount,
    reason: opts.reason,
    source: opts.source,
    taskId: opts.taskId ?? null,
    month: currentMonth(),
    createdBy: opts.by ?? null,
  });
}

/** Status of every task for one student, from their pending submissions and past awards. */
export async function getTaskStates(userId: string, tasks: BucksTask[]) {
  const [pending, earned] = await Promise.all([
    db
      .select({ taskId: bucksSubmission.taskId })
      .from(bucksSubmission)
      .where(and(eq(bucksSubmission.userId, userId), eq(bucksSubmission.status, "pending"))),
    db
      .select({ taskId: bucksEvent.taskId, month: bucksEvent.month })
      .from(bucksEvent)
      .where(and(eq(bucksEvent.userId, userId), eq(bucksEvent.source, "task"))),
  ]);
  const month = currentMonth();
  const pendingSet = new Set(pending.map((p) => p.taskId));
  const states = new Map<string, TaskState>();
  for (const t of tasks) {
    const hits = earned.filter((e) => e.taskId === t.id);
    let s: TaskState = "available";
    if (pendingSet.has(t.id)) s = "pending";
    else if (t.repeat === "once" && hits.length) s = "done";
    else if (t.repeat === "monthly" && hits.some((h) => h.month === month)) s = "next_month";
    states.set(t.id, s);
  }
  return states;
}

export async function getTaskState(userId: string, task: BucksTask) {
  return (await getTaskStates(userId, [task])).get(task.id) ?? "available";
}

export async function getBucksHistory(userId: string, limit = 10) {
  return db
    .select()
    .from(bucksEvent)
    .where(and(eq(bucksEvent.userId, userId), ne(bucksEvent.amount, 0)))
    .orderBy(desc(bucksEvent.createdAt))
    .limit(limit);
}

/** Bucks balance and approved service hours for every user (admin tables). */
export async function getAllBalances() {
  const [bucks, hours] = await Promise.all([
    db.select({ userId: bucksEvent.userId, n: sum(bucksEvent.amount) }).from(bucksEvent).groupBy(bucksEvent.userId),
    db
      .select({ userId: serviceHour.userId, n: sum(serviceHour.hours) })
      .from(serviceHour)
      .where(eq(serviceHour.status, "approved"))
      .groupBy(serviceHour.userId),
  ]);
  return {
    bucks: new Map(bucks.map((b) => [b.userId, Number(b.n ?? 0)])),
    hours: new Map(hours.map((h) => [h.userId, Number(h.n ?? 0)])),
  };
}

/** How many students have earned each task (admin task list). */
export async function getTaskEarnedCounts() {
  const rows = await db
    .select({ taskId: bucksEvent.taskId, n: sql<number>`count(distinct ${bucksEvent.userId})::int` })
    .from(bucksEvent)
    .where(eq(bucksEvent.source, "task"))
    .groupBy(bucksEvent.taskId);
  return new Map(rows.map((r) => [r.taskId, r.n]));
}

/* ───────────── Community service goal & events ───────────── */

/** A student's hours goal: their own override, else the program-wide goal, else null (no goal). */
export async function getServiceGoal(userId: string) {
  const [p, s] = await Promise.all([db.query.profile.findFirst({ where: eq(profile.userId, userId) }), getSettings()]);
  const custom = p?.serviceHoursGoal ?? null;
  return { goal: custom ?? s.serviceHoursGoal, custom: custom != null, programGoal: s.serviceHoursGoal };
}

/** Every student's custom goal (admin tables). */
export async function getCustomGoals() {
  const rows = await db
    .select({ userId: profile.userId, goal: profile.serviceHoursGoal })
    .from(profile)
    .where(sql`${profile.serviceHoursGoal} is not null`);
  return new Map(rows.map((r) => [r.userId, r.goal!]));
}

export async function getServiceEvents(activeOnly = false) {
  return db
    .select()
    .from(serviceEvent)
    .where(activeOnly ? eq(serviceEvent.active, true) : undefined)
    .orderBy(sql`${serviceEvent.date} desc nulls last`, asc(serviceEvent.name));
}

export type ServiceEvent = typeof serviceEvent.$inferSelect;
