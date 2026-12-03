"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { FilePicker } from "@/components/ui/file-picker";
import { Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { submitCheckinAction, submitReportCardAction } from "@/actions/student";
import { cn } from "@/lib/utils";

export function ReportCardForm({
  terms,
  currentTermId,
}: {
  terms: { id: string; name: string }[];
  currentTermId?: string | null;
}) {
  const [rows, setRows] = useState([0]);
  const [nextId, setNextId] = useState(1);
  const [passing, setPassing] = useState<string>("");

  return (
    <ActionForm action={submitReportCardAction} className="space-y-5" confetti>
      <FilePicker name="file" required label="Add your report card" />
      {terms.length > 0 && (
        <Field label="Grading period">
          <Select name="termId" defaultValue={currentTermId ?? terms[0]?.id}>
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Are you passing all your classes?</legend>
        <div className="grid grid-cols-3 gap-2">
          {[
            ["yes", "Yes 💪"],
            ["no", "Not yet"],
            ["unsure", "Not sure"],
          ].map(([v, l]) => (
            <label
              key={v}
              className={cn(
                "flex h-12 cursor-pointer items-center justify-center rounded-2xl border text-sm font-semibold transition-colors",
                passing === v ? "border-brand bg-brand-soft text-fg" : "border-border bg-surface-2 text-muted",
              )}
            >
              <input type="radio" name="allPassing" value={v} required className="sr-only" onChange={() => setPassing(v)} />
              {l}
            </label>
          ))}
        </div>
        {passing === "no" && (
          <p className="mt-2 text-xs text-muted">
            That&apos;s okay — honesty matters. Staff will connect you with tutoring. Going from failing to passing earns a badge! ⭐
          </p>
        )}
      </fieldset>

      <Field label="GPA" hint="Optional">
        <Input name="gpa" inputMode="decimal" placeholder="e.g. 3.2" maxLength={6} />
      </Field>

      <div>
        <p className="mb-2 text-sm font-medium">
          Grades by class <span className="font-normal text-muted">(optional)</span>
        </p>
        <div className="space-y-2">
          {rows.map((id, i) => (
            <div key={id} className="flex items-center gap-2">
              <Input name="subject" placeholder="Class" className="h-11 flex-[2]" />
              <Input name="mark" placeholder="Grade" className="h-11 flex-1" />
              <label className="flex h-11 items-center gap-1.5 rounded-2xl border border-border bg-surface-2 px-3 text-xs text-muted">
                <input type="checkbox" name="failing" value={String(i)} className="accent-[var(--danger)]" />
                Failing
              </label>
              <button
                type="button"
                aria-label="Remove class"
                onClick={() => setRows((r) => r.filter((x) => x !== id))}
                className="flex size-11 shrink-0 items-center justify-center rounded-2xl text-muted hover:bg-surface-2"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setRows((r) => [...r, nextId]);
            setNextId((n) => n + 1);
          }}
          className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-brand"
        >
          <Plus className="size-4" /> Add class
        </button>
      </div>

      <Field label="Anything staff should know?">
        <Textarea name="note" rows={2} placeholder="Optional" maxLength={500} />
      </Field>
      <SubmitButton block size="lg" pendingText="Uploading…">
        Submit report card
      </SubmitButton>
    </ActionForm>
  );
}

const DAY_OPTIONS = [
  { value: "on_time", label: "On time", short: "✓", on: "border-brand bg-brand text-brand-fg" },
  { value: "late", label: "Late", short: "L", on: "border-gold bg-gold text-gold-fg" },
  { value: "absent", label: "Absent", short: "A", on: "border-danger bg-danger text-white" },
  { value: "no_school", label: "No school", short: "–", on: "border-fg/40 bg-surface-3 text-fg" },
] as const;

export type CheckinWeek = {
  value: string;
  label: string;
  disabled?: boolean;
  /** Mon–Fri of that week. `future` days can't be reported yet. */
  days: { date: string; label: string; future: boolean }[];
};

export function CheckinForm({ weeks }: { weeks: CheckinWeek[] }) {
  const [week, setWeek] = useState(weeks.find((w) => !w.disabled)?.value ?? weeks[0]?.value);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const current = weeks.find((w) => w.value === week);
  const reportable = current?.days.filter((d) => !d.future) ?? [];
  const present = reportable.filter((d) => answers[d.date] === "on_time" || answers[d.date] === "late").length;
  const late = reportable.filter((d) => answers[d.date] === "late").length;
  const answered = reportable.filter((d) => answers[d.date]).length;

  return (
    <ActionForm action={submitCheckinAction} className="space-y-5" confetti>
      <Field label="Which week?">
        <Select name="weekOf" value={week} onChange={(e) => setWeek(e.target.value)}>
          {weeks.map((w) => (
            <option key={w.value} value={w.value} disabled={w.disabled}>
              {w.label}
            </option>
          ))}
        </Select>
      </Field>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">How was each school day?</legend>
        <p className="mb-3 text-xs text-muted">Answer for every day. Your answers must match your school&apos;s attendance record.</p>
        <div className="space-y-2">
          {current?.days.map((d) => (
            <div key={d.date} className="flex items-center gap-2">
              <span className="w-16 shrink-0 text-sm font-semibold">{d.label}</span>
              {d.future ? (
                <span className="flex h-10 flex-1 items-center rounded-xl bg-surface-2 px-3 text-xs text-muted">Not yet</span>
              ) : (
                <div className="grid flex-1 grid-cols-4 gap-1">
                  {DAY_OPTIONS.map((o) => (
                    <label
                      key={o.value}
                      className={cn(
                        "flex h-10 cursor-pointer items-center justify-center rounded-xl border px-1 text-center text-[11px] leading-tight font-semibold transition-colors sm:text-xs",
                        answers[d.date] === o.value ? o.on : "border-border bg-surface-2 text-muted",
                      )}
                    >
                      <input
                        type="radio"
                        name={`day_${d.date}`}
                        value={o.value}
                        required
                        checked={answers[d.date] === o.value}
                        onChange={() => setAnswers((a) => ({ ...a, [d.date]: o.value }))}
                        className="sr-only"
                      />
                      {o.label}
                    </label>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        {answered > 0 && (
          <p className="mt-3 rounded-2xl bg-surface-2 px-3 py-2 text-sm">
            You&apos;re reporting <b>{present}</b> day{present === 1 ? "" : "s"} at school
            {late ? (
              <>
                , <b>{late}</b> late
              </>
            ) : null}
            .
          </p>
        )}
      </fieldset>

      <div>
        <p className="mb-1 text-sm font-medium">Proof from your school</p>
        <p className="mb-2 text-xs text-muted">
          A screenshot of your school portal&apos;s attendance page (with your name and these dates showing), or a note signed by
          the school office.
        </p>
        <FilePicker name="proof" required compact label="Add proof" hint="Photo, screenshot or PDF" />
      </div>
      <Field label="Note" hint="Optional — e.g. a doctor's appointment or excused absence">
        <Textarea name="note" rows={2} maxLength={500} />
      </Field>
      <label className="flex items-start gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3 text-sm">
        <input type="checkbox" name="attest" required className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" />
        <span>
          This is true and matches my school record. I understand staff check it against my proof and with my school, and a false
          check-in can put me on hold.
        </span>
      </label>
      <SubmitButton block size="lg" pendingText="Submitting…" disabled={!reportable.length}>
        Submit check-in
      </SubmitButton>
    </ActionForm>
  );
}
