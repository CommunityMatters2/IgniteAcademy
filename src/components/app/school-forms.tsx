"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarCheck, GraduationCap, Info, Medal } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { MultiPhotoPicker, preparePhoto, type PickedPhoto } from "@/components/ui/multi-photo-picker";
import { discardCheckinPhotoAction, submitMonthlyCheckinAction, uploadCheckinPhotoAction } from "@/actions/student";
import { CHECKIN_PHOTO_LIMITS, NO_GPA, type CheckinPhotoKind } from "@/lib/monthly";
import { cn } from "@/lib/utils";

export type MonthOption = {
  /** "YYYY-MM" */
  value: string;
  /** "Attendance for November 2026" */
  label: string;
  disabled?: boolean;
  /** A pending or sent-back check-in for this month, so the student can fix it without starting over. */
  existing?: {
    gpa: string | null;
    allPassing: boolean | null;
    daysAbsent: number | null;
    timesLate: number | null;
    note: string | null;
    photos: { kind: CheckinPhotoKind; key: string; contentType: string | null; name: string | null }[];
  };
};

type Photos = Record<CheckinPhotoKind, PickedPhoto[]>;
const KINDS: CheckinPhotoKind[] = ["attendance", "grades", "gpa"];
const isImage = (type?: string | null) => Boolean(type?.startsWith("image/") && !/hei[cf]/.test(type));

function photosFrom(existing: MonthOption["existing"]): Photos {
  const out: Photos = { attendance: [], grades: [], gpa: [] };
  for (const p of existing?.photos ?? [])
    out[p.kind].push({
      id: p.key,
      key: p.key,
      name: p.name ?? "File",
      contentType: p.contentType ?? undefined,
      preview: isImage(p.contentType) ? `/api/files/${p.key}` : null,
      status: "done",
    });
  return out;
}

export type CheckinStep = "attendance" | "grades" | "gpa";

