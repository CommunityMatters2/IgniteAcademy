import Link from "next/link";
import type { Metadata } from "next";
import { asc, desc } from "drizzle-orm";
import { Gift, HandHeart, Pencil, Plus, Send } from "lucide-react";
import { AddHoursForm, AdjustBucksForm, GiveTaskForm, LiveToggle, TaskForm } from "@/components/admin/bucks-forms";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader, Pill, reviewLabel, reviewTone } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { db } from "@/db";
import { bucksTask, serviceHour } from "@/db/schema";
import { getCohorts, getPendingCounts, getPickableStudents } from "@/lib/admin-data";
import { REPEAT_LABEL, formatHours, getAllBalances, getTaskEarnedCounts } from "@/lib/bucks";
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
      {tab === "hours" && <Hours />}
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
  const pickTasks = tasks.map((t) => ({ id: t.id, title: t.title, emoji: t.emoji, bucks: t.bucks }));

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
                  <Pill tone="gold">+{t.bucks} Bucks</Pill>
                  {t.points > 0 && <Pill>+{t.points} pts</Pill>}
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

async function Hours() {
  const rows = await db.query.serviceHour.findMany({
    orderBy: [desc(serviceHour.date), desc(serviceHour.createdAt)],
    with: { user: true },
    limit: 100,
  });
  if (!rows.length) return <EmptyState icon="🌱" title="No service hours yet" body="Students log hours from their CM2 Bucks page, or you can add them." />;
  return (
    <Card className="divide-y divide-border p-0">
      {rows.map((h) => (
        <div key={h.id} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <Link href={`/admin/users/${h.userId}`} className="block truncate text-sm font-semibold hover:underline">
              {h.user.name}
            </Link>
            <p className="truncate text-xs text-muted">
              {h.organization}
              {h.activity ? ` · ${h.activity}` : ""} · {prettyDate(h.date, "MMM d, yyyy")}
              {h.createdBy ? " · added by staff" : ""}
            </p>
          </div>
          <span className="font-semibold tabular-nums">{formatHours(h.hours)} h</span>
          <Pill tone={reviewTone(h.status)}>{reviewLabel(h.status)}</Pill>
        </div>
      ))}
    </Card>
  );
}

async function Balances({ students }: { students: Awaited<ReturnType<typeof getPickableStudents>> }) {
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
