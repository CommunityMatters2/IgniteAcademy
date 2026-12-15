import type { Metadata } from "next";
import { CalendarCheck, Mail, MailCheck, Send, Sparkles, Users } from "lucide-react";
import { AdminForm } from "@/components/admin/admin-forms";
import { SubmitButton, Switch } from "@/components/ui/form";
import { Card, CardTitle, EmptyState, PageHeader, Pill, SectionTitle, Stat } from "@/components/ui/primitives";
import { sendMonthlyCheckinEmailsAction, sendMonthlyCheckinTestAction, sendRemindersAction, sendTestReminderAction } from "@/actions/admin";
import { renderTemplate } from "@/lib/email";
import { prettyDate } from "@/lib/dates";
import {
  adminDigestMessage,
  buildAdminDigest,
  buildMonthlyCheckinEmails,
  buildStudentReminders,
  monthlyCheckinMessage,
  sampleMonthlyCheckin,
  getAdminRecipients,
  getRecentReminderSends,
  REMINDER_COOLDOWN_DAYS,
  SAMPLE_DIGEST,
  SAMPLE_STUDENT_REMINDER,
  studentNudgeMessage,
} from "@/lib/reminders";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Reminder emails" };

function Preview({ title, subject, html }: { title: string; subject: string; html: string }) {
  return (
    <Card className="overflow-hidden p-0">
      <div className="border-b border-border px-5 py-3">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">{title}</p>
        <p className="truncate text-sm font-semibold">{subject}</p>
      </div>
      {/* sandbox with no permissions: the preview can't run scripts or navigate this page. */}
      <iframe title={title} srcDoc={html} sandbox="" loading="lazy" className="h-[880px] w-full bg-[#0A0A0B]" />
    </Card>
  );
}

