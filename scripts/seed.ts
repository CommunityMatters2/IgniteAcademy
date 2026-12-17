/**
 * Creates the first admin account and starter data (badges, CM2 Bucks tasks, a grading period).
 *
 *   ADMIN_EMAIL=director@cm2.org ADMIN_NAME="Program Director" ADMIN_PASSWORD="…" npm run db:seed
 *
 * Safe to run more than once.
 */
import { config } from "dotenv";

config({ path: ".env.local" });
config();

const BADGES = [
  { slug: "failing-to-passing", emoji: "📈", name: "Comeback Kid", description: "Went from failing to passing a class.", color: "green", points: 50 },
  { slug: "honor-roll", emoji: "🎓", name: "Honor Roll", description: "Made the honor roll this grading period.", color: "gold", points: 50 },
  { slug: "perfect-attendance", emoji: "⏰", name: "Perfect Attendance", description: "A full month at school, on time, every day.", color: "blue", points: 40 },
  { slug: "drivers-license", emoji: "🚗", name: "Licensed Driver", description: "Passed your driver's test.", color: "purple", points: 40 },
  { slug: "lifeguard", emoji: "🛟", name: "Lifeguard Certified", description: "Earned your lifeguard certification.", color: "blue", points: 40 },
  { slug: "first-job", emoji: "💼", name: "First Job", description: "Landed your first job or internship.", color: "green", points: 40 },
  { slug: "tutoring-10", emoji: "📚", name: "Study Squad", description: "Attended 10 tutoring sessions.", color: "blue", points: 30 },
  { slug: "college-app", emoji: "📝", name: "Applied!", description: "Submitted a college, trade school or scholarship application.", color: "gold", points: 40 },
  { slug: "community-service", emoji: "🤝", name: "Community Builder", description: "Completed community service hours.", color: "green", points: 30 },
  { slug: "idea-shipped", emoji: "💡", name: "Big Idea", description: "Your idea became part of IGNITE.", color: "purple", points: 20, claimable: false },
];

/** Starter CM2 Bucks tasks. Added once (when there are no tasks yet) as drafts, so staff choose which go live. */
const BUCKS_TASKS: {
  emoji: string;
  title: string;
  description: string;
  bucks: number;
  points: number;
  proofRequired: boolean;
  repeat: "once" | "monthly" | "unlimited";
}[] = [
  { emoji: "📸", title: "Selfie with your guidance counselor", description: "Snap a photo with your school counselor and upload it.", bucks: 25, points: 10, proofRequired: true, repeat: "once" },
  { emoji: "⏰", title: "2 weeks on time, zero absences", description: "Two school weeks in a row, on time every day. Upload an Infinite Campus screenshot.", bucks: 50, points: 20, proofRequired: true, repeat: "unlimited" },
  { emoji: "📚", title: "Attend an ORBIT tutoring session", description: "Join a tutoring session and send a screenshot or photo from it.", bucks: 10, points: 5, proofRequired: false, repeat: "unlimited" },
  { emoji: "📝", title: "Monthly check-in on time", description: "Turn in your monthly school check-in by the deadline.", bucks: 15, points: 0, proofRequired: false, repeat: "monthly" },
  { emoji: "📈", title: "Raise a grade by a letter", description: "Went from a C to a B? Upload the old and new grade.", bucks: 40, points: 20, proofRequired: true, repeat: "unlimited" },
  { emoji: "🏆", title: "Make the honor roll", description: "Upload your honor roll certificate or report card.", bucks: 75, points: 30, proofRequired: true, repeat: "monthly" },
  { emoji: "✉️", title: "Thank-you note to a teacher", description: "Write a teacher a thank-you note. Upload a photo of it before you hand it in.", bucks: 15, points: 5, proofRequired: true, repeat: "monthly" },
  { emoji: "🎓", title: "Visit a college", description: "Go on a campus tour, in person or virtual. Upload a photo or screenshot.", bucks: 30, points: 10, proofRequired: true, repeat: "unlimited" },
  { emoji: "🤝", title: "Join a club or team", description: "Sign up for a school club, sport or activity. Upload a photo or flyer.", bucks: 30, points: 10, proofRequired: true, repeat: "once" },
  { emoji: "📖", title: "Get a library card", description: "Get your public library card and upload a photo of it.", bucks: 15, points: 5, proofRequired: true, repeat: "once" },
  { emoji: "🙋", title: "Bring a friend to IGNITE", description: "Bring a friend to an IGNITE session. Tell us their name.", bucks: 20, points: 10, proofRequired: false, repeat: "unlimited" },
  { emoji: "🌱", title: "Reach 10 community service hours", description: "Log 10 approved service hours, then send this task.", bucks: 40, points: 15, proofRequired: false, repeat: "once" },
  { emoji: "🎉", title: "Attend a CM2 community event", description: "Come to a Community Matters 2 event and snap a photo.", bucks: 25, points: 10, proofRequired: true, repeat: "unlimited" },
  { emoji: "💼", title: "Meet with a career or college counselor", description: "Talk about your future plans. Upload a selfie or a sign-in sheet.", bucks: 25, points: 10, proofRequired: true, repeat: "once" },
];

