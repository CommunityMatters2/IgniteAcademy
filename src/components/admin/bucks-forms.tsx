"use client";

import { useState } from "react";
import { AdminForm } from "@/components/admin/admin-forms";
import { StudentPicker, type PickStudent } from "@/components/admin/student-picker";
import { Field, FormShell, Input, Select, SubmitButton, Switch, Textarea, useFormAction } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import {
  addServiceHoursAction,
  adjustBucksAction,
  deleteServiceEventAction,
  deleteServiceHourAction,
  giveTaskToStudentsAction,
  importServiceSheetAction,
  recordEventHoursAction,
  saveBucksTaskAction,
  saveServiceEventAction,
  saveServiceGoalAction,
  setStudentServiceGoalAction,
  toggleBucksTaskAction,
  updateServiceHourAction,
} from "@/actions/admin";

type Task = {
  id: string;
  title: string;
  description: string;
  emoji: string;
  bucks: number;
  points: number;
  proofRequired: boolean;
  repeat: "once" | "monthly" | "unlimited";
  active: boolean;
  sortOrder: number;
};

export function TaskForm({ t }: { t?: Task }) {
  return (
    <AdminForm action={saveBucksTaskAction} className="space-y-4" resetOnSuccess={!t}>
      {t && <input type="hidden" name="id" value={t.id} />}
      <div className="grid grid-cols-[80px_1fr] gap-3">
        <Field label="Emoji">
          <Input name="emoji" defaultValue={t?.emoji ?? "💵"} maxLength={4} className="text-center text-2xl" />
        </Field>
        <Field label="Task">
          <Input name="title" required maxLength={120} defaultValue={t?.title} placeholder="Selfie with your guidance counselor" />
        </Field>
      </div>
      <Field label="How to do it" hint="Students see this. Say what proof to send.">
        <Textarea
          name="description"
          rows={2}
          maxLength={500}
          defaultValue={t?.description}
          placeholder="Snap a photo with your counselor and upload it."
        />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="CM2 Bucks" hint="0 = no Bucks">
          <Input name="bucks" type="number" min={0} max={1000} required defaultValue={t?.bucks ?? 25} />
        </Field>
        <Field label="Points" hint="0 = no points">
          <Input name="points" type="number" min={0} max={500} defaultValue={t?.points ?? 0} />
        </Field>
        <Field label="Order" hint="Lower = first">
          <Input name="sortOrder" type="number" min={0} max={999} defaultValue={t?.sortOrder ?? 0} />
        </Field>
      </div>
      <Field label="How often can a student earn it?">
        <Select name="repeat" defaultValue={t?.repeat ?? "once"}>
          <option value="once">One time only</option>
          <option value="monthly">Once a month</option>
          <option value="unlimited">Every time (no limit)</option>
        </Select>
      </Field>
      <Switch name="proofRequired" defaultChecked={t?.proofRequired ?? true} label="Photo proof required" description="Students must upload a photo or screenshot." />
      <Switch name="active" defaultChecked={t?.active ?? false} label="Live" description="Off = draft. Only live tasks show to students." />
      <SubmitButton block>Save task</SubmitButton>
    </AdminForm>
  );
}

export function LiveToggle({ id, active }: { id: string; active: boolean }) {
  return (
    <AdminForm action={toggleBucksTaskAction}>
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        title={active ? "Live: tap to make it a draft" : "Draft: tap to make it live"}
        className={cn(
          "flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold transition-colors",
          active ? "bg-brand text-brand-fg" : "bg-surface-3 text-muted hover:text-fg",
        )}
      >
        <span className={cn("size-2 rounded-full", active ? "bg-brand-fg" : "bg-muted")} />
        {active ? "LIVE" : "DRAFT"}
      </button>
    </AdminForm>
  );
}

export function GiveTaskForm({
  tasks,
  students,
  cohorts,
  defaultTaskId,
}: {
  tasks: { id: string; title: string; emoji: string; reward: string }[];
  students: PickStudent[];
  cohorts: { id: string; name: string }[];
  defaultTaskId?: string;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <AdminForm action={giveTaskToStudentsAction} className="space-y-4" resetOnSuccess>
      <Field label="Task">
        <Select name="taskId" required defaultValue={defaultTaskId ?? ""}>
          <option value="" disabled>
            Pick a task
          </option>
          {tasks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.emoji} {t.title} ({t.reward})
            </option>
          ))}
        </Select>
      </Field>
      <StudentPicker name="userIds" students={students} cohorts={cohorts} selected={picked} onChange={setPicked} />
      <Field label="Note to students (optional)">
        <Input name="note" maxLength={200} placeholder="Great job this week! 🔥" />
      </Field>
      <SubmitButton block variant="gold" disabled={!picked.length}>
        Give to {picked.length || "…"} student{picked.length === 1 ? "" : "s"}
      </SubmitButton>
    </AdminForm>
  );
}

