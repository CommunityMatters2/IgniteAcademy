import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { Check } from "lucide-react";
import { FeedView } from "@/components/feed/feed-view";
import { Button } from "@/components/ui/button";
import { Card, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { db } from "@/db";
import { profile } from "@/db/schema";
import { dismissReportAction, moderateCommentAction, moderatePostAction } from "@/actions/feed";
import { prettyDate } from "@/lib/dates";
import { getOpenReports } from "@/lib/feed";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Feed" };

export default async function AdminFeedPage({ searchParams }: PageProps<"/admin/feed">) {
  const { user } = await requireStaff();
  const sp = await searchParams;
  const before = typeof sp.before === "string" ? sp.before : null;
  const isAdmin = user.role === "admin";
  const [p, reports] = await Promise.all([
    db.query.profile.findFirst({ where: eq(profile.userId, user.id) }),
    isAdmin ? getOpenReports() : Promise.resolve([]),
  ]);

  return (
    <div className="animate-rise">
      <PageHeader
        title="Feed"
        subtitle="The IGNITE wall. Post as staff, pin important posts, and keep it safe: hide or delete anything that breaks the guidelines."
      />
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <FeedView viewer={{ id: user.id, name: user.name, avatarKey: p?.avatarKey ?? null, role: user.role }} before={before} basePath="/admin/feed" />
        </div>
        {isAdmin && (
          <aside className="space-y-4 lg:col-span-2">
            <SectionTitle className="mt-0">Reports · {reports.length}</SectionTitle>
            {reports.length ? (
              reports.map(({ r, reporter, postBody, postHidden, commentBody }) => (
                <Card key={r.id} className="space-y-3 p-4 text-sm">
                  <p className="text-xs text-muted">
                    <b className="text-fg">{reporter}</b> reported a {r.commentId ? "comment" : "post"} · {prettyDate(r.createdAt, "MMM d, h:mm a")}
                  </p>
                  <p className="font-semibold text-danger">{r.reason}</p>
                  <p className="line-clamp-4 rounded-2xl bg-surface-2 px-3 py-2 whitespace-pre-wrap">
                    {(r.commentId ? commentBody : postBody) || "📷 Photo post"}
                  </p>
                  {!r.commentId && postHidden && <p className="text-xs text-muted">This post is currently hidden.</p>}
                  <div className="flex flex-wrap gap-2">
                    <form action={r.commentId ? moderateCommentAction : moderatePostAction}>
                      <input type="hidden" name="id" value={r.commentId ?? r.postId} />
                      <input type="hidden" name="op" value="hide" />
                      <Button size="sm" variant="danger">
                        Hide it
                      </Button>
                    </form>
                    <form action={dismissReportAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <Button size="sm" variant="secondary">
                        <Check /> It&apos;s fine
                      </Button>
                    </form>
                  </div>
                </Card>
              ))
            ) : (
              <p className="text-sm text-muted">No open reports. ✨</p>
            )}
            <p className="text-xs text-muted">
              Posts or comments reported by 3 different people are hidden automatically until you review them. “It&apos;s fine”
              brings them back.
            </p>
          </aside>
        )}
      </div>
    </div>
  );
}