async function main() {
  if (process.env.VERCEL && !process.env.DATABASE_URL) {
    console.warn("⚠ DATABASE_URL not set on Vercel — skipping seed.");
    return;
  }
  const { db } = await import("../src/db");
  const { badge, bucksTask, term, user, profile } = await import("../src/db/schema");
  const { auth } = await import("../src/lib/auth");
  const { eq } = await import("drizzle-orm");

  for (const b of BADGES) {
    await db
      .insert(badge)
      .values({ claimable: true, ...b })
      .onConflictDoNothing({ target: badge.slug });
  }
  console.log(`✓ ${BADGES.length} starter badges`);

  const anyTask = await db.query.bucksTask.findFirst();
  if (!anyTask) {
    await db.insert(bucksTask).values(BUCKS_TASKS.map((t, i) => ({ ...t, active: false, sortOrder: (i + 1) * 10 })));
    console.log(`✓ ${BUCKS_TASKS.length} starter CM2 Bucks tasks (drafts)`);
  }

  const anyTerm = await db.query.term.findFirst();
  if (!anyTerm) {
    const y = new Date().getFullYear();
    await db.insert(term).values({ name: `Fall ${y} — Quarter 1`, startsOn: `${y}-09-01`, endsOn: `${y}-11-07`, isCurrent: true });
    console.log("✓ Starter grading period");
  }

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME ?? "IGNITE Admin";
  if (!email || !password) {
    console.log("ℹ Set ADMIN_EMAIL and ADMIN_PASSWORD to create the first admin.");
  } else if (password.length < 8) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters.");
  } else {
    const existing = await db.query.user.findFirst({ where: eq(user.email, email) });
    if (existing) {
      await db.update(user).set({ role: "admin" }).where(eq(user.id, existing.id));
      console.log(`✓ ${email} already exists — ensured admin role`);
    } else {
      const created = await auth.api.createUser({ body: { email, password, name } });
      await db.update(user).set({ role: "admin", emailVerified: true }).where(eq(user.id, created.user.id));
      await db.insert(profile).values({ userId: created.user.id, onboardedAt: new Date() }).onConflictDoNothing();
      console.log(`✓ Admin created: ${email}`);
    }
  }

  // Optional demo accounts + sample activity for testing (set SEED_DEMO_PASSWORD).
  // Never on the live site: the build runs this seed, so a stray env var would add fake students.
  if (process.env.SEED_DEMO_PASSWORD && process.env.VERCEL_ENV === "production") {
    console.warn("⚠ SEED_DEMO_PASSWORD is set in production — skipping demo accounts. Remove that variable.");
  } else if (process.env.SEED_DEMO_PASSWORD) {
    const { seedDemo } = await import("./demo-data");
    await seedDemo(process.env.SEED_DEMO_PASSWORD);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
