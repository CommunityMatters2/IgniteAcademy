# IGNITE Academy

Youth + admin platform for **IGNITE Academy**, a Community Matters 2 program. It's mobile-first and installable as an app on a phone's home screen.

This session focuses on **grades and school attendance**: IGNITE is a privilege, so students stay eligible by being enrolled, on time and passing.

## What's inside

### Students (mobile app)
| | |
|---|---|
| **Home** | Eligibility ring (Eligible / Needs action / On hold) with a checklist, this month's rank and points, monthly check-in streak, badges, next tutoring session, birthdays and announcements |
| **School** | One **monthly school check-in**, due the first Monday of each month: Infinite Campus attendance & tardies (up to 3 screenshots), grades / report card (up to 6), and GPA (up to 2), labeled by month. Photos are shrunk in the browser and uploaded one at a time. Guidance counselor status. Students that staff mark **GED program** or **Out of school** skip all school requirements |
| **Help Center** | ORBIT tutoring sessions with sign-up, Zoom links shown only to signed-up students, and help requests |
| **Awards** | Badge cabinet (Comeback Kid, Licensed Driver, Lifeguard Certified…). Students claim milestones with proof |
| **Leaderboard** | Scholar of the Month podium, top 5, hall of fame. Shows first name + last initial, with an opt-out |
| **Ideas** | Suggest ideas and upvote them; status updates come from staff |
| **Forms** | Paperless permission slips and surveys with finger-drawn e-signatures |
| **Birthdays** | Confetti on your day, peer birthday wishes, upcoming birthdays |
| **Ask IGNITE AI** | A chat helper (`/ask`) that knows the student's own checklist, check-in due dates, points, next tutoring session and forms, and explains how every page works. Sends homework to the Help Center |

### Admin console
- **Ask IGNITE AI** (`/admin/ask`): program counts (eligibility, review queue, help requests, sessions) and how-to help for the console. Tutors get Help Center counts only
- **Dashboard**: eligibility counts, review queue, tutoring this week, top 5, upcoming birthdays, recent activity
- **Students & staff**:
  - Invite one person or bulk-invite from CSV
  - Search and filter
  - Per-student profile with eligibility, uploads and points
  - Roles (student / tutor / admin) and eligibility override
  - Pause or re-activate, password reset email, **view as student** (impersonation), delete
- **Review queue**: approve or send back monthly school check-ins (with a full-screen photo viewer, and fields to correct passing / absences / tardies / GPA) and badge claims. Tabs for older report cards and weekly check-ins appear only while one is still waiting. Approving awards points and notifies the student in the app and by email
- **Counselor verification**: emails the counselor a secure link to a 3-question form (no login)
- **Help Center**: create sessions (repeating weekly), mark attendance, resolve help requests
- **Awards**: manage the badge catalog and award badges by hand
- **Scholar of the Month**: ranking per month, crown the winner (email + pinned announcement)
- **Ideas**, **Forms builder** (templates, responses, CSV export), **Announcements** (optionally emailed), **Birthdays** (wish moderation)
- **Settings**: eligibility rules, point values, grading periods, groups
- **Audit log** of every admin action

### Automations (Vercel Cron)
- `/api/cron/birthdays`: daily birthday email, bonus points and in-app notification
- `/api/cron/reminders`: daily reminder email for tutoring sessions in the next 24 hours
- `/api/cron/weekly-reminders`: Monday-morning reminder emails. Students get a short to-do list (account setup, monthly school check-in, counselor, profile) plus clock reminders (forgotten clock-outs, no visit in 7+ days). Admins get a digest of everything waiting for review. Preview, test or send them any time from **Admin → Reminder emails**. Nobody gets the same email twice within 3 days. The animated banners in `public/email/` are made by `npx tsx scripts/make-email-art.ts`.

## Tech
Next.js 16 (App Router, Cache Components, Server Actions) · React 19 · Tailwind CSS v4 · Better Auth (email + password, admin plugin) · Drizzle ORM · Neon Postgres · Vercel Blob (private) · Resend + React Email · Motion · Vaul.

## Deploy to Vercel
1. **Import** this GitHub repo in Vercel.
2. **Database**: Storage → Marketplace → **Neon** → connect to the project. This adds `DATABASE_URL`.
3. **Files**: Storage → **Blob** → create a **private** store and connect it. This adds `BLOB_READ_WRITE_TOKEN`.
4. **Environment variables**: add `BETTER_AUTH_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `CRON_SECRET` and `APP_URL` (see `.env.example`).
5. **Deploy**. Database migrations run automatically during `npm run build`.
6. **Create the first admin** from your computer:
   ```bash
   vercel env pull .env.local
   ADMIN_EMAIL=you@cm2.org ADMIN_NAME="Your Name" ADMIN_PASSWORD="a-strong-password" npm run db:seed
   ```
   The seed also adds 10 starter badges and a grading period.
7. **Turn on clock-in**: clock-in stays off until the program location is set. Sign in as the admin on a phone **at the program site**, go to **Admin → Settings → Clock in / out**, tap **Use my current location**, then **Save**. Students must be within the radius (150 m by default) to clock in or out.
8. **Never set `SEED_DEMO_PASSWORD` in production.** It adds demo students, and the seed now refuses to create them in production.
9. **Email**: in Resend, verify CM2's domain and set `EMAIL_FROM` to an address on it. Until then emails only reach the Resend account owner. Invites and verification requests still show a copyable link, so staff can text it.

## Local development
```bash
npm install
npm run db:migrate      # uses an embedded Postgres in ./.pglite when DATABASE_URL is unset
ADMIN_EMAIL=admin@ignite.test ADMIN_PASSWORD=ignite-test-123 npm run db:seed
npm run dev
```
Without `BLOB_READ_WRITE_TOKEN`, uploads are saved to `./.uploads`. Without `RESEND_API_KEY`, emails are printed to the console.

| Script | |
|---|---|
| `npm run db:generate` | Create a migration after editing `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | Starter data + first admin |
| `npm run typecheck` / `npm run lint` | Checks |

## Privacy and security notes
- **Invite-only.** Public sign-up is disabled.
- **Uploads are private.** Monthly check-in photos, older report cards and attendance proof, and claims sit in a private Blob store. They're served through `/api/files`, which allows only the owner and admins.
- **Every page and server action re-checks the session and role** on the server; the proxy is only a fast redirect.
- **Pausing an account** signs the student out everywhere. **Deleting an account** also deletes their uploaded files.
- **Leaderboards show first name + last initial only**, and students can opt out completely.
- **IGNITE AI** (`src/app/api/ai/route.ts`, `src/lib/ai/`):
  - Signed-in users only, same-origin requests only, rate-limited per account (10 a minute, 80 a day, in memory per server instance).
  - A student's AI sees only that student's own status (eligibility checklist, check-in dates, points, rank, badges, next session, open forms). It never sees grade or attendance photos or other students.
  - Staff get program-wide counts only.
  - Chats are not stored or logged.
  - Replies render through a tiny safe markdown subset; links can only be https URLs or in-app paths.
  - Runs on NVIDIA's API (Nemotron 3.5 Lightning) with `NVIDIA_API_KEY`. `IGNITE_AI_ENABLED=false` turns it off.
  - To teach it about a new page, edit `src/lib/ai/knowledge.ts`.
