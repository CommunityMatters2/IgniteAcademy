import type { Metadata } from "next";
import { asc, desc, eq } from "drizzle-orm";
import { Check, Clock3, HandHeart, Plus, Wallet } from "lucide-react";
import { LogHoursForm, SubmitTaskForm } from "@/components/app/bucks-forms";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader, Pill, SectionTitle, reviewLabel, reviewTone } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { db } from "@/db";
import { bucksSubmission, bucksTask, serviceHour } from "@/db/schema";
import {
  REPEAT_LABEL,
  formatHours,
  rewardLabel,
  getBucksBalance,
  getBucksHistory,
  getServiceEvents,
  getServiceGoal,
  getServiceHours,
  getTaskStates,
  type BucksTask,
  type TaskState,
} from "@/lib/bucks";
import { prettyDate, zonedToday } from "@/lib/dates";
import { requireStudent } from "@/lib/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "CM2 Bucks" };

const STATE_PILL: Record<TaskState, { tone: "green" | "gold" | "neutral" | "blue"; label: string }> = {
  available: { tone: "blue", label: "Ready" },
  pending: { tone: "gold", label: "In review" },
  done: { tone: "green", label: "Earned ✓" },
  next_month: { tone: "neutral", label: "Again next month" },
};

function TaskCard({ t, state }: { t: BucksTask; state: TaskState }) {
  return (
    <div
      className={cn(
        "flex h-full w-full items-start gap-3 rounded-3xl border p-4 text-left transition-colors",
        state === "available" ? "border-border bg-surface hover:border-gold/60" : "border-border bg-surface/50",
      )}
    >
      <span
        className={cn(
          "flex size-12 shrink-0 items-center justify-center rounded-2xl text-2xl",
          state === "done" ? "bg-brand-soft" : "bg-gold-soft",
        )}
      >
        {t.emoji}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block leading-tight font-semibold">{t.title}</span>
        {t.description && <span className="mt-0.5 block text-xs text-muted">{t.description}</span>}
        <span className="mt-2 flex flex-wrap gap-1.5">
          {t.bucks > 0 && <Pill tone="gold">+{t.bucks} Bucks</Pill>}
          {t.points > 0 && <Pill tone={t.bucks ? "neutral" : "blue"}>+{t.points} pts</Pill>}
          <Pill tone={STATE_PILL[state].tone}>{STATE_PILL[state].label}</Pill>
        </span>
      </span>
    </div>
  );
}

