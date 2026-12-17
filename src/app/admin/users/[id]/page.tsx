import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { ArrowLeft, BellRing, ChevronDown, Eye, FileText, KeyRound, Mail, Pause, Pencil, Play, ShieldCheck, ShieldOff, Trash2, Undo2 } from "lucide-react";
import { AdminForm } from "@/components/admin/admin-forms";
import { PhotoGallery } from "@/components/admin/photo-gallery";
import { StudentClockSummary } from "@/components/admin/student-clock";
import { StudentBucksCard } from "@/components/admin/student-bucks";
import { EligibilityCard } from "@/components/app/eligibility-card";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Card, Eyebrow, Pill, SectionTitle, reviewLabel, reviewTone } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { db } from "@/db";
import {
  attendanceCheckin,
  badge,
  counselorVerification,
  pointEvent,
  profile,
  reportCard,
  schoolCheckin,
  SCHOOL_STATUSES,
  user,
  userBadge,
} from "@/db/schema";
import {
  adjustPointsAction,
  awardBadgeAction,
  banUserAction,
  impersonateAction,
  remindStudentAction,
  removeUserAction,
  resendInviteAction,
  setEligibilityAction,
  setSchoolStatusAction,
  updateStudentInfoAction,
  sendCounselorVerificationAction,
  sendResetAction,
  unbanUserAction,
  updateUserAction,
} from "@/actions/admin";
import { getCohorts } from "@/lib/admin-data";
import { ageOn, currentMonth, monthLabel, prettyDate, zonedToday } from "@/lib/dates";
import { getEligibility, SCHOOL_STATUS_LABEL } from "@/lib/eligibility";
import { NO_GPA } from "@/lib/monthly";
import { getUserMonthPoints, getUserTotalPoints } from "@/lib/leaderboard";
import { requireAdmin } from "@/lib/session";
import { fileUrl } from "@/lib/storage";

export const metadata: Metadata = { title: "Student" };

const KIND_ORDER = { attendance: 0, grades: 1, gpa: 2 } as const;
const KIND_TITLE = { attendance: "Attendance", grades: "Grades", gpa: "GPA" } as const;

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium break-words">{value || <span className="text-muted">—</span>}</dd>
    </div>
  );
}

