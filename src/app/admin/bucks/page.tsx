import Link from "next/link";
import type { Metadata } from "next";
import { asc, desc } from "drizzle-orm";
import { CalendarPlus, FileUp, Gift, HandHeart, Pencil, Plus, Send, Trash2 } from "lucide-react";
import {
  AddHoursForm,
  AdjustBucksForm,
  DeleteForm,
  EditHourForm,
  EventForm,
  GiveTaskForm,
  ImportSheetForm,
  LiveToggle,
  ProgramGoalForm,
  RecordEventHoursForm,
  TaskForm,
} from "@/components/admin/bucks-forms";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader, Pill, reviewLabel, reviewTone } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { db } from "@/db";
import { bucksTask, serviceHour } from "@/db/schema";
import { getCohorts, getPendingCounts, getPickableStudents } from "@/lib/admin-data";
import { REPEAT_LABEL, formatHours, rewardLabel, getAllBalances, getCustomGoals, getServiceEvents, getTaskEarnedCounts } from "@/lib/bucks";
import { getSettings } from "@/lib/settings";
import { prettyDate, zonedToday } from "@/lib/dates";
import { requireAdmin } from "@/lib/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "CM2 Bucks" };

const TABS = [
  { key: "tasks", label: "Tasks" },
  { key: "hours", label: "Service hours" },
  { key: "balances", label: "Student balances" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default async function BucksAdmin({ searchParams }: PageProps<"/admin/bucks">) {
  await requireAdmin();
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : "tasks";
  const [students, cohorts, counts] = await Promise.all([getPickableStudents(), getCohorts(), getPendingCounts()]);
  const today = zonedToday().iso;

  return (
    <div className="animate-rise">
      <PageHeader
        title="CM2 Bucks"
        subtitle="Make tasks students can do to earn CM2 Bucks, track community service hours, and record what students spend."
        action={
          <div className="flex flex-wrap gap-2">
            <Sheet title="Spend or adjust Bucks" description="Use “Spend” when a student trades Bucks for a prize." trigger={<Button size="sm" variant="secondary"><Gift /> Spend / adjust</Button>}>
              <AdjustBucksForm students={students} />
            </Sheet>
            <Sheet title="Add service hours" trigger={<Button size="sm" variant="secondary"><HandHeart /> Add hours</Button>}>
              <AddHoursForm students={students} today={today} />
            </Sheet>
          </div>
        }
      />

      {counts.bucks + counts.hours > 0 && (
        <Link href={`/admin/reviews?tab=${counts.bucks ? "bucks" : "hours"}`} className="mb-4 block rounded-2xl bg-gold-soft px-4 py-3 text-sm font-semibold">
          📥 {counts.bucks} task submission{counts.bucks === 1 ? "" : "s"} and {counts.hours} service-hour entr{counts.hours === 1 ? "y" : "ies"} waiting
          in the Review queue →
        </Link>
      )}

      <div className="no-scrollbar mb-6 flex gap-2 overflow-x-auto">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/bucks?tab=${t.key}`}
            className={cn(
              "shrink-0 rounded-full border px-4 py-2 text-sm font-semibold",
              tab === t.key ? "border-brand bg-brand-soft text-fg" : "border-border text-muted hover:text-fg",
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {tab === "tasks" && <Tasks students={students} cohorts={cohorts} />}
      {tab === "hours" && <Hours students={students} cohorts={cohorts} today={today} />}
      {tab === "balances" && <Balances students={students} />}
    </div>
  );
}

async function Tasks({
  students,
  cohorts,
}: {
  students: Awaited<ReturnType<typeof getPickableStudents>>;
  cohorts: { id: string; name: string }[];
}) {
  const [tasks, earned] = await Promise.all([
    db.select().from(bucksTask).orderBy(desc(bucksTask.active), asc(bucksTask.sortOrder), asc(bucksTask.createdAt)),
    getTaskEarnedCounts(),
  ]);
  const live = tasks.filter((t) => t.active).length;
  const pickTasks = tasks.map((t) => ({ id: t.id, title: t.title, emoji: t.emoji, reward: rewardLabel(t, true) }));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          <b className="text-fg">{live} live</b> · {tasks.length - live} draft{tasks.length - live === 1 ? "" : "s"}. Tap{" "}
          <b>DRAFT</b> to make a task live for students.
        </p>
        <div className="flex gap-2">
          <Sheet
            title="Give a task to students"
            description="Award Bucks to several students at once, e.g. everyone with 2 weeks of perfect attendance."
            trigger={<Button size="sm" variant="gold"><Send /> Give to students</Button>}
          >
            <GiveTaskForm tasks={pickTasks} students={students} cohorts={cohorts} />
          </Sheet>
          <Sheet title="New task" trigger={<Button size="sm"><Plus /> New task</Button>}>
            <TaskForm />
          </Sheet>
        </div>
      </div>
      {tasks.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {tasks.map((t) => (
            <Card key={t.id} className={cn("flex items-start gap-3 p-4", !t.active && "bg-surface/60")}>
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gold-soft text-2xl">{t.emoji}</span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{t.title}</p>
                {t.description && <p className="text-xs text-muted">{t.description}</p>}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {t.bucks > 0 && <Pill tone="gold">+{t.bucks} Bucks</Pill>}
                  {t.points > 0 && <Pill tone={t.bucks ? "neutral" : "blue"}>+{t.points} pts</Pill>}
                  {!t.bucks && <Pill>Points only</Pill>}
                  {!t.points && <Pill>Bucks only</Pill>}
                  <Pill tone="blue">{REPEAT_LABEL[t.repeat]}</Pill>
                  {t.proofRequired && <Pill>📷 Proof</Pill>}
                  <Pill>{earned.get(t.id) ?? 0} earned</Pill>
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <LiveToggle id={t.id} active={t.active} />
                <div className="flex">
                  <Sheet title={`Give: ${t.title}`} trigger={<Button size="icon-sm" variant="ghost" aria-label="Give to students"><Send /></Button>}>
                    <GiveTaskForm tasks={pickTasks} students={students} cohorts={cohorts} defaultTaskId={t.id} />
                  </Sheet>
                  <Sheet title={`Edit task`} trigger={<Button size="icon-sm" variant="ghost" aria-label="Edit"><Pencil /></Button>}>
                    <TaskForm t={t} />
                  </Sheet>
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState icon="💵" title="No tasks yet" body="Tap “New task” to make the first way to earn CM2 Bucks." />
      )}
    </>
  );
}

type Students = Awaited<ReturnType<typeof getPickableStudents>>;

async function Hours({ students, cohorts, today }: { students: Students; cohorts: { id: string; name: string }[]; today: string }) {
  const [settings, events, balances, customGoals, rows] = await Promise.all([
    getSettings(),
    getServiceEvents(),
    getAllBalances(),
    getCustomGoals(),
    db.query.serviceHour.findMany({
      orderBy: [desc(serviceHour.date), desc(serviceHour.createdAt)],
      with: { user: true },
      limit: 300,
    }),
  ]);
  const programGoal = settings.serviceHoursGoal;
  const eventRows = events.map((e) => ({ id: e.id, name: e.name, date: e.date, defaultHours: e.defaultHours, active: e.active }));
  const eventOptions = events.map((e) => ({ id: e.id, name: e.name }));
  const perEvent = new Map<string, { students: number; hours: number }>();
  for (const r of rows) {
    if (!r.eventId || r.status !== "approved") continue;
    const cur = perEvent.get(r.eventId) ?? { students: 0, hours: 0 };
    perEvent.set(r.eventId, { students: cur.students + 1, hours: cur.hours + r.hours });
  }
  const table = students
    .map((s) => {
      const done = balances.hours.get(s.id) ?? 0;
      const goal = customGoals.get(s.id) ?? programGoal;
      return { ...s, done, goal, custom: customGoals.has(s.id), toGo: goal != null ? Math.max(0, goal - done) : null };
    })
    .sort((a, b) => b.done - a.done || a.name.localeCompare(b.name));
  const total = table.reduce((n, s) => n + s.done, 0);

  return (
    <div className="space-y-8">
      <Card className="space-y-2">
        <p className="font-semibold">Hours goal</p>
        <p className="text-sm text-muted">
          Students see their hours toward this goal on their account. You can give a student a different goal from their profile.
        </p>
        <ProgramGoalForm goal={programGoal} />
      </Card>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold">Events ({events.length})</h2>
          <div className="flex flex-wrap gap-2">
            <Sheet title="Import hours sheet" description="Add hours from your Excel sheet." trigger={<Button size="sm" variant="secondary"><FileUp /> Import sheet</Button>}>
              <ImportSheetForm />
            </Sheet>
            <Sheet title="Record hours for an event" description="Check off everyone who helped." trigger={<Button size="sm" variant="gold"><CalendarPlus /> Record hours</Button>}>
              <RecordEventHoursForm events={eventRows} students={students} cohorts={cohorts} today={today} />
            </Sheet>
            <Sheet title="New event" trigger={<Button size="sm"><Plus /> New event</Button>}>
              <EventForm />
            </Sheet>
          </div>
        </div>
        {events.length ? (
          <Card className="divide-y divide-border p-0">
            {events.map((e) => {
              const st = perEvent.get(e.id);
              return (
                <div key={e.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{e.name}</p>
                    <p className="text-xs text-muted">
                      {e.date ? prettyDate(e.date, "EEE, MMM d, yyyy") : <span className="text-gold">Date not set</span>} · {st?.students ?? 0} student
                      {st?.students === 1 ? "" : "s"} · {formatHours(st?.hours ?? 0)} hrs
                    </p>
                  </div>
                  {!e.active && <Pill>Hidden</Pill>}
                  <Sheet title={`Record hours: ${e.name}`} trigger={<Button size="icon-sm" variant="ghost" aria-label="Record hours"><CalendarPlus /></Button>}>
                    <RecordEventHoursForm events={eventRows} students={students} cohorts={cohorts} defaultEventId={e.id} today={today} />
                  </Sheet>
                  <Sheet title="Edit event" trigger={<Button size="icon-sm" variant="ghost" aria-label="Edit event"><Pencil /></Button>}>
                    <EventForm e={eventRows.find((x) => x.id === e.id)} />
                  </Sheet>
                  <Sheet title={`Delete “${e.name}”?`} trigger={<Button size="icon-sm" variant="danger-ghost" aria-label="Delete event"><Trash2 /></Button>}>
                    <DeleteForm kind="event" id={e.id} label="The event is removed from the list. Hours students already have for it are kept." />
                  </Sheet>
                </div>
              );
            })}
          </Card>
        ) : (
          <EmptyState icon="📅" title="No events yet" body="Add events like First Friday or CropWalk, then record hours for everyone who came." />
        )}
      </section>

      <section>
        <h2 className="mb-3 font-display text-lg font-semibold">
          Students · {formatHours(total)} total hours
        </h2>
        <Card className="divide-y divide-border p-0">
          <div className="flex items-center gap-3 px-4 py-2 text-xs font-semibold text-muted uppercase">
            <span className="flex-1">Student</span>
            <span className="w-16 text-right">Done</span>
            <span className="w-16 text-right">Goal</span>
            <span className="w-16 text-right">To go</span>
          </div>
          {table.map((s) => (
            <Link key={s.id} href={`/admin/users/${s.id}#service`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{s.name}</span>
              <span className="w-16 text-right font-semibold tabular-nums">{formatHours(s.done)}</span>
              <span className="w-16 text-right tabular-nums text-muted">
                {s.goal != null ? formatHours(s.goal) : "—"}
                {s.custom && <span title="Custom goal">*</span>}
              </span>
              <span className={cn("w-16 text-right tabular-nums", s.toGo === 0 ? "font-semibold text-brand" : "")}>
                {s.toGo == null ? "—" : s.toGo === 0 ? "✓" : formatHours(s.toGo)}
              </span>
            </Link>
          ))}
        </Card>
        <p className="mt-2 text-xs text-muted">* custom goal for that student. Only approved hours count.</p>
      </section>

      <section>
        <h2 className="mb-3 font-display text-lg font-semibold">All entries</h2>
        {rows.length ? (
          <Card className="divide-y divide-border p-0">
            {rows.map((h) => (
              <div key={h.id} className="flex items-center gap-2 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <Link href={`/admin/users/${h.userId}#service`} className="block truncate text-sm font-semibold hover:underline">
                    {h.user.name}
                  </Link>
                  <p className="truncate text-xs text-muted">
                    {h.organization}
                    {h.activity ? ` · ${h.activity}` : ""} · {prettyDate(h.date, "MMM d, yyyy")}
                  </p>
                </div>
                <span className="font-semibold tabular-nums">{formatHours(h.hours)}h</span>
                {h.status !== "approved" && <Pill tone={reviewTone(h.status)}>{reviewLabel(h.status)}</Pill>}
                <Sheet title={`Edit hours: ${h.user.name}`} trigger={<Button size="icon-sm" variant="ghost" aria-label="Edit entry"><Pencil /></Button>}>
                  <EditHourForm h={h} events={eventOptions} />
                </Sheet>
                <Sheet title="Delete this entry?" trigger={<Button size="icon-sm" variant="danger-ghost" aria-label="Delete entry"><Trash2 /></Button>}>
                  <DeleteForm kind="hour" id={h.id} label={`${formatHours(h.hours)} hours for ${h.user.name} at ${h.organization} on ${prettyDate(h.date, "MMM d, yyyy")}.`} />
                </Sheet>
              </div>
            ))}
          </Card>
        ) : (
          <EmptyState icon="🌱" title="No service hours yet" />
        )}
      </section>
    </div>
  );
}

