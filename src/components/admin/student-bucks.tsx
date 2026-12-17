import { desc, eq } from "drizzle-orm";
import { Pencil, Trash2 } from "lucide-react";
import { AddHoursForm, AdjustBucksForm, DeleteForm, EditHourForm, StudentGoalForm } from "@/components/admin/bucks-forms";
import { Button } from "@/components/ui/button";
import { Card, Eyebrow, Pill, reviewLabel, reviewTone } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { db } from "@/db";
import { serviceHour } from "@/db/schema";
import { formatHours, getBucksBalance, getBucksHistory, getServiceEvents, getServiceGoal, getServiceHours } from "@/lib/bucks";
import { prettyDate } from "@/lib/dates";

/** CM2 Bucks balance + community service hours on the admin student page. */
export async function StudentBucksCard({ userId, today }: { userId: string; today: string }) {
  const [balance, hours, history, entries, goal, events] = await Promise.all([
    getBucksBalance(userId),
    getServiceHours(userId),
    getBucksHistory(userId, 6),
    db.select().from(serviceHour).where(eq(serviceHour.userId, userId)).orderBy(desc(serviceHour.date)).limit(50),
    getServiceGoal(userId),
    getServiceEvents(),
  ]);
  const eventOptions = events.map((e) => ({ id: e.id, name: e.name }));
  return (
    <Card id="service" className="scroll-mt-20">
      <Eyebrow className="mb-3">CM2 Bucks & service</Eyebrow>
      <div className="flex gap-6">
        <div>
          <p className="font-display text-3xl font-bold text-gold">{balance}</p>
          <p className="text-xs text-muted">CM2 Bucks</p>
        </div>
        <div>
          <p className="font-display text-3xl font-bold">
            {formatHours(hours.approved)}
            {goal.goal != null && <span className="text-lg text-muted"> / {formatHours(goal.goal)}</span>}
          </p>
          <p className="text-xs text-muted">
            service hours{goal.custom ? " (custom goal)" : ""}
            {hours.pending ? ` · +${formatHours(hours.pending)} pending` : ""}
          </p>
        </div>
      </div>
      {history.length > 0 && (
        <ul className="mt-4 space-y-1.5 text-sm">
          {history.map((e) => (
            <li key={e.id} className="flex justify-between gap-2">
              <span className="truncate text-muted">{e.reason}</span>
              <span className={e.amount > 0 ? "font-semibold text-brand" : "font-semibold text-danger"}>
                {e.amount > 0 ? "+" : ""}
                {e.amount}
              </span>
            </li>
          ))}
        </ul>
      )}
      {entries.length > 0 && (
        <ul className="mt-4 max-h-80 space-y-1 overflow-y-auto border-t border-border pt-3 text-sm">
          {entries.map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-1">
              <span className="min-w-0 flex-1 truncate text-muted">
                🌱 {h.organization} · {prettyDate(h.date, "M/d/yy")}
              </span>
              <span className="font-semibold">{formatHours(h.hours)}h</span>
              {h.status !== "approved" && <Pill tone={reviewTone(h.status)}>{reviewLabel(h.status)}</Pill>}
              <Sheet title="Edit hours" trigger={<Button size="icon-sm" variant="ghost" aria-label="Edit entry"><Pencil /></Button>}>
                <EditHourForm h={h} events={eventOptions} />
              </Sheet>
              <Sheet title="Delete this entry?" trigger={<Button size="icon-sm" variant="danger-ghost" aria-label="Delete entry"><Trash2 /></Button>}>
                <DeleteForm kind="hour" id={h.id} label={`${formatHours(h.hours)} hours at ${h.organization} on ${prettyDate(h.date, "MMM d, yyyy")}.`} />
              </Sheet>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex gap-2">
        <Sheet title="Spend or adjust Bucks" trigger={<Button size="sm" variant="secondary" className="flex-1">Spend / adjust</Button>}>
          <AdjustBucksForm userId={userId} />
        </Sheet>
        <Sheet title="Add service hours" trigger={<Button size="sm" variant="secondary" className="flex-1">Add hours</Button>}>
          <AddHoursForm userId={userId} today={today} />
        </Sheet>
        <Sheet title="Hours goal" trigger={<Button size="sm" variant="secondary" className="flex-1">Set goal</Button>}>
          <StudentGoalForm userId={userId} goal={goal.custom ? goal.goal : null} programGoal={goal.programGoal} />
        </Sheet>
      </div>
    </Card>
  );
}