export default async function RemindersAdmin() {
  const { user: me } = await requireAdmin();
  const [monthly, students, digest, admins, recent] = await Promise.all([
    buildMonthlyCheckinEmails(),
    buildStudentReminders({ withLinks: false }),
    buildAdminDigest(),
    getAdminRecipients(),
    getRecentReminderSends(),
  ]);

  const sampleStudent = students.find((s) => !s.todos.some((t) => t.key === "activate")) ?? students[0];
  const studentMsg = studentNudgeMessage(sampleStudent ?? SAMPLE_STUDENT_REMINDER());
  const adminMsg = adminDigestMessage(me, digest.length ? digest : SAMPLE_DIGEST());
  const [studentHtml, adminHtml] = await Promise.all([renderTemplate(studentMsg.element), renderTemplate(adminMsg.element)]);
  const digestTotal = digest.reduce((a, d) => a + d.count, 0);
  const monthlyMsg = monthlyCheckinMessage(monthly[0] ?? { email: me.email, firstName: "Jordan", props: sampleMonthlyCheckin() });
  const monthlyHtml = await renderTemplate(monthlyMsg.element);

  return (
    <div className="animate-rise">
      <PageHeader
        title="Reminder emails"
        subtitle={`Friendly nudges for students with something to finish, and a to-review digest for admins. They also go out automatically every Monday morning. Nobody gets the same email twice within ${REMINDER_COOLDOWN_DAYS} days.`}
      />

      {/* Monthly school check-in email + IGNITE AI announcement */}
      <Card className="mb-8 border-brand/40">
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-2">
            <div>
              <p className="flex items-center gap-2 font-display text-lg font-semibold">
                <CalendarCheck className="size-5 text-brand" /> Monthly check-in email
                <Pill tone="gold">
                  <Sparkles className="size-3" /> + IGNITE AI launch
                </Pill>
              </p>
              <p className="mt-1 text-sm text-muted">
                A personal email for every student whose monthly check-in needs action: their attendance, report card and GPA status,
                the due dates, how to do it, and an announcement introducing IGNITE AI. Students who are approved, in review, GED or out of
                school, or not activated yet are left out.
              </p>
            </div>
            <Stat label="Students who need it" value={monthly.length} icon={<Users className="size-4" />} />
            <AdminForm action={sendMonthlyCheckinTestAction}>
              <SubmitButton size="sm" variant="secondary" pendingText="Sending…">
                <Mail /> Send a test to me
              </SubmitButton>
            </AdminForm>
            <AdminForm action={sendMonthlyCheckinEmailsAction} className="space-y-3">
              <Switch name="force" label="Include students emailed in the last 3 days" />
              <label className="flex items-start gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3 text-sm">
                <input type="checkbox" name="confirm" required className="mt-0.5 size-4 accent-[var(--color-brand)]" />
                I&apos;ve checked the preview and want to email {monthly.length} student{monthly.length === 1 ? "" : "s"}.
              </label>
              <SubmitButton block pendingText="Sending…" disabled={!monthly.length}>
                <Send /> Send to {monthly.length} student{monthly.length === 1 ? "" : "s"}
              </SubmitButton>
            </AdminForm>
            {monthly.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer font-semibold">Who gets it</summary>
                <p className="mt-2 text-muted">{monthly.map((m) => m.firstName).join(", ")}</p>
              </details>
            )}
          </div>
          <div className="lg:col-span-3">
            <Preview title={monthly[0] ? `Preview · ${monthly[0].firstName}` : "Preview · example"} subject={monthlyMsg.subject} html={monthlyHtml.html} />
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Students to nudge" value={students.length} icon={<Users className="size-4" />} />
        <Stat label="Waiting for admins" value={digestTotal} hint={`${admins.length} admin${admins.length === 1 ? "" : "s"}`} icon={<MailCheck className="size-4" />} />
        <Stat
          label="Last sent"
          value={recent[0] ? prettyDate(recent[0].sentAt, "MMM d") : "Never"}
          hint={recent[0] ? `${recent[0].students} students · ${recent[0].admins} admins` : undefined}
          icon={<Mail className="size-4" />}
        />
        <Card className="col-span-2 p-4 sm:p-5 lg:col-span-1">
          <CardTitle className="text-sm">Send a test to yourself</CardTitle>
          <div className="mt-3 flex flex-wrap gap-2">
            <AdminForm action={sendTestReminderAction}>
              <input type="hidden" name="kind" value="student" />
              <SubmitButton size="sm" variant="secondary" pendingText="Sending…">
                Student email
              </SubmitButton>
            </AdminForm>
            <AdminForm action={sendTestReminderAction}>
              <input type="hidden" name="kind" value="admin" />
              <SubmitButton size="sm" variant="secondary" pendingText="Sending…">
                Admin email
              </SubmitButton>
            </AdminForm>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardTitle>Send now</CardTitle>
            <p className="mt-1 text-sm text-muted">
              Emails {students.length} student{students.length === 1 ? "" : "s"}
              {digest.length ? ` and ${admins.length} admin${admins.length === 1 ? "" : "s"}` : " (admins have nothing waiting)"}.
            </p>
            <AdminForm action={sendRemindersAction} className="mt-4 space-y-3">
              <Switch name="force" label="Include people emailed recently" description={`Normally skipped for ${REMINDER_COOLDOWN_DAYS} days.`} />
              <label className="flex items-start gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3 text-sm">
                <input type="checkbox" name="confirm" required className="mt-0.5 size-4 accent-[var(--color-brand)]" />
                I&apos;ve checked the previews and want to send these emails.
              </label>
              <SubmitButton block pendingText="Sending…">
                <Send /> Send reminders now
              </SubmitButton>
            </AdminForm>
          </Card>

          <SectionTitle>Who gets a nudge</SectionTitle>
          {students.length ? (
            <Card className="divide-y divide-border p-0">
              {students.map((s) => (
                <div key={s.userId} className="px-5 py-3">
                  <p className="font-semibold">{s.name}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {s.todos.map((t) => (
                      <Pill key={t.key}>
                        {t.emoji} {t.title}
                      </Pill>
                    ))}
                    {s.clock.map((t) => (
                      <Pill key={t.key} tone="gold">
                        {t.emoji} {t.key === "clock_out" ? "Forgot to clock out" : "No visit in 7+ days"}
                      </Pill>
                    ))}
                  </div>
                </div>
              ))}
            </Card>
          ) : (
            <EmptyState title="Everyone's all set 🎉" body="No student has anything to finish right now." />
          )}
        </div>

        <div className="grid gap-4 lg:col-span-3 xl:grid-cols-2">
          <Preview
            title={sampleStudent ? `Student · ${sampleStudent.name}` : "Student · example"}
            subject={studentMsg.subject}
            html={studentHtml.html}
          />
          <Preview title={digest.length ? "Admin digest" : "Admin digest · example"} subject={adminMsg.subject} html={adminHtml.html} />
        </div>
      </div>
    </div>
  );
}
