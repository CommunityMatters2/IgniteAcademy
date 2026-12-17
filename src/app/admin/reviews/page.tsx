import Link from "next/link";
import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { ReviewActions } from "@/components/admin/admin-forms";
import { FilePreview } from "@/components/admin/file-preview";
import { CheckinVerifyFields } from "@/components/admin/checkin-verify";
import { PhotoGallery } from "@/components/admin/photo-gallery";
import { Avatar } from "@/components/ui/avatar";
import { Card, EmptyState, PageHeader, Pill } from "@/components/ui/primitives";
import { db } from "@/db";
import { attendanceCheckin, badgeClaim, bucksSubmission, reportCard, schoolCheckin, serviceHour } from "@/db/schema";
import {
  reviewBucksSubmissionAction,
  reviewCheckinAction,
  reviewClaimAction,
  reviewMonthlyCheckinAction,
  reviewReportCardAction,
  reviewServiceHoursAction,
} from "@/actions/admin";
import { formatHours, getAllBalances } from "@/lib/bucks";
import { getPendingCounts } from "@/lib/admin-data";
import { monthLabel, prettyDate } from "@/lib/dates";
import { NO_GPA } from "@/lib/monthly";
import { fileUrl } from "@/lib/storage";
import { requireAdmin } from "@/lib/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Review queue" };

const TABS = [
  { key: "monthly", label: "Monthly check-ins" },
  { key: "bucks", label: "CM2 Bucks tasks" },
  { key: "hours", label: "Service hours" },
  { key: "claims", label: "Badge claims" },
  // Retired uploads: the tabs only show while something from before the monthly check-in is still waiting.
  { key: "cards", label: "Old report cards" },
  { key: "checkins", label: "Old weekly check-ins" },
] as const;

function Student({ id, name, avatarKey, sub }: { id: string; name: string; avatarKey?: string | null; sub: string }) {
  return (
    <Link href={`/admin/users/${id}`} className="flex items-center gap-3">
      <Avatar name={name} avatarKey={avatarKey} size={40} />
      <span className="min-w-0">
        <span className="block truncate font-semibold hover:underline">{name}</span>
        <span className="block text-xs text-muted">{sub}</span>
      </span>
    </Link>
  );
}

