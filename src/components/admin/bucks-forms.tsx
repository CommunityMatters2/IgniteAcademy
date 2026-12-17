"use client";

import { useState } from "react";
import { AdminForm } from "@/components/admin/admin-forms";
import { StudentPicker, type PickStudent } from "@/components/admin/student-picker";
import { Field, Input, Select, SubmitButton, Switch, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import {
  addServiceHoursAction,
  adjustBucksAction,
  giveTaskToStudentsAction,
  saveBucksTaskAction,
  toggleBucksTaskAction,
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
        <Field label="CM2 Bucks">
          <Input name="bucks" type="number" min={1} max={1000} required defaultValue={t?.bucks ?? 25} />
        </Field>
        <Field label="Points" hint="0 = none">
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
  tasks: { id: string; title: string; emoji: string; bucks: number }[];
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
              {t.emoji} {t.title} (+{t.bucks})
            </option>
          ))}
        </Select>
      </Field>
      <StudentPicker name="userIds" students={students} cohorts={cohorts} selected={picked} onChange={setPicked} />
      <Field label="Note to students (optional)">
        <Input name="note" maxLength={200} placeholder="Great job this week! 🔥" />
      </Field>
      <SubmitButton block variant="gold" disabled={!picked.length}>
        Give CM2 Bucks to {picked.length || "…"} student{picked.length === 1 ? "" : "s"}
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
