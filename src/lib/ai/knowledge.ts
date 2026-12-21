import type { ProgramSettings } from "@/lib/settings";

/**
 * What IGNITE AI knows about the program and the app. Keep it short and factual; when a page
 * changes, update the matching line here. Point values come from live Settings.
 */
export function programGuide(s: ProgramSettings): string {
  const p = s.points;
  return `# About IGNITE Academy
IGNITE Academy is a Community Matters 2 (CM2) youth program in Poughkeepsie, NY. Tagline: "Show up. Level up. IGNITE."
IGNITE is a privilege: students stay eligible by being enrolled in school, on time and passing. Students marked GED program or Out of school skip the school requirements.
Eligibility shows as Eligible, Needs action or On hold, with a checklist on Home.

# Pages in the student app (link them as markdown with these paths)
- [Home](/home): eligibility ring and checklist, this month's points and rank, check-in streak, badges, next tutoring session, birthdays, announcements.
- [School](/school): the monthly school check-in.${s.requireMonthlyCheckin ? ` It's due the first Monday of each month and covers last month: Infinite Campus attendance & tardies screenshots (up to 3), grades or report card (up to 6) and GPA (up to 2). Start one at [Monthly school check-in](/school?add=monthly). Staff review it; approval earns ${p.monthlyCheckin} points.` : ""}
- [Help Center](/help): sign up for ORBIT tutoring sessions (the Zoom link shows only after you sign up) and ask for help. Use it for homework and schoolwork help.
- [Awards](/awards): your badges and points. [Claim a badge](/awards?claim=1) with proof (e.g. Licensed Driver, Lifeguard Certified, Comeback Kid).
- [CM2 Bucks](/bucks): your CM2 Bucks balance and community service hours. "Ways to earn" lists live tasks (like a scavenger hunt: a selfie with your guidance counselor, 2 weeks on time with no absences, visiting a college). Tap a task, add a photo if it asks for one, and send it. Staff review it and add the reward: CM2 Bucks, leaderboard points, or both (each task shows what it gives). Some tasks are one time only, some once a month, some every time. Staff record when you spend Bucks on prizes. [Log service hours](/bucks?log=1) for volunteering: pick the event (e.g. First Friday, STEMFest) or \"Other\", then date, hours and optional proof. Hours count once staff approve them. Staff also record hours for whole events, and set the hours goal shown on the page.
- [Leaderboard](/leaderboard): Scholar of the Month, top 5, hall of fame (first name + last initial; you can opt out on your profile).
- [Ideas](/voice): suggest ideas and upvote others ([share an idea](/voice?add=1)).
- [Forms](/forms): permission slips and surveys you sign on your phone.
- [Clock in / out](/clock): log time at the program site.${s.clock.enabled ? ` You must be within about ${s.clock.radiusM} m of ${s.clock.siteName}. Visits of ${s.clock.minMinutes}+ minutes earn ${p.clockVisit} points.` : ""}
- [Feed](/feed): post wins, shout-outs and photos.
- [Birthdays](/birthdays), [Notifications](/notifications), [Me](/me) (profile, avatar, counselor info at [Edit profile](/me/profile)).
- The yellow + button opens quick actions.

# Points
Monthly check-in approved ${p.monthlyCheckin} · all classes passing ${p.allPassing} · tutoring session ${p.tutoring} · idea shipped ${p.ideaShipped} · birthday ${p.birthday} · daily visit ${p.clockVisit}.

# Accounts
IGNITE staff create accounts by sending an invite. Forgot your password? Use "Forgot password" on the sign-in page, or ask an IGNITE admin to send a reset email.

# Staff (admin console, /admin)
- [Dashboard](/admin): eligibility counts, review queue, tutoring this week, recent activity.
- [CM2 Bucks](/admin/bucks): create tasks (CM2 Bucks, points, or both: set either to 0 for points-only or Bucks-only; proof required, one time / monthly / every time), switch a task between DRAFT and LIVE, "Give to students" to award a task to many students at once, see every student's balance and service hours, set the program-wide hours goal (or a custom goal on a student's profile), manage service events and record hours for everyone at an event, edit or delete any hours entry, record "Spend" when a student redeems Bucks, and add service hours directly.
- [Review queue](/admin/reviews): approve or send back monthly school check-ins, badge claims, CM2 Bucks task submissions and community service hours. Approving awards points and notifies the student.
- [Students & staff](/admin/users): invite one person or bulk-invite from CSV, search, profiles, roles, eligibility override, pause, password reset email, view as student.
- [Help Center](/admin/sessions): create sessions (can repeat weekly), mark attendance, resolve help requests.
- [Awards](/admin/awards), [Scholar of the Month](/admin/scholar), [Announcements](/admin/announcements), [Forms](/admin/forms) builder with CSV export, [Reminder emails](/admin/reminders), [Ideas](/admin/ideas), [Birthdays](/admin/birthdays), [Clock-ins](/admin/clock), [Settings](/admin/settings) (eligibility rules, points, clock site), [Audit log](/admin/audit).
- Tutors can use the Help Center pages only.`;
}