export default async function ReviewsPage({ searchParams }: PageProps<"/admin/reviews">) {
  await requireAdmin();
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as (typeof TABS)[number]["key"]) : "monthly";
  const counts = await getPendingCounts();
  const countFor = {
    monthly: counts.monthly,
    cards: counts.cards,
    checkins: counts.checkins,
    claims: counts.claims,
    bucks: counts.bucks,
    hours: counts.hours,
  };
  const tabs = TABS.filter((t) => (t.key !== "cards" && t.key !== "checkins") || countFor[t.key] > 0 || tab === t.key);

  return (
    <div className="animate-rise">
      <PageHeader title="Review queue" subtitle="Approve submissions to award points and keep eligibility current." />
      <div className="no-scrollbar mb-6 flex gap-2 overflow-x-auto">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/admin/reviews?tab=${t.key}`}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold",
              tab === t.key ? "border-brand bg-brand-soft text-fg" : "border-border text-muted hover:text-fg",
            )}
          >
            {t.label}
            {countFor[t.key] > 0 && (
              <span className="rounded-full bg-gold px-1.5 text-[11px] font-bold text-gold-fg">{countFor[t.key]}</span>
            )}
          </Link>
        ))}
      </div>
      {tab === "monthly" && <MonthlyCheckins />}
      {tab === "cards" && <ReportCards />}
      {tab === "checkins" && <Checkins />}
      {tab === "claims" && <Claims />}
      {tab === "bucks" && <BucksSubmissions />}
      {tab === "hours" && <ServiceHours />}
    </div>
  );
}

const KIND_ORDER = { attendance: 0, grades: 1, gpa: 2 } as const;
const KIND_TITLE = { attendance: "Attendance & tardies", grades: "Grades", gpa: "GPA" } as const;

async function MonthlyCheckins() {
  const items = await db.query.schoolCheckin.findMany({
    where: eq(schoolCheckin.status, "pending"),
    orderBy: [asc(schoolCheckin.month), asc(schoolCheckin.updatedAt)],
    with: { user: { with: { profile: true } }, files: true },
  });
  if (!items.length) return <EmptyState icon="✨" title="No monthly check-ins waiting" body="New ones come in around the first Monday of each month." />;
  return (
    <>
      <p className="mb-4 rounded-2xl bg-info-soft px-4 py-3 text-sm">
        Tap a photo to see it full size. Check the attendance screenshot covers the right month, the grades show every class, and
        confirm whether <b>every class is passing</b> — an approved check-in with a class not passing puts the student on hold.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {items.map((c) => {
          const files = [...c.files].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.position - b.position);
          const resent = c.updatedAt.getTime() - c.createdAt.getTime() > 60_000;
          return (
            <Card key={c.id} className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <Student
                  id={c.userId}
                  name={c.user.name}
                  avatarKey={c.user.profile?.avatarKey}
                  sub={`${c.user.profile?.school ?? "School not set"} · sent ${prettyDate(c.updatedAt, "MMM d")}${resent ? " (updated)" : ""}`}
                />
                <Pill tone="blue">{monthLabel(c.month)}</Pill>
              </div>
              {(["attendance", "grades", "gpa"] as const).map((kind) => {
                const group = files.filter((f) => f.kind === kind);
                if (!group.length && kind === "gpa" && c.gpa === NO_GPA) return null;
                return (
                  <div key={kind}>
                    <p className="mb-1.5 text-xs font-semibold text-muted uppercase">
                      {KIND_TITLE[kind]} · {group.length} photo{group.length === 1 ? "" : "s"}
                    </p>
                    <PhotoGallery
                      photos={group.map((f, i) => ({
                        url: fileUrl(f.fileKey)!,
                        contentType: f.contentType,
                        label: `${KIND_TITLE[kind]} ${i + 1}`,
                      }))}
                    />
                  </div>
                );
              })}
              <div className="flex flex-wrap gap-1.5 text-xs">
                <Pill>{c.gpa === NO_GPA ? "School shows no GPA" : c.gpa ? `GPA ${c.gpa}` : "GPA not typed"}</Pill>
                {c.daysAbsent != null && <Pill tone={c.daysAbsent ? "gold" : "green"}>{c.daysAbsent} absent</Pill>}
                {c.timesLate != null && <Pill tone={c.timesLate ? "gold" : "green"}>{c.timesLate} late</Pill>}
                <Pill tone={c.allPassing === true ? "green" : c.allPassing === false ? "red" : "neutral"}>
                  Student says: {c.allPassing === true ? "passing all" : c.allPassing === false ? "not all passing" : "not sure"}
                </Pill>
              </div>
              {c.note && <p className="rounded-2xl bg-surface-2 px-3 py-2 text-sm">“{c.note}”</p>}
              <ReviewActions
                action={reviewMonthlyCheckinAction}
                id={c.id}
                extra={
                  <div className="space-y-2 rounded-2xl border border-border p-3">
                    <p className="text-xs font-semibold text-muted uppercase">What the screenshots show</p>
                    <label className="flex items-center justify-between gap-3 text-sm">
                      <span>Every class passing?</span>
                      <select
                        name="allPassing"
                        defaultValue={c.allPassing === true ? "yes" : c.allPassing === false ? "no" : "unknown"}
                        className="h-9 rounded-xl border border-border bg-surface-2 px-2 text-sm"
                      >
                        <option value="unknown">Choose…</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    </label>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <label className="space-y-1">
                        <span className="text-muted">Absent</span>
                        <input name="daysAbsent" type="number" min={0} max={31} defaultValue={c.daysAbsent ?? ""} className="h-9 w-full rounded-xl border border-border bg-surface-2 px-2 text-sm" />
                      </label>
                      <label className="space-y-1">
                        <span className="text-muted">Late</span>
                        <input name="timesLate" type="number" min={0} max={31} defaultValue={c.timesLate ?? ""} className="h-9 w-full rounded-xl border border-border bg-surface-2 px-2 text-sm" />
                      </label>
                      <label className="space-y-1">
                        <span className="text-muted">GPA</span>
                        <input name="gpa" maxLength={10} defaultValue={c.gpa ?? ""} className="h-9 w-full rounded-xl border border-border bg-surface-2 px-2 text-sm" />
                      </label>
                    </div>
                  </div>
                }
              />
            </Card>
          );
        })}
      </div>
    </>
  );
}

async function ReportCards() {
  const items = await db.query.reportCard.findMany({
    where: eq(reportCard.status, "pending"),
    orderBy: asc(reportCard.createdAt),
    with: { user: { with: { profile: true } }, term: true, grades: true },
  });
  if (!items.length) return <EmptyState icon="✨" title="No report cards waiting" />;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {items.map((c) => (
        <Card key={c.id} className="space-y-4">
          <Student
            id={c.userId}
            name={c.user.name}
            avatarKey={c.user.profile?.avatarKey}
            sub={`${c.term?.name ?? "No term"} · sent ${prettyDate(c.createdAt, "MMM d")}`}
          />
          <FilePreview fileKey={c.fileKey} contentType={c.contentType} />
          <div className="flex flex-wrap gap-1.5 text-xs">
            {c.gpa && <Pill>GPA {c.gpa}</Pill>}
            <Pill tone={c.allPassing === true ? "green" : c.allPassing === false ? "red" : "neutral"}>
              Student says: {c.allPassing === true ? "passing all" : c.allPassing === false ? "not all passing" : "not sure"}
            </Pill>
            {c.grades.map((g) => (
              <Pill key={g.id} tone={g.passing ? "neutral" : "red"}>
                {g.subject}: {g.mark}
              </Pill>
            ))}
          </div>
          {c.note && <p className="rounded-2xl bg-surface-2 px-3 py-2 text-sm">“{c.note}”</p>}
          <ReviewActions
            action={reviewReportCardAction}
            id={c.id}
            extra={
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className="text-muted">Verified passing all classes?</span>
                <select
                  name="allPassing"
                  defaultValue={c.allPassing === true ? "yes" : c.allPassing === false ? "no" : ""}
                  className="h-9 rounded-xl border border-border bg-surface-2 px-2 text-sm"
                >
                  <option value="">Unknown</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </label>
            }
          />
        </Card>
      ))}
    </div>
  );
}

const DAY_LABEL = { on_time: "On time", late: "Late", absent: "Absent", no_school: "No school" } as const;
const DAY_TONE = { on_time: "green", late: "gold", absent: "red", no_school: "neutral" } as const;

async function Checkins() {
  const items = await db.query.attendanceCheckin.findMany({
    where: eq(attendanceCheckin.status, "pending"),
    orderBy: asc(attendanceCheckin.createdAt),
    with: { user: { with: { profile: true } } },
  });
  if (!items.length) return <EmptyState icon="✨" title="No check-ins waiting" />;
  return (
    <>
      <p className="mb-4 rounded-2xl bg-info-soft px-4 py-3 text-sm">
        Compare each check-in with the proof. Only approve what the school record shows. If the numbers are different, choose
        “No, different” and enter what the proof shows. Points and eligibility use the verified numbers. You can also confirm
        attendance with the student&apos;s guidance counselor from their profile.
      </p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((c) => (
          <Card key={c.id} className="space-y-3">
            <Student
              id={c.userId}
              name={c.user.name}
              avatarKey={c.user.profile?.avatarKey}
              sub={`Week of ${prettyDate(c.weekOf, "MMM d")} · sent ${prettyDate(c.createdAt, "MMM d")}`}
            />
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted uppercase">Student reported</p>
              {c.days?.length ? (
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {c.days.map((d) => (
                    <Pill key={d.date} tone={DAY_TONE[d.status]}>
                      {prettyDate(d.date, "EEE")}: {DAY_LABEL[d.status]}
                    </Pill>
                  ))}
                </div>
              ) : null}
              <div className="flex gap-2 text-xs">
                <Pill tone="green">{c.daysPresent} days at school</Pill>
                <Pill tone={c.daysLate ? "gold" : "green"}>{c.daysLate} late</Pill>
              </div>
            </div>
            <FilePreview fileKey={c.proofKey} contentType={c.contentType} />
            {c.note && <p className="rounded-2xl bg-surface-2 px-3 py-2 text-sm">“{c.note}”</p>}
            <ReviewActions
              action={reviewCheckinAction}
              id={c.id}
              extra={<CheckinVerifyFields claimedPresent={c.daysPresent} claimedLate={c.daysLate} />}
            />
          </Card>
        ))}
      </div>
    </>
  );
}

async function Claims() {
  const items = await db.query.badgeClaim.findMany({
    where: eq(badgeClaim.status, "pending"),
    orderBy: asc(badgeClaim.createdAt),
    with: { user: true, badge: true },
  });
  if (!items.length) return <EmptyState icon="✨" title="No badge claims waiting" />;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {items.map((c) => (
        <Card key={c.id} className="space-y-3">
          <Student id={c.userId} name={c.user.name} sub={`Sent ${prettyDate(c.createdAt, "MMM d")}`} />
          <div className="flex items-center gap-3 rounded-2xl bg-gold-soft p-3">
            <span className="text-3xl">{c.badge.emoji}</span>
            <span>
              <span className="block font-semibold">{c.badge.name}</span>
              <span className="block text-xs text-muted">
                {c.badge.description} · +{c.badge.points} pts
              </span>
            </span>
          </div>
          {c.proofKey && <FilePreview fileKey={c.proofKey} contentType={c.contentType} />}
          {c.note && <p className="rounded-2xl bg-surface-2 px-3 py-2 text-sm">“{c.note}”</p>}
          <ReviewActions action={reviewClaimAction} id={c.id} />
        </Card>
      ))}
    </div>
  );
}

async function BucksSubmissions() {
  const [items, balances] = await Promise.all([
    db.query.bucksSubmission.findMany({
      where: eq(bucksSubmission.status, "pending"),
      orderBy: asc(bucksSubmission.createdAt),
      with: { user: { with: { profile: true } }, task: true },
    }),
    getAllBalances(),
  ]);
  if (!items.length) return <EmptyState icon="✨" title="No CM2 Bucks tasks waiting" />;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {items.map((c) => (
        <Card key={c.id} className="space-y-3">
          <Student
            id={c.userId}
            name={c.user.name}
            avatarKey={c.user.profile?.avatarKey}
            sub={`Sent ${prettyDate(c.createdAt, "MMM d")} · ${balances.bucks.get(c.userId) ?? 0} Bucks · ${formatHours(balances.hours.get(c.userId) ?? 0)} service hrs`}
          />
          <div className="flex items-center gap-3 rounded-2xl bg-gold-soft p-3">
            <span className="text-3xl">{c.task.emoji}</span>
            <span>
              <span className="block font-semibold">{c.task.title}</span>
              <span className="block text-xs text-muted">
                +{c.task.bucks} CM2 Bucks{c.task.points ? ` · +${c.task.points} pts` : ""}
                {c.task.description ? ` · ${c.task.description}` : ""}
              </span>
            </span>
          </div>
          {c.proofKey ? <FilePreview fileKey={c.proofKey} contentType={c.contentType} /> : <p className="text-xs text-muted">No photo sent.</p>}
          {c.note && <p className="rounded-2xl bg-surface-2 px-3 py-2 text-sm">“{c.note}”</p>}
          <ReviewActions action={reviewBucksSubmissionAction} id={c.id} />
        </Card>
      ))}
    </div>
  );
}

async function ServiceHours() {
  const items = await db.query.serviceHour.findMany({
    where: eq(serviceHour.status, "pending"),
    orderBy: asc(serviceHour.createdAt),
    with: { user: { with: { profile: true } } },
  });
  if (!items.length) return <EmptyState icon="✨" title="No service hours waiting" />;
  return (
    <>
      <p className="mb-4 rounded-2xl bg-info-soft px-4 py-3 text-sm">
        Check the proof or call the organization if you need to. You can fix the number of hours before you approve.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {items.map((h) => (
          <Card key={h.id} className="space-y-3">
            <Student id={h.userId} name={h.user.name} avatarKey={h.user.profile?.avatarKey} sub={`Sent ${prettyDate(h.createdAt, "MMM d")}`} />
            <div className="rounded-2xl bg-brand-soft p-3">
              <p className="font-semibold">🌱 {h.organization}</p>
              <p className="text-xs text-muted">
                {h.activity ? `${h.activity} · ` : ""}
                {prettyDate(h.date, "EEE, MMM d, yyyy")} · {formatHours(h.hours)} hours
              </p>
            </div>
            {h.proofKey ? <FilePreview fileKey={h.proofKey} contentType={h.contentType} /> : <p className="text-xs text-muted">No proof attached.</p>}
            {h.note && <p className="rounded-2xl bg-surface-2 px-3 py-2 text-sm">“{h.note}”</p>}
            <ReviewActions
              action={reviewServiceHoursAction}
              id={h.id}
              extra={
                <label className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-muted">Hours to approve</span>
                  <input
                    name="hours"
                    type="number"
                    min={0.25}
                    max={24}
                    step={0.25}
                    defaultValue={h.hours}
                    className="h-9 w-24 rounded-xl border border-border bg-surface-2 px-2 text-sm"
                  />
                </label>
              }
            />
          </Card>
        ))}
      </div>
    </>
  );
}