export default async function UserDetail({ params }: PageProps<"/admin/users/[id]">) {
  const { user: me } = await requireAdmin();
  const { id } = await params;
  const u = await db.query.user.findFirst({ where: eq(user.id, id) });
  if (!u) notFound();
  const [p, cohorts, elig, monthPts, totalPts, cards, checkins, badges, allBadges, verifications, points, monthly] = await Promise.all([
    db.query.profile.findFirst({ where: eq(profile.userId, id) }),
    getCohorts(),
    getEligibility(id),
    getUserMonthPoints(id, currentMonth()),
    getUserTotalPoints(id),
    db.select().from(reportCard).where(eq(reportCard.userId, id)).orderBy(desc(reportCard.createdAt)).limit(10),
    db.select().from(attendanceCheckin).where(eq(attendanceCheckin.userId, id)).orderBy(desc(attendanceCheckin.weekOf)).limit(12),
    db
      .select({ ub: userBadge, b: badge })
      .from(userBadge)
      .innerJoin(badge, eq(badge.id, userBadge.badgeId))
      .where(eq(userBadge.userId, id))
      .orderBy(desc(userBadge.awardedAt)),
    db.select().from(badge).where(eq(badge.active, true)),
    db.select().from(counselorVerification).where(eq(counselorVerification.userId, id)).orderBy(desc(counselorVerification.createdAt)).limit(5),
    db.select().from(pointEvent).where(eq(pointEvent.userId, id)).orderBy(desc(pointEvent.createdAt)).limit(8),
    db.query.schoolCheckin.findMany({
      where: eq(schoolCheckin.userId, id),
      orderBy: desc(schoolCheckin.month),
      with: { files: true },
      limit: 12,
    }),
  ]);
  const schoolStatus = p?.schoolStatus ?? "in_school";
  const isStudent = (u.role ?? "student") === "student";
  const today = zonedToday().iso;

  return (
    <div className="animate-rise">
      <Link href="/admin/users" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> All users
      </Link>

      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center">
        <Avatar name={u.name} avatarKey={p?.avatarKey} size={72} />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-3xl font-bold tracking-tight">{u.name}</h1>
          <p className="text-sm break-all text-muted">
            {u.email}
            {p?.preferredName && ` · goes by ${p.preferredName}`}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Pill tone="blue">{u.role}</Pill>
            {u.banned && <Pill tone="red">Paused{u.banReason ? `: ${u.banReason}` : ""}</Pill>}
            {!p?.onboardedAt && isStudent && <Pill>Not activated</Pill>}
            {isStudent && schoolStatus !== "in_school" && <Pill tone="blue">{SCHOOL_STATUS_LABEL[schoolStatus]}</Pill>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {isStudent && p?.onboardedAt && !u.banned && (
            <form action={impersonateAction}>
              <input type="hidden" name="userId" value={u.id} />
              <Button size="sm" variant="secondary">
                <Eye /> View as
              </Button>
            </form>
          )}
          {!p?.onboardedAt && (
            <AdminForm action={resendInviteAction}>
              <input type="hidden" name="userId" value={u.id} />
              <SubmitButton size="sm" variant="secondary" pendingText="Sending…">
                <Mail /> Resend invite
              </SubmitButton>
            </AdminForm>
          )}
          {p?.onboardedAt && (
            <AdminForm action={sendResetAction}>
              <input type="hidden" name="userId" value={u.id} />
              <SubmitButton size="sm" variant="secondary" pendingText="Sending…">
                <KeyRound /> Reset password
              </SubmitButton>
            </AdminForm>
          )}
          {u.id !== me.id &&
            (u.banned ? (
              <AdminForm action={unbanUserAction}>
                <input type="hidden" name="userId" value={u.id} />
                <SubmitButton size="sm" variant="secondary">
                  <Play /> Re-activate
                </SubmitButton>
              </AdminForm>
            ) : (
              <Sheet
                title={`Pause ${u.name.split(" ")[0]}'s account?`}
                description="Pausing LOCKS the account: they're signed out and can't log in at all until you re-activate it. Their data is kept. If they should still be able to log in but aren't eligible for IGNITE right now, use “Put on hold” instead."
                trigger={
                  <Button size="sm" variant="secondary">
                    <Pause /> Pause
                  </Button>
                }
              >
                <AdminForm action={banUserAction} className="space-y-4">
                  <input type="hidden" name="userId" value={u.id} />
                  <Field label="Reason (shown to staff only)">
                    <Input name="reason" placeholder="e.g. Not meeting school requirements" />
                  </Field>
                  <SubmitButton block variant="danger">
                    Pause account
                  </SubmitButton>
                </AdminForm>
              </Sheet>
            ))}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          {isStudent && (
            <div className="space-y-3">
              <EligibilityCard eligibility={elig} staff />
              <Card className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {elig.status === "on_hold" ? (
                    <Sheet
                      title={`Take ${u.name.split(" ")[0]} off hold?`}
                      description="Marks them eligible now, even if a requirement is still missing. They'll get a notification."
                      trigger={
                        <Button size="sm">
                          <ShieldCheck /> Take off hold
                        </Button>
                      }
                    >
                      <AdminForm action={setEligibilityAction} className="space-y-4">
                        <input type="hidden" name="userId" value={u.id} />
                        <input type="hidden" name="mode" value="release" />
                        <Field label="Note to student (optional)">
                          <Input name="note" placeholder="e.g. Grades are back up. Welcome back!" maxLength={300} />
                        </Field>
                        <SubmitButton block>Take off hold</SubmitButton>
                      </AdminForm>
                    </Sheet>
                  ) : (
                    <Sheet
                      title={`Put ${u.name.split(" ")[0]} on hold?`}
                      description="They can still log in and upload, but they show as “On hold” (not eligible for IGNITE activities) until you take them off hold."
                      trigger={
                        <Button size="sm" variant="secondary">
                          <ShieldOff /> Put on hold
                        </Button>
                      }
                    >
                      <AdminForm action={setEligibilityAction} className="space-y-4">
                        <input type="hidden" name="userId" value={u.id} />
                        <input type="hidden" name="mode" value="hold" />
                        <Field label="Reason (the student sees this)">
                          <Textarea name="note" rows={3} required maxLength={300} placeholder="e.g. Missed school 3 days last week. Let's meet to talk about a plan." />
                        </Field>
                        <SubmitButton block variant="danger">
                          Put on hold
                        </SubmitButton>
                      </AdminForm>
                    </Sheet>
                  )}
                  {elig.overridden && (
                    <AdminForm action={setEligibilityAction}>
                      <input type="hidden" name="userId" value={u.id} />
                      <input type="hidden" name="mode" value="auto" />
                      <SubmitButton size="sm" variant="ghost" pendingText="Saving…">
                        <Undo2 /> Back to automatic
                      </SubmitButton>
                    </AdminForm>
                  )}
                  {elig.checks.some((c) => c.state === "missing" || c.state === "failed") && (
                    <AdminForm action={remindStudentAction}>
                      <input type="hidden" name="userId" value={u.id} />
                      <SubmitButton size="sm" variant="ghost" pendingText="Sending…">
                        <BellRing /> Email reminder
                      </SubmitButton>
                    </AdminForm>
                  )}
                </div>
                <details className="text-sm text-muted">
                  <summary className="cursor-pointer font-semibold text-fg">How statuses work</summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    <li>
                      <b>Eligible / Needs action / On hold</b> are set automatically from the monthly school check-in (due the
                      first Monday of each month) and counselor info. A student goes <b>on hold</b> automatically when an approved
                      check-in shows a class not passing, or when staff put them on hold. Students marked <b>GED program</b> or{" "}
                      <b>Out of school</b> skip all school requirements.
                    </li>
                    <li>
                      <b>Take off hold</b> marks them eligible right away. <b>Back to automatic</b> lets the app decide again (for
                      example, after their next check-in shows every class passing).
                    </li>
                    <li>
                      <b>Pause</b> (top of the page) is different: it locks the account so they can&apos;t log in at all. Use it
                      only when someone leaves the program or must be removed for now.
                    </li>
                  </ul>
                </details>
              </Card>
            </div>
          )}

          {isStudent && (
            <Card id="school-status" className="scroll-mt-20">
              <Eyebrow className="mb-1">School status</Eyebrow>
              <p className="mb-3 text-sm text-muted">
                Students in a GED program or out of school don&apos;t have report cards or school attendance, so they skip the monthly
                check-in and counselor requirement.
              </p>
              <AdminForm action={setSchoolStatusAction} className="space-y-3">
                <input type="hidden" name="userId" value={u.id} />
                <div className="grid gap-2 sm:grid-cols-3">
                  {SCHOOL_STATUSES.map((st) => (
                    <label
                      key={st}
                      className="flex cursor-pointer items-start gap-2 rounded-2xl border border-border bg-surface-2 px-3 py-2.5 text-sm transition-colors has-[:checked]:border-brand has-[:checked]:bg-brand-soft"
                    >
                      <input type="radio" name="schoolStatus" value={st} defaultChecked={schoolStatus === st} className="mt-0.5 accent-[var(--brand)]" />
                      <span>
                        <span className="block font-semibold">{SCHOOL_STATUS_LABEL[st]}</span>
                        <span className="block text-xs text-muted">{st === "in_school" ? "Monthly check-in required" : "Skips school uploads"}</span>
                      </span>
                    </label>
                  ))}
                </div>
                <SubmitButton size="sm" variant="secondary" pendingText="Saving…">
                  Save school status
                </SubmitButton>
              </AdminForm>
            </Card>
          )}

          <Card id="profile" className="scroll-mt-20">
            <div className="mb-4 flex items-center justify-between gap-3">
              <Eyebrow>Profile</Eyebrow>
              <Sheet
                title={`Edit ${u.name.split(" ")[0]}'s info`}
                description="Changes save right away. Changing the email changes what they sign in with."
                trigger={
                  <Button size="sm" variant="secondary">
                    <Pencil /> Edit info
                  </Button>
                }
              >
                <AdminForm action={updateStudentInfoAction} className="space-y-4">
                  <input type="hidden" name="userId" value={u.id} />
                  <Field label="Full name">
                    <Input name="name" required defaultValue={u.name} />
                  </Field>
                  <Field label="Login email">
                    <Input name="email" type="email" required defaultValue={u.email} autoComplete="off" />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Preferred name">
                      <Input name="preferredName" defaultValue={p?.preferredName ?? ""} />
                    </Field>
                    <Field label="Birthday">
                      <Input name="birthday" type="date" defaultValue={p?.birthday ?? ""} />
                    </Field>
                    <Field label="Phone">
                      <Input name="phone" type="tel" defaultValue={p?.phone ?? ""} />
                    </Field>
                    <Field label="T-shirt size">
                      <Select name="tshirtSize" defaultValue={p?.tshirtSize ?? ""}>
                        <option value="">—</option>
                        {["XS", "S", "M", "L", "XL", "2XL", "3XL"].map((x) => (
                          <option key={x} value={x}>
                            {x}
                          </option>
                        ))}
                        {p?.tshirtSize && !["XS", "S", "M", "L", "XL", "2XL", "3XL"].includes(p.tshirtSize) && (
                          <option value={p.tshirtSize}>{p.tshirtSize}</option>
                        )}
                      </Select>
                    </Field>
                    <Field label="School">
                      <Input name="school" defaultValue={p?.school ?? ""} />
                    </Field>
                    <Field label="Grade">
                      <Input name="gradeLevel" defaultValue={p?.gradeLevel ?? ""} placeholder="e.g. 10th" />
                    </Field>
                  </div>
                  <p className="pt-2 text-sm font-semibold">Parent / guardian</p>
                  <Field label="Name">
                    <Input name="guardianName" defaultValue={p?.guardianName ?? ""} />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Phone">
                      <Input name="guardianPhone" type="tel" defaultValue={p?.guardianPhone ?? ""} />
                    </Field>
                    <Field label="Email">
                      <Input name="guardianEmail" type="email" defaultValue={p?.guardianEmail ?? ""} />
                    </Field>
                  </div>
                  <p className="pt-2 text-sm font-semibold">Guidance counselor</p>
                  <Field label="Name">
                    <Input name="counselorName" defaultValue={p?.counselorName ?? ""} />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Email">
                      <Input name="counselorEmail" type="email" defaultValue={p?.counselorEmail ?? ""} />
                    </Field>
                    <Field label="Phone">
                      <Input name="counselorPhone" type="tel" defaultValue={p?.counselorPhone ?? ""} />
                    </Field>
                  </div>
                  <SubmitButton block>Save info</SubmitButton>
                </AdminForm>
              </Sheet>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
              <Info label="School" value={p?.school} />
              <Info label="Grade" value={p?.gradeLevel} />
              <Info
                label="Birthday"
                value={p?.birthday && `${prettyDate(p.birthday, "MMM d, yyyy")} (${ageOn(p.birthday, today)})`}
              />
              <Info label="Phone" value={p?.phone} />
              <Info label="T-shirt" value={p?.tshirtSize} />
              <Info label="Joined" value={prettyDate(u.createdAt, "MMM d, yyyy")} />
              <Info label="Guardian" value={p?.guardianName} />
              <Info label="Guardian phone" value={p?.guardianPhone} />
              <Info label="Guardian email" value={p?.guardianEmail} />
            </dl>
          </Card>

          {isStudent && (
            <Card id="counselor" className="scroll-mt-20">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Eyebrow className="mb-2">Guidance counselor</Eyebrow>
                  <p className="font-semibold">{p?.counselorName ?? "Not provided"}</p>
                  <p className="text-sm text-muted">{[p?.counselorEmail, p?.counselorPhone].filter(Boolean).join(" · ")}</p>
                </div>
                {p?.counselorEmail && (
                  <AdminForm action={sendCounselorVerificationAction}>
                    <input type="hidden" name="userId" value={u.id} />
                    <SubmitButton size="sm" pendingText="Sending…">
                      <ShieldCheck /> Request verification
                    </SubmitButton>
                  </AdminForm>
                )}
              </div>
              {verifications.length > 0 && (
                <ul className="mt-4 space-y-2">
                  {verifications.map((v) => (
                    <li key={v.id} className="rounded-2xl bg-surface-2 px-4 py-3 text-sm">
                      <div className="flex items-center justify-between">
                        <span>Sent {prettyDate(v.createdAt, "MMM d")} to {v.counselorEmail}</span>
                        <Pill tone={v.status === "completed" ? "green" : "gold"}>{v.status}</Pill>
                      </div>
                      {v.status === "completed" && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Pill tone={v.enrolled ? "green" : "red"}>Enrolled: {v.enrolled ? "Yes" : "No"}</Pill>
                          <Pill tone={v.attendanceGood ? "green" : "red"}>On-time attendance: {v.attendanceGood ? "Yes" : "No"}</Pill>
                          <Pill tone={v.passing ? "green" : "red"}>Passing: {v.passing ? "Yes" : "No"}</Pill>
                        </div>
                      )}
                      {v.comments && <p className="mt-2 text-muted">“{v.comments}”</p>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {isStudent && (
            <div>
              <SectionTitle className="mt-0 scroll-mt-20" id="school-records">
                Monthly school check-ins
              </SectionTitle>
              {schoolStatus !== "in_school" && (
                <p className="mb-3 text-sm text-muted">Not required — marked {SCHOOL_STATUS_LABEL[schoolStatus]}.</p>
              )}
              {monthly.length ? (
                <div className="space-y-2">
                  {monthly.map((c) => {
                    const files = [...c.files].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.position - b.position);
                    return (
                      <details key={c.id} className="group rounded-2xl border border-border bg-surface">
                        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm">
                          <span className="flex-1">
                            <span className="font-semibold">{monthLabel(c.month)}</span>
                            <span className="text-muted">
                              {c.gpa && c.gpa !== NO_GPA ? ` · GPA ${c.gpa}` : ""}
                              {c.daysAbsent != null ? ` · ${c.daysAbsent} absent` : ""}
                              {c.timesLate != null ? ` · ${c.timesLate} late` : ""}
                              {c.allPassing === false ? " · not all passing" : c.allPassing ? " · all passing" : ""}
                              {` · ${files.length} photo${files.length === 1 ? "" : "s"}`}
                            </span>
                          </span>
                          <Pill tone={c.allPassing === false && c.status === "approved" ? "red" : reviewTone(c.status)}>{reviewLabel(c.status)}</Pill>
                          <ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" />
                        </summary>
                        <div className="space-y-3 border-t border-border px-4 py-3">
                          <PhotoGallery
                            photos={files.map((f) => ({
                              url: fileUrl(f.fileKey)!,
                              contentType: f.contentType,
                              label: `${KIND_TITLE[f.kind]} ${f.position + 1}`,
                            }))}
                          />
                          {c.note && <p className="text-sm text-muted">Student: “{c.note}”</p>}
                          {c.reviewNote && <p className="text-sm text-muted">Staff: “{c.reviewNote}”</p>}
                          {c.status === "pending" && (
                            <Link href="/admin/reviews?tab=monthly" className="inline-block text-sm font-semibold text-brand">
                              Review in the queue →
                            </Link>
                          )}
                        </div>
                      </details>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted">None yet.</p>
              )}

              {(cards.length > 0 || checkins.length > 0) && (
                <details className="mt-4 rounded-2xl border border-border bg-surface">
                  <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Earlier records (report cards & weekly check-ins)</summary>
                  <div className="space-y-3 border-t border-border px-4 py-3">
                    {cards.map((c) => (
                      <a key={c.id} href={fileUrl(c.fileKey)!} target="_blank" rel="noreferrer" className="flex items-center gap-3 text-sm hover:underline">
                        <FileText className="size-4 text-muted" />
                        <span className="flex-1">
                          Report card · {prettyDate(c.createdAt, "MMM d, yyyy")}
                          {c.gpa && ` · GPA ${c.gpa}`}
                          {c.allPassing === false && " · not all passing"}
                        </span>
                        <Pill tone={reviewTone(c.status)}>{reviewLabel(c.status)}</Pill>
                      </a>
                    ))}
                    {checkins.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {checkins.map((c) => (
                          <a key={c.id} href={fileUrl(c.proofKey) ?? "#"} target="_blank" rel="noreferrer">
                            <Pill tone={c.mismatch ? "red" : reviewTone(c.status)}>
                              {prettyDate(c.weekOf, "M/d")} ·{" "}
                              {c.verifiedPresent != null
                                ? `${c.verifiedPresent}d verified${c.verifiedLate ? ` · ${c.verifiedLate} late` : ""}`
                                : `${c.daysPresent}d${c.daysLate ? ` · ${c.daysLate} late` : ""} · ${reviewLabel(c.status)}`}
                            </Pill>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </details>
              )}

              <SectionTitle>Clock-ins</SectionTitle>
              <StudentClockSummary userId={id} />
            </div>
          )}
        </div>

        <div className="space-y-6 lg:col-span-2">
          <Card>
            <Eyebrow className="mb-4">Account settings</Eyebrow>
            <AdminForm action={updateUserAction} className="space-y-4">
              <input type="hidden" name="userId" value={u.id} />
              <Field label="Full name">
                <Input name="name" defaultValue={u.name} />
              </Field>
              <Field label="Role">
                <Select name="role" defaultValue={u.role ?? "student"}>
                  <option value="student">Student</option>
                  <option value="tutor">Tutor</option>
                  <option value="admin">Admin</option>
                </Select>
              </Field>
              <Field label="Group">
                <Select name="cohortId" defaultValue={p?.cohortId ?? ""}>
                  <option value="">No group</option>
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <SubmitButton block>Save</SubmitButton>
            </AdminForm>
          </Card>

          {isStudent && (
            <Card>
              <Eyebrow className="mb-3">Points</Eyebrow>
              <div className="flex gap-6">
                <div>
                  <p className="font-display text-3xl font-bold">{monthPts}</p>
                  <p className="text-xs text-muted">this month</p>
                </div>
                <div>
                  <p className="font-display text-3xl font-bold">{totalPts}</p>
                  <p className="text-xs text-muted">lifetime</p>
                </div>
              </div>
              <ul className="mt-4 space-y-1.5 text-sm">
                {points.map((e) => (
                  <li key={e.id} className="flex justify-between gap-2">
                    <span className="truncate text-muted">{e.reason}</span>
                    <span className={e.points > 0 ? "font-semibold text-brand" : "font-semibold text-danger"}>
                      {e.points > 0 ? "+" : ""}
                      {e.points}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex gap-2">
                <Sheet title="Adjust points" trigger={<Button size="sm" variant="secondary" className="flex-1">Adjust points</Button>}>
                  <AdminForm action={adjustPointsAction} className="space-y-4">
                    <input type="hidden" name="userId" value={u.id} />
                    <Field label="Points (use negative to remove)">
                      <Input name="points" type="number" required placeholder="25" />
                    </Field>
                    <Field label="Reason (student sees this)">
                      <Input name="reason" required placeholder="Helped set up the community event" />
                    </Field>
                    <SubmitButton block>Save</SubmitButton>
                  </AdminForm>
                </Sheet>
                <Sheet title="Award a badge" trigger={<Button size="sm" variant="gold" className="flex-1">Award badge</Button>}>
                  <AdminForm action={awardBadgeAction} className="space-y-4">
                    <input type="hidden" name="userId" value={u.id} />
                    <Field label="Badge">
                      <Select name="badgeId" required defaultValue="">
                        <option value="" disabled>
                          Pick a badge
                        </option>
                        {allBadges.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.emoji} {b.name} (+{b.points})
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Note to student">
                      <Input name="note" placeholder="So proud of you!" />
                    </Field>
                    <SubmitButton block variant="gold">
                      Award ⭐
                    </SubmitButton>
                  </AdminForm>
                </Sheet>
              </div>
            </Card>
          )}

          {isStudent && <StudentBucksCard userId={u.id} today={today} />}

          {badges.length > 0 && (
            <Card>
              <Eyebrow className="mb-3">Badges</Eyebrow>
              <div className="flex flex-wrap gap-2">
                {badges.map(({ ub, b }) => (
                  <Pill key={ub.id} tone="gold">
                    {b.emoji} {b.name} · {prettyDate(ub.awardedAt, "M/d/yy")}
                  </Pill>
                ))}
              </div>
            </Card>
          )}

          {u.id !== me.id && (
            <Sheet
              title="Delete account permanently?"
              description="This removes the account and all their submissions. This can't be undone — consider pausing instead."
              trigger={
                <Button variant="danger-ghost" size="sm" block>
                  <Trash2 /> Delete account
                </Button>
              }
            >
              <AdminForm action={removeUserAction} className="space-y-4">
                <input type="hidden" name="userId" value={u.id} />
                <Field label="Type DELETE to confirm">
                  <Input name="confirm" required autoComplete="off" />
                </Field>
                <SubmitButton block variant="danger">
                  Delete {u.name}
                </SubmitButton>
              </AdminForm>
            </Sheet>
          )}
        </div>
      </div>
    </div>
  );
}
