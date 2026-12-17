"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { FilePicker } from "@/components/ui/file-picker";
import { logServiceHoursAction, submitBucksTaskAction } from "@/actions/student";

export function SubmitTaskForm({ taskId, proofRequired }: { taskId: string; proofRequired: boolean }) {
  return (
    <ActionForm action={submitBucksTaskAction} className="space-y-4" confetti>
      <input type="hidden" name="taskId" value={taskId} />
      <div>
        <p className="mb-2 text-sm font-medium">
          {proofRequired ? "Your proof" : "Proof"}{" "}
          <span className="font-normal text-muted">{proofRequired ? "(photo or screenshot)" : "(optional)"}</span>
        </p>
        <FilePicker name="proof" compact label="Add photo" required={proofRequired} />
      </div>
      <Field label="Anything to add?">
        <Textarea name="note" rows={2} maxLength={500} placeholder="Tell staff about it (optional)" />
      </Field>
      <SubmitButton block size="lg" variant="gold">
        Send for review 💵
      </SubmitButton>
    </ActionForm>
  );
}

export type EventOption = { id: string; name: string; date: string | null; defaultHours: number };

export function LogHoursForm({ today, events = [] }: { today: string; events?: EventOption[] }) {
  const [eventId, setEventId] = useState(events.length ? "" : "other");
  const ev = events.find((e) => e.id === eventId);
  return (
    <ActionForm action={logServiceHoursAction} className="space-y-4" confetti>
      {events.length > 0 && (
        <Field label="Which event?">
          <Select name="eventId" required value={eventId} onChange={(e) => setEventId(e.target.value)}>
            <option value="" disabled>
              Pick an event
            </option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
                {e.date ? ` (${e.date.slice(5).replace("-", "/")})` : ""}
              </option>
            ))}
            <option value="other">Other (somewhere else)</option>
          </Select>
        </Field>
      )}
      {eventId === "other" && (
        <Field label="Where did you volunteer?">
          <Input name="organization" required maxLength={120} placeholder="e.g. Hope Food Pantry" />
        </Field>
      )}
      <Field label="What did you do?">
        <Input name="activity" maxLength={200} placeholder="e.g. Packed food boxes" />
      </Field>
      <div className="grid grid-cols-2 gap-3" key={eventId}>
        <Field label="Date">
          <Input name="date" type="date" required max={today} defaultValue={ev?.date && ev.date <= today ? ev.date : today} />
        </Field>
        <Field label="Hours" hint="1.5 = an hour and a half">
          <Input
            name="hours"
            type="number"
            required
            min={0.25}
            max={24}
            step={0.25}
            inputMode="decimal"
            defaultValue={ev?.defaultHours}
            placeholder="2"
          />
        </Field>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">
          Proof <span className="font-normal text-muted">(signed sheet or photo, optional)</span>
        </p>
        <FilePicker name="proof" compact label="Add proof" />
      </div>
      <Field label="Note for staff">
        <Textarea name="note" rows={2} maxLength={500} placeholder="Supervisor name or phone helps us approve fast" />
      </Field>
      <SubmitButton block size="lg">
        Log my hours 🌱
      </SubmitButton>
    </ActionForm>
  );
}