function StudentSelect({ students, userId }: { students: { id: string; name: string }[]; userId?: string }) {
  if (userId) return <input type="hidden" name="userId" value={userId} />;
  return (
    <Field label="Student">
      <Select name="userId" required defaultValue="">
        <option value="" disabled>
          Pick a student
        </option>
        {students.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function AdjustBucksForm({ students = [], userId }: { students?: { id: string; name: string }[]; userId?: string }) {
  const [kind, setKind] = useState<"redeem" | "add" | "remove">("redeem");
  return (
    <AdminForm action={adjustBucksAction} className="space-y-4" resetOnSuccess>
      <StudentSelect students={students} userId={userId} />
      <input type="hidden" name="kind" value={kind === "redeem" ? "redeem" : "manual"} />
      <input type="hidden" name="direction" value={kind === "remove" ? "remove" : "add"} />
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["redeem", "🎁 Spend"],
            ["add", "➕ Add"],
            ["remove", "➖ Remove"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={cn(
              "rounded-2xl border px-3 py-2 text-sm font-semibold",
              kind === k ? "border-brand bg-brand-soft" : "border-border text-muted",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <Field label="How many CM2 Bucks?">
        <Input name="amount" type="number" min={1} max={1000} required placeholder="50" />
      </Field>
      <Field label={kind === "redeem" ? "What did they get?" : "Reason"}>
        <Input
          name="reason"
          required
          maxLength={200}
          placeholder={kind === "redeem" ? "IGNITE hoodie" : kind === "add" ? "Helped set up the event" : "Fixing a mistake"}
        />
      </Field>
      <SubmitButton block variant={kind === "redeem" ? "gold" : "primary"}>
        {kind === "redeem" ? "Spend Bucks" : kind === "add" ? "Add Bucks" : "Remove Bucks"}
      </SubmitButton>
    </AdminForm>
  );
}

export function AddHoursForm({ students = [], userId, today }: { students?: { id: string; name: string }[]; userId?: string; today: string }) {
  return (
    <AdminForm action={addServiceHoursAction} className="space-y-4" resetOnSuccess>
      <StudentSelect students={students} userId={userId} />
      <Field label="Organization">
        <Input name="organization" required maxLength={120} placeholder="Hope Food Pantry" />
      </Field>
      <Field label="Activity (optional)">
        <Input name="activity" maxLength={200} placeholder="Packed food boxes" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date">
          <Input name="date" type="date" required max={today} defaultValue={today} />
        </Field>
        <Field label="Hours">
          <Input name="hours" type="number" required min={0.25} max={24} step={0.25} placeholder="2" />
        </Field>
      </div>
      <p className="text-xs text-muted">Hours you add are approved right away.</p>
      <SubmitButton block>Add hours 🌱</SubmitButton>
    </AdminForm>
  );
}

/* ───────────── Service events, entries & goals ───────────── */

type EventRow = { id: string; name: string; date: string | null; defaultHours: number; active: boolean };

export function EventForm({ e }: { e?: EventRow }) {
  return (
    <AdminForm action={saveServiceEventAction} className="space-y-4" resetOnSuccess={!e}>
      {e && <input type="hidden" name="id" value={e.id} />}
      <Field label="Event name">
        <Input name="name" required maxLength={120} defaultValue={e?.name} placeholder="First Friday 01/2027" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" hint="Leave blank if not set yet">
          <Input name="date" type="date" defaultValue={e?.date ?? ""} />
        </Field>
        <Field label="Usual hours">
          <Input name="defaultHours" type="number" min={0.25} max={24} step={0.25} required defaultValue={e?.defaultHours ?? 2} />
        </Field>
      </div>
      <Switch
        name="active"
        defaultChecked={e?.active ?? true}
        label="Students can pick it"
        description="Shows in the event list when students log hours."
      />
      {e && <p className="text-xs text-muted">Changing the name or date also updates hours already recorded for this event.</p>}
      <SubmitButton block>Save event</SubmitButton>
    </AdminForm>
  );
}

export function DeleteForm({
  kind,
  id,
  label,
}: {
  kind: "event" | "hour";
  id: string;
  label: string;
}) {
  return (
    <AdminForm action={kind === "event" ? deleteServiceEventAction : deleteServiceHourAction} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <p className="text-sm text-muted">{label}</p>
      <SubmitButton block variant="danger" pendingText="Deleting…">
        Yes, delete
      </SubmitButton>
    </AdminForm>
  );
}

export function RecordEventHoursForm({
  events,
  students,
  cohorts,
  defaultEventId,
  today,
}: {
  events: EventRow[];
  students: PickStudent[];
  cohorts: { id: string; name: string }[];
  defaultEventId?: string;
  today: string;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [eventId, setEventId] = useState(defaultEventId ?? "");
  const ev = events.find((e) => e.id === eventId);
  return (
    <AdminForm action={recordEventHoursAction} className="space-y-4" resetOnSuccess>
      <Field label="Event">
        <Select name="eventId" required value={eventId} onChange={(e) => setEventId(e.target.value)}>
          <option value="" disabled>
            Pick an event
          </option>
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3" key={eventId}>
        <Field label="Hours each">
          <Input name="hours" type="number" min={0.25} max={24} step={0.25} required defaultValue={ev?.defaultHours ?? 2} />
        </Field>
        <Field label="Date">
          <Input name="date" type="date" required max={today} defaultValue={ev?.date ?? today} />
        </Field>
      </div>
      <StudentPicker name="userIds" students={students} cohorts={cohorts} selected={picked} onChange={setPicked} />
      <p className="text-xs text-muted">Students who already have hours for this event are skipped. The hours are approved right away.</p>
      <SubmitButton block disabled={!picked.length}>
        Add hours for {picked.length || "…"} student{picked.length === 1 ? "" : "s"} 🌱
      </SubmitButton>
    </AdminForm>
  );
}

export type HourRow = {
  id: string;
  organization: string;
  activity: string | null;
  eventId: string | null;
  date: string;
  hours: number;
  status: "pending" | "approved" | "rejected";
};

export function EditHourForm({ h, events }: { h: HourRow; events: { id: string; name: string }[] }) {
  const [eventId, setEventId] = useState(h.eventId ?? "");
  return (
    <AdminForm action={updateServiceHourAction} className="space-y-4">
      <input type="hidden" name="id" value={h.id} />
      <Field label="Event">
        <Select name="eventId" value={eventId} onChange={(e) => setEventId(e.target.value)}>
          <option value="">Other (type below)</option>
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </Select>
      </Field>
      {!eventId && (
        <Field label="Where">
          <Input name="organization" required maxLength={120} defaultValue={h.organization} />
        </Field>
      )}
      <Field label="Activity (optional)">
        <Input name="activity" maxLength={200} defaultValue={h.activity ?? ""} />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Date">
          <Input name="date" type="date" required defaultValue={h.date} />
        </Field>
        <Field label="Hours">
          <Input name="hours" type="number" min={0.25} max={24} step={0.25} required defaultValue={h.hours} />
        </Field>
        <Field label="Status">
          <Select name="status" defaultValue={h.status}>
            <option value="approved">Approved</option>
            <option value="pending">In review</option>
            <option value="rejected">Needs redo</option>
          </Select>
        </Field>
      </div>
      <SubmitButton block>Save changes</SubmitButton>
    </AdminForm>
  );
}

export function ProgramGoalForm({ goal }: { goal: number | null }) {
  return (
    <AdminForm action={saveServiceGoalAction} className="flex items-end gap-2">
      <Field label="Hours every student needs" hint="Leave blank for no goal." className="flex-1">
        <Input name="goal" type="number" min={1} max={500} step={0.25} defaultValue={goal ?? ""} placeholder="No goal yet" />
      </Field>
      <SubmitButton className="mb-[22px]">Save goal</SubmitButton>
    </AdminForm>
  );
}

export function StudentGoalForm({ userId, goal, programGoal }: { userId: string; goal: number | null; programGoal: number | null }) {
  return (
    <AdminForm action={setStudentServiceGoalAction} className="space-y-4">
      <input type="hidden" name="userId" value={userId} />
      <Field
        label="Custom hours goal for this student"
        hint={`Leave blank to use the program goal (${programGoal != null ? `${programGoal} hours` : "not set"}).`}
      >
        <Input name="goal" type="number" min={1} max={500} step={0.25} defaultValue={goal ?? ""} placeholder={programGoal != null ? String(programGoal) : "No goal"} />
      </Field>
      <SubmitButton block>Save goal</SubmitButton>
    </AdminForm>
  );
}

/** Upload the hours sheet: Preview first (nothing saved), then Import. Shows the report inline. */
export function ImportSheetForm() {
  const [state, onSubmit, pending] = useFormAction(importServiceSheetAction, undefined);
  return (
    <FormShell onSubmit={onSubmit} pending={pending} className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
        <li>In Excel, open the Community Service Hours tab and choose File → Save As → CSV.</li>
        <li>Pick the file below and tap Preview to check the names match.</li>
        <li>Tap Import. Running it again later only adds new hours, never duplicates.</li>
      </ol>
      <input
        type="file"
        name="sheet"
        accept=".csv,text/csv"
        required
        className="block w-full rounded-2xl border border-border bg-surface-2 p-3 text-sm file:mr-3 file:rounded-full file:border-0 file:bg-brand file:px-3 file:py-1.5 file:font-semibold file:text-brand-fg"
      />
      <div className="grid grid-cols-2 gap-2">
        <SubmitButton name="mode" value="preview" variant="secondary" pendingText="Checking…">
          Preview
        </SubmitButton>
        <SubmitButton name="mode" value="apply" pendingText="Importing…">
          Import
        </SubmitButton>
      </div>
      {state?.error && <p className="rounded-2xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && state.message && (
        <div className="max-h-72 overflow-y-auto rounded-2xl bg-surface-2 px-3 py-2 text-sm whitespace-pre-line">{state.message}</div>
      )}
    </FormShell>
  );
}
