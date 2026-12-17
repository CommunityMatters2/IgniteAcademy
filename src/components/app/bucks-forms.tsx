"use client";

import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, SubmitButton, Textarea } from "@/components/ui/form";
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

export function LogHoursForm({ today }: { today: string }) {
  return (
    <ActionForm action={logServiceHoursAction} className="space-y-4" confetti>
      <Field label="Where did you volunteer?">
        <Input name="organization" required maxLength={120} placeholder="e.g. Hope Food Pantry" />
      </Field>
      <Field label="What did you do?">
        <Input name="activity" maxLength={200} placeholder="e.g. Packed food boxes" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date">
          <Input name="date" type="date" required max={today} defaultValue={today} />
        </Field>
        <Field label="Hours" hint="1.5 = an hour and a half">
          <Input name="hours" type="number" required min={0.25} max={24} step={0.25} inputMode="decimal" placeholder="2" />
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
