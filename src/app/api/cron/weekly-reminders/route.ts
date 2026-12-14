import { audit } from "@/lib/activity";
import { isAuthorizedCron } from "@/lib/cron";
import { sendReminders } from "@/lib/reminders";

/** Weekly: friendly to-do emails for students and a review digest for admins. */
export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) return new Response("Unauthorized", { status: 401 });
  const res = await sendReminders();
  await audit(null, "reminders.weekly", undefined, res);
  // A non-2xx status makes failed sends visible in Vercel's cron logs.
  return Response.json({ ok: res.failed === 0, ...res }, { status: res.failed ? 502 : 200 });
}