function Step({
  id,
  n,
  icon,
  title,
  focused,
  children,
}: {
  id: CheckinStep;
  n: number;
  icon: React.ReactNode;
  title: string;
  focused?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      id={`step-${id}`}
      className={cn(
        "scroll-mt-4 rounded-3xl border bg-surface p-4 transition-shadow",
        focused ? "border-brand ring-4 ring-brand-soft" : "border-border",
      )}
    >
      <div className="mb-3 flex items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-brand-fg">{n}</span>
        <span className="text-brand">{icon}</span>
        <h3 className="font-display text-base font-bold">{title}</h3>
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function MonthlyCheckinForm({
  months,
  defaultMonth,
  focusStep,
}: {
  months: MonthOption[];
  defaultMonth?: string;
  /** Opened from "Upload report card", "Upload GPA", …: scroll to that step and highlight it. */
  focusStep?: CheckinStep;
}) {
  const initial = months.find((m) => m.value === defaultMonth && !m.disabled) ?? months.find((m) => !m.disabled) ?? months[0];
  const [month, setMonth] = useState(initial?.value ?? "");
  const current = months.find((m) => m.value === month);
  const [photos, setPhotos] = useState<Photos>(() => photosFrom(initial?.existing));
  const [passing, setPassing] = useState<string>(
    initial?.existing?.allPassing === true ? "yes" : initial?.existing?.allPassing === false ? "no" : "",
  );
  const [noGpa, setNoGpa] = useState(initial?.existing?.gpa === NO_GPA);
  const queue = useRef(Promise.resolve());

  useEffect(() => {
    if (!focusStep) return;
    // Wait for the sheet's open animation before scrolling.
    const t = setTimeout(() => document.getElementById(`step-${focusStep}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 350);
    return () => clearTimeout(t);
  }, [focusStep]);

  function switchMonth(value: string) {
    // Drop photos uploaded for the month we're leaving (unless they belong to a saved check-in).
    for (const k of KINDS) for (const p of photos[k]) if (p.key && !current?.existing?.photos.some((e) => e.key === p.key)) void discardCheckinPhotoAction(p.key);
    const next = months.find((m) => m.value === value);
    setMonth(value);
    setPhotos(photosFrom(next?.existing));
    setPassing(next?.existing?.allPassing === true ? "yes" : next?.existing?.allPassing === false ? "no" : "");
    setNoGpa(next?.existing?.gpa === NO_GPA);
  }

  const update = (kind: CheckinPhotoKind, id: string, patch: Partial<PickedPhoto>) =>
    setPhotos((all) => ({ ...all, [kind]: all[kind].map((p) => (p.id === id ? { ...p, ...patch } : p)) }));

  function addFiles(kind: CheckinPhotoKind, files: File[]) {
    const added = files.map((f) => ({
      id: crypto.randomUUID(),
      file: f,
      photo: {
        id: "",
        name: f.name,
        preview: f.type.startsWith("image/") && !/hei[cf]/.test(f.type) ? URL.createObjectURL(f) : null,
        status: "uploading" as const,
      },
    }));
    setPhotos((all) => ({ ...all, [kind]: [...all[kind], ...added.map((a) => ({ ...a.photo, id: a.id }))] }));
    // Server actions run one at a time anyway; a queue keeps the order predictable.
    for (const a of added) {
      queue.current = queue.current.then(async () => {
        const prepared = await preparePhoto(a.file);
        if ("error" in prepared) return update(kind, a.id, { status: "error", error: prepared.error });
        const fd = new FormData();
        fd.set("file", prepared.file);
        try {
          const res = await uploadCheckinPhotoAction(fd);
          if (res.ok) update(kind, a.id, { status: "done", key: res.photo.key, contentType: res.photo.contentType, name: res.photo.name });
          else update(kind, a.id, { status: "error", error: res.error });
        } catch {
          update(kind, a.id, { status: "error", error: "Upload failed — remove and try again" });
        }
      });
    }
  }

  function remove(kind: CheckinPhotoKind, id: string) {
    const p = photos[kind].find((x) => x.id === id);
    setPhotos((all) => ({ ...all, [kind]: all[kind].filter((x) => x.id !== id) }));
    if (p?.preview?.startsWith("blob:")) URL.revokeObjectURL(p.preview);
    // Saved check-in photos are cleaned up on submit; fresh uploads are deleted right away.
    if (p?.key && !current?.existing?.photos.some((e) => e.key === p.key)) void discardCheckinPhotoAction(p.key);
  }

  const all = KINDS.flatMap((k) => photos[k]);
  const uploading = all.some((p) => p.status === "uploading");
  const failed = all.some((p) => p.status === "error");
  const ready = (k: CheckinPhotoKind) => photos[k].filter((p) => p.status === "done").length;
  const missing = KINDS.filter((k) => ready(k) < (k === "gpa" && noGpa ? 0 : CHECKIN_PHOTO_LIMITS[k].min));
  const payload = JSON.stringify(
    KINDS.flatMap((kind) =>
      photos[kind].filter((p) => p.status === "done" && p.key).map((p) => ({ kind, key: p.key, contentType: p.contentType ?? null, name: p.name })),
    ),
  );
  const ex = current?.existing;

  if (!months.length || !current)
    return <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">There&apos;s no month to check in for right now.</p>;

  return (
    <ActionForm key={month} action={submitMonthlyCheckinAction} className="space-y-4" confetti>
      <input type="hidden" name="photos" value={payload} />

      <Field label="Which month is this for?">
        <Select name="month" value={month} onChange={(e) => switchMonth(e.target.value)}>
          {months.map((m) => (
            <option key={m.value} value={m.value} disabled={m.disabled}>
              {m.label}
            </option>
          ))}
        </Select>
      </Field>

      <Step id="attendance" focused={focusStep === "attendance"} n={1} icon={<CalendarCheck className="size-4" />} title="Attendance & tardies">
        <p className="text-sm text-muted">
          In <b>Infinite Campus</b>, open <b>Attendance</b> and screenshot the whole month — absences <i>and</i> tardies. Add more
          than one if it doesn&apos;t fit.
        </p>
        <MultiPhotoPicker
          photos={photos.attendance}
          max={CHECKIN_PHOTO_LIMITS.attendance.max}
          onFiles={(f) => addFiles("attendance", f)}
          onRemove={(id) => remove("attendance", id)}
          addLabel="Add screenshot"
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Days absent" hint="Optional">
            <Input name="daysAbsent" type="number" inputMode="numeric" min={0} max={31} defaultValue={ex?.daysAbsent ?? ""} />
          </Field>
          <Field label="Times late" hint="Optional">
            <Input name="timesLate" type="number" inputMode="numeric" min={0} max={31} defaultValue={ex?.timesLate ?? ""} />
          </Field>
        </div>
      </Step>

      <Step id="grades" focused={focusStep === "grades"} n={2} icon={<GraduationCap className="size-4" />} title="Report card / grades">
        <p className="text-sm text-muted">
          Upload your report card, or screenshot your grades for <b>every class</b>. Most screens don&apos;t fit everything — add up to{" "}
          {CHECKIN_PHOTO_LIMITS.grades.max} photos so no class is left out.
        </p>
        <MultiPhotoPicker
          photos={photos.grades}
          max={CHECKIN_PHOTO_LIMITS.grades.max}
          onFiles={(f) => addFiles("grades", f)}
          onRemove={(id) => remove("grades", id)}
          addLabel="Add grades"
        />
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
                <input type="radio" name="allPassing" value={v} required checked={passing === v} className="sr-only" onChange={() => setPassing(v)} />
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
      </Step>

      <Step id="gpa" focused={focusStep === "gpa"} n={3} icon={<Medal className="size-4" />} title="GPA">
        {!noGpa && (
          <>
            <p className="text-sm text-muted">Screenshot where your school portal shows your GPA.</p>
            <MultiPhotoPicker
              photos={photos.gpa}
              max={CHECKIN_PHOTO_LIMITS.gpa.max}
              onFiles={(f) => addFiles("gpa", f)}
              onRemove={(id) => remove("gpa", id)}
              addLabel="Add GPA"
            />
            <Field label="Your GPA" hint="Optional">
              <Input name="gpa" inputMode="decimal" placeholder="e.g. 3.2" maxLength={10} defaultValue={ex?.gpa && ex.gpa !== NO_GPA ? ex.gpa : ""} />
            </Field>
          </>
        )}
        <label className="flex items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            name="noGpa"
            checked={noGpa}
            onChange={(e) => setNoGpa(e.target.checked)}
            className="size-4 accent-[var(--brand)]"
          />
          My school doesn&apos;t show a GPA
        </label>
      </Step>

      <Field label="Anything staff should know?" hint="Optional — e.g. an excused absence or a doctor's note">
        <Textarea name="note" rows={2} maxLength={500} defaultValue={ex?.note ?? ""} />
      </Field>
      <label className="flex items-start gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3 text-sm">
        <input type="checkbox" name="attest" required className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]" />
        <span>These are real screenshots of my own school record. I understand a false check-in can put me on hold.</span>
      </label>

      {(uploading || failed || missing.length > 0) && (
        <p className="flex items-start gap-2 rounded-2xl bg-surface-2 px-3 py-2 text-xs text-muted">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          {uploading
            ? "Uploading your photos…"
            : failed
              ? "Some photos didn't upload. Remove them (✕) and add them again."
              : `Still needed: ${missing.map((k) => CHECKIN_PHOTO_LIMITS[k].label.toLowerCase()).join(", ")}.`}
        </p>
      )}
      <SubmitButton block size="lg" pendingText="Sending…" disabled={uploading || failed || missing.length > 0}>
        {ex ? "Resubmit check-in" : "Submit check-in"}
      </SubmitButton>
    </ActionForm>
  );
}