async function Balances({ students }: { students: Students }) {
  const { bucks, hours } = await getAllBalances();
  const rows = [...students].sort((a, b) => (bucks.get(b.id) ?? 0) - (bucks.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  if (!rows.length) return <EmptyState icon="👥" title="No students yet" />;
  return (
    <Card className="divide-y divide-border p-0">
      <div className="flex items-center gap-3 px-4 py-2 text-xs font-semibold text-muted uppercase">
        <span className="flex-1">Student</span>
        <span className="w-20 text-right">Bucks</span>
        <span className="w-20 text-right">Service hrs</span>
        <span className="w-9" />
      </div>
      {rows.map((s) => (
        <div key={s.id} className="flex items-center gap-3 px-4 py-2.5">
          <Link href={`/admin/users/${s.id}`} className="min-w-0 flex-1 truncate text-sm font-semibold hover:underline">
            {s.name}
          </Link>
          <span className="w-20 text-right font-semibold tabular-nums text-gold">{bucks.get(s.id) ?? 0}</span>
          <span className="w-20 text-right tabular-nums">{formatHours(hours.get(s.id) ?? 0)}</span>
          <Sheet title={`Spend or adjust: ${s.name}`} trigger={<Button size="icon-sm" variant="ghost" aria-label="Spend or adjust"><Gift /></Button>}>
            <AdjustBucksForm userId={s.id} />
          </Sheet>
        </div>
      ))}
    </Card>
  );
}
