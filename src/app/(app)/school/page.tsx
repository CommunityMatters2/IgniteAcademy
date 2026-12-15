import Link from "next/link";
import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { CalendarCheck, CheckCircle2, ChevronDown, Clock, FileText, GraduationCap, History, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { MonthlyCheckinForm, type CheckinStep, type MonthOption } from "@/components/app/school-forms";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader, Pill, SectionTitle, reviewLabel, reviewTone } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { db } from "@/db";
import { attendanceCheckin, counselorVerification, reportCard, schoolCheckin } from "@/db/schema";
import { prettyDate, zonedToday } from "@/lib/dates";
import { SCHOOL_STATUS_LABEL } from "@/lib/eligibility";
import { dueMonth, monthLabel, NO_GPA, prettyDue, requiredMonth, shortMonth, submittableMonths } from "@/lib/monthly";
import { requireStudent } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { fileUrl } from "@/lib/storage";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "School" };

const KIND_LABEL = { attendance: "attendance", grades: "grades", gpa: "GPA" } as const;

export default async function SchoolPage({ searchParams }: PageProps<"/school">) {
  const { user, profile } = await requireStudent();
  const exempt = profile.schoolStatus !== "in_school";
  const [sp, settings, checkins, cards, weekly, verifications] = await Promise.all([
    searchParams,
    getSettings(),
    db.query.schoolCheckin.findMany({
      where: eq(schoolCheckin.userId, user.id),
      orderBy: desc(schoolCheckin.month),
      with: { files: true },
      limit: 24,
    }),
    db.select().from(reportCard).where(eq(reportCard.userId, user.id)).orderBy(desc(reportCard.createdAt)).limit(20),
    db.select().from(attendanceCheckin).where(eq(attendanceCheckin.userId, user.id)).orderBy(desc(attendanceCheckin.weekOf)).limit(30),
    db
      .select()
      .from(counselorVerification)
      .where(eq(counselorVerification.userId, user.id))
      .orderBy(desc(counselorVerification.createdAt))
      .limit(1),
  ]);

  const today = zonedToday().iso;
  const byMonth = new Map(checkins.map((c) => [c.month, c]));
  const start = settings.monthlyStartMonth;
  const required = requiredMonth(today);
  const upcoming = dueMonth(today);
  // The month to put in front of the student: an overdue one that isn't done yet, otherwise the one coming due.
  const overdue = required >= start && byMonth.get(required)?.status !== "approved" && byMonth.get(required)?.status !== "pending" ? required : null;
  const focus = overdue ?? (upcoming >= start ? upcoming : start);
  const focusRow = byMonth.get(focus);

  const months: MonthOption[] = submittableMonths(today, start).map((m) => {
    const c = byMonth.get(m);
    return {
      value: m,
      label: `Attendance for ${monthLabel(m)}${c ? ` · ${c.status === "rejected" ? "needs a fix" : reviewLabel(c.status)}` : ""}`,
      disabled: c?.status === "approved",
      existing:
        c && c.status !== "approved"
          ? {
              gpa: c.gpa,
              allPassing: c.allPassing,
              daysAbsent: c.daysAbsent,
              timesLate: c.timesLate,
              note: c.note,
              photos: [...c.files]
                .sort((a, b) => a.position - b.position)
                .map((f) => ({ kind: f.kind, key: f.fileKey, contentType: f.contentType, name: f.fileName })),
            }
          : undefined,
    };
  });
  const canSubmit = months.some((m) => !m.disabled);
  const openForm = ["monthly", "report", "checkin"].includes(String(sp.add ?? "")) && canSubmit && !exempt;
  const verification = verifications[0];
  const hasLegacy = cards.length > 0 || weekly.length > 0;

  const step = (["attendance", "grades", "gpa"] as const).find((x) => x === sp.step) as CheckinStep | undefined;
  const form = (
    <MonthlyCheckinForm months={months} defaultMonth={focusRow?.status === "approved" ? undefined : focus} focusStep={step} />
  );

  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Grades & attendance"
        title="School"
        subtitle={exempt ? "Your school requirements are taken care of." : "Once a month: attendance, grades & GPA. That's it."}
      />

      {exempt ? (
        <Card className="flex items-start gap-3 border-brand/40">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Sparkles className="size-5" />
          </span>
          <div>
            <p className="font-semibold">You&apos;re marked as {SCHOOL_STATUS_LABEL[profile.schoolStatus]}</p>
            <p className="mt-1 text-sm text-muted">
              No report card, attendance or GPA uploads needed. If this isn&apos;t right, let IGNITE staff know.
            </p>
          </div>
        </Card>
      ) : (
        <>
          {/* This month's check-in */}
          <Card className={cn("relative overflow-hidden", focusRow?.status === "approved" ? "border-brand/40" : overdue ? "border-gold/60" : "")}>
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  "flex size-12 shrink-0 items-center justify-center rounded-2xl",
                  focusRow?.status === "approved" ? "bg-brand text-brand-fg" : focusRow?.status === "pending" ? "bg-gold text-gold-fg" : "bg-brand-soft text-brand",
                )}
              >
                {focusRow?.status === "approved" ? <CheckCircle2 className="size-6" /> : focusRow?.status === "pending" ? <Clock className="size-6" /> : <CalendarCheck className="size-6" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">Monthly check-in</p>
                <p className="font-display text-xl font-bold">{monthLabel(focus)}</p>
                <p className="text-sm text-muted">
                  {focusRow?.status === "approved"
                    ? "Approved — great work! 🎉"
                    : focusRow?.status === "pending"
                      ? "Sent — staff are reviewing it."
                      : focusRow?.status === "rejected"
                        ? "Staff sent this back. Fix it and resubmit."
                        : overdue
                          ? `Was due ${prettyDue(focus)} — upload it now.`
                          : `Due ${prettyDue(focus)} (first Monday of the month).`}
                </p>
              </div>
            </div>
            {focusRow?.status === "rejected" && focusRow.reviewNote && (
              <p className="mt-3 rounded-2xl bg-danger-soft px-3 py-2 text-sm text-danger">
                <span className="font-semibold">Staff: </span>
                {focusRow.reviewNote}
              </p>
            )}
            <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
              {[
                ["📅", "Attendance & tardies", "Infinite Campus screenshot"],
                ["📚", "Grades", "Up to 6 screenshots"],
                ["🏅", "GPA", "Screenshot of your GPA"],
              ].map(([e, t, d]) => (
                <li key={t} className="flex items-center gap-2 rounded-2xl bg-surface-2 px-3 py-2">
                  <span className="text-lg">{e}</span>
                  <span>
                    <span className="block font-semibold">{t}</span>
                    <span className="block text-xs text-muted">{d}</span>
                  </span>
                </li>
              ))}
            </ul>
            {canSubmit && focusRow?.status !== "approved" && (
              <Sheet
                key={`monthly-${sp.add}-${sp.step}`}
                defaultOpen={openForm}
                title="Monthly school check-in"
                description="Three quick steps. Screenshots from Infinite Campus work best."
                trigger={
                  <Button block size="lg" className="mt-4">
                    {focusRow?.status === "rejected" ? "Fix & resubmit" : focusRow?.status === "pending" ? "Edit my check-in" : "Start check-in"}
                  </Button>
                }
              >
                {form}
              </Sheet>
            )}
          </Card>

          {/* History */}
          <SectionTitle
            action={
              canSubmit && focusRow?.status === "approved" ? (
                <Sheet title="Monthly school check-in" description="Catch up on an earlier month." trigger={<Button size="sm" variant="secondary">Add another month</Button>}>
                  {form}
                </Sheet>
              ) : undefined
            }
          >
            Your check-ins
          </SectionTitle>
          {checkins.length ? (
            <div className="space-y-3">
              {checkins.map((c) => {
                const counts = (["attendance", "grades", "gpa"] as const)
                  .map((k) => [k, c.files.filter((f) => f.kind === k).length] as const)
                  .filter(([, n]) => n > 0)
                  .map(([k, n]) => `${n} ${KIND_LABEL[k]}`);
                return (
                  <Card key={c.id} className="p-4">
                    <div className="flex items-start gap-3">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                        <GraduationCap className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate font-semibold">{monthLabel(c.month)}</p>
                          <Pill tone={reviewTone(c.status)}>{c.status === "rejected" ? "Needs a fix" : reviewLabel(c.status)}</Pill>
                        </div>
                        <p className="text-xs text-muted">
                          Sent {prettyDate(c.updatedAt, "MMM d")} · {counts.join(" · ")} photo{c.files.length === 1 ? "" : "s"}
                          {c.gpa && c.gpa !== NO_GPA ? ` · GPA ${c.gpa}` : ""}
                          {c.allPassing === true ? " · Passing all ✅" : c.allPassing === false ? " · Not all passing" : ""}
                        </p>
                      </div>
                    </div>
                    {c.reviewNote && (
                      <p className={cn("mt-3 rounded-2xl px-3 py-2 text-sm", c.status === "rejected" ? "bg-danger-soft text-danger" : "bg-surface-2")}>
                        <span className="font-semibold">Staff: </span>
                        {c.reviewNote}
                      </p>
                    )}
                  </Card>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon="📸"
              title="No monthly check-ins yet"
              body={`Your first one is for ${shortMonth(focus)}. It takes about 2 minutes.`}
            />
          )}

          {/* Counselor */}
          <SectionTitle>Guidance counselor</SectionTitle>
          <Card className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-info-soft text-info">
              <ShieldCheck className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              {profile.counselorEmail ? (
                <>
                  <p className="font-semibold">{profile.counselorName ?? "Counselor"}</p>
                  <p className="flex items-center gap-1 truncate text-sm text-muted">
                    <Mail className="size-3.5" /> {profile.counselorEmail}
                  </p>
                  {verification && (
                    <p className="mt-2 text-sm">
                      {verification.status === "completed" ? (
                        <Pill tone="green">Verified {prettyDate(verification.respondedAt ?? verification.createdAt, "MMM d")}</Pill>
                      ) : (
                        <Pill tone="gold">Verification requested</Pill>
                      )}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted">Add your counselor so staff can confirm you&apos;re enrolled and on track.</p>
              )}
              <Link href="/me/profile" className="mt-2 inline-block text-sm font-semibold text-brand">
                {profile.counselorEmail ? "Edit" : "Add counselor"}
              </Link>
            </div>
          </Card>
        </>
      )}

      {hasLegacy && (
        <details className="group mt-8 rounded-3xl border border-border bg-surface">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 text-sm font-semibold">
            <History className="size-4 text-muted" />
            Earlier records
            <span className="font-normal text-muted">(weekly check-ins & report cards)</span>
            <ChevronDown className="ml-auto size-4 text-muted transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-2 border-t border-border px-5 py-4">
            {cards.map((c) => (
              <a
                key={c.id}
                href={fileUrl(c.fileKey)!}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-2xl px-2 py-1.5 text-sm hover:bg-surface-2"
              >
                <FileText className="size-4 text-muted" />
                <span className="flex-1">
                  Report card · {prettyDate(c.createdAt, "MMM d, yyyy")}
                  {c.gpa ? ` · GPA ${c.gpa}` : ""}
                </span>
                <Pill tone={reviewTone(c.status)}>{reviewLabel(c.status)}</Pill>
              </a>
            ))}
            {weekly.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {weekly.map((c) => (
                  <Pill key={c.id} tone={reviewTone(c.status)}>
                    Week of {prettyDate(c.weekOf, "M/d")}
                  </Pill>
                ))}
              </div>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