export default async function BucksPage({ searchParams }: PageProps<"/bucks">) {
  const { user } = await requireStudent();
  const tasks = await db.select().from(bucksTask).where(eq(bucksTask.active, true)).orderBy(asc(bucksTask.sortOrder), asc(bucksTask.createdAt));
  const [sp, states, balance, hours, entries, history, submissions, goalInfo, events] = await Promise.all([
    searchParams,
    getTaskStates(user.id, tasks),
    getBucksBalance(user.id),
    getServiceHours(user.id),
    db.select().from(serviceHour).where(eq(serviceHour.userId, user.id)).orderBy(desc(serviceHour.date), desc(serviceHour.createdAt)).limit(20),
    getBucksHistory(user.id, 10),
    db.query.bucksSubmission.findMany({
      where: eq(bucksSubmission.userId, user.id),
      orderBy: desc(bucksSubmission.createdAt),
      with: { task: true },
      limit: 5,
    }),
    getServiceGoal(user.id),
    getServiceEvents(true),
  ]);
  const goal = goalInfo.goal;
  const toGo = goal != null ? Math.max(0, goal - hours.approved) : null;
  const pct = goal ? Math.min(100, Math.round((hours.approved / goal) * 100)) : 0;
  const today = zonedToday().iso;
  const ready = tasks.filter((t) => states.get(t.id) === "available");
  const order: Record<TaskState, number> = { available: 0, pending: 1, next_month: 2, done: 3 };
  const sorted = [...tasks].sort((a, b) => order[states.get(a.id)!] - order[states.get(b.id)!]);
  const pendingCount = submissions.filter((s) => s.status === "pending").length;
  const latestRejected = submissions.find((s) => s.status === "rejected" && states.get(s.taskId) === "available");

  const logHours = (
    <Sheet
      key={`log-${String(sp.log)}`}
      defaultOpen={sp.log === "1"}
      title="Log service hours"
      description="Volunteered somewhere? Log it here. Hours count once staff approve them."
      trigger={
        <Button size="sm" variant="secondary">
          <Plus /> Log hours
        </Button>
      }
    >
      <LogHoursForm today={today} events={events.map((e) => ({ id: e.id, name: e.name, date: e.date, defaultHours: e.defaultHours }))} />
    </Sheet>
  );

  return (
    <div className="animate-rise">
      <PageHeader eyebrow="CM2 Bucks" title="Earn your Bucks" subtitle="Complete tasks, send proof, and stack up CM2 Bucks. 💵" />

      <div className="grid grid-cols-3 gap-3">
        <Card className="bg-gradient-to-br from-gold/25 to-transparent p-4 text-center">
          <Wallet className="mx-auto size-5 text-gold" />
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">{balance}</p>
          <p className="text-[11px] text-muted">CM2 Bucks</p>
        </Card>
        <a href="#service" className="rounded-3xl border border-border bg-surface p-4 text-center">
          <HandHeart className="mx-auto size-5 text-brand" />
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">
            {formatHours(hours.approved)}
            {goal != null && <span className="text-base text-muted">/{formatHours(goal)}</span>}
          </p>
          <p className="text-[11px] text-muted">service hours</p>
        </a>
        <Card className="p-4 text-center">
          <Clock3 className="mx-auto size-5 text-info" />
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">{pendingCount + (hours.pending > 0 ? 1 : 0)}</p>
          <p className="text-[11px] text-muted">in review</p>
        </Card>
      </div>

      {latestRejected && (
        <p className="mt-3 rounded-2xl bg-danger-soft px-4 py-3 text-sm">
          {latestRejected.task.emoji} <b>{latestRejected.task.title}</b> needs another try
          {latestRejected.reviewNote ? `: “${latestRejected.reviewNote}”` : "."} You can send it again below.
        </p>
      )}

      <SectionTitle action={ready.length ? <Pill tone="blue">{ready.length} ready</Pill> : undefined}>Ways to earn</SectionTitle>
      {tasks.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {sorted.map((t) => {
            const state = states.get(t.id)!;
            if (state !== "available") return <TaskCard key={t.id} t={t} state={state} />;
            return (
              <Sheet
                key={`${t.id}-${String(sp.task)}`}
                defaultOpen={sp.task === t.id}
                title={`${t.emoji} ${t.title}`}
                description={`${t.description ? `${t.description} · ` : ""}${rewardLabel(t)} · ${REPEAT_LABEL[t.repeat]}`}
                trigger={
                  <button type="button" className="block w-full">
                    <TaskCard t={t} state={state} />
                  </button>
                }
              >
                <SubmitTaskForm taskId={t.id} proofRequired={t.proofRequired} />
              </Sheet>
            );
          })}
        </div>
      ) : (
        <EmptyState icon="💵" title="New tasks coming soon" body="Check back soon. Staff are setting up ways to earn CM2 Bucks." />
      )}

      <SectionTitle id="service" action={logHours}>
        Community service
      </SectionTitle>
      <Card className="mb-3 p-4">
        <div className="flex items-center gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-2xl">🌱</span>
          <div className="flex-1">
            <p className="font-display text-2xl font-bold tabular-nums">
              {formatHours(hours.approved)}
              {goal != null && <span className="text-muted"> / {formatHours(goal)}</span>}{" "}
              <span className="text-base font-semibold text-muted">hours</span>
            </p>
            <p className="text-xs text-muted">
              {goal == null
                ? "Community service hours approved"
                : toGo === 0
                  ? "Goal reached! Amazing work. 🎉"
                  : `${formatHours(toGo!)} more hour${toGo === 1 ? "" : "s"} to reach your goal`}
              {hours.pending > 0 ? ` · ${formatHours(hours.pending)} waiting for staff` : ""}
            </p>
          </div>
        </div>
        {goal != null && (
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} />
          </div>
        )}
      </Card>
      {entries.length ? (
        <div className="space-y-2">
          {entries.map((h) => (
            <Card key={h.id} className="flex items-center gap-3 p-3.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {h.organization}
                  {h.activity ? <span className="font-normal text-muted"> · {h.activity}</span> : null}
                </p>
                <p className="truncate text-xs text-muted">
                  {prettyDate(h.date, "MMM d, yyyy")} · {formatHours(h.hours)} hr{h.hours === 1 ? "" : "s"}
                  {h.reviewNote ? ` · Staff: ${h.reviewNote}` : ""}
                </p>
              </div>
              <Pill tone={reviewTone(h.status)}>{reviewLabel(h.status)}</Pill>
            </Card>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted">No hours yet. Volunteered somewhere? Tap “Log hours”.</p>
      )}

      {history.length > 0 && (
        <>
          <SectionTitle>Recent Bucks</SectionTitle>
          <Card className="divide-y divide-border p-0">
            {history.map((e) => (
              <div key={e.id} className="flex items-center gap-3 px-4 py-3">
                <span className={cn("flex size-8 items-center justify-center rounded-full", e.amount > 0 ? "bg-brand-soft text-brand" : "bg-surface-2 text-muted")}>
                  {e.amount > 0 ? <Check className="size-4" /> : "🎁"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{e.reason}</p>
                  <p className="text-xs text-muted">{prettyDate(e.createdAt, "MMM d")}</p>
                </div>
                <span className={cn("font-semibold tabular-nums", e.amount > 0 ? "text-brand" : "text-muted")}>
                  {e.amount > 0 ? "+" : ""}
                  {e.amount}
                </span>
              </div>
            ))}
          </Card>
        </>
      )}
    </div>
  );
}
