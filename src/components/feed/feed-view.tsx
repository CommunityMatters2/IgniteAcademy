import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/primitives";
import { Composer } from "@/components/feed/composer";
import { PostCard } from "@/components/feed/post-card";
import { getFeed } from "@/lib/feed";

export async function FeedView({
  viewer,
  before,
  basePath,
}: {
  viewer: { id: string; name: string; avatarKey: string | null; role: string };
  before?: string | null;
  basePath: "/feed" | "/admin/feed";
}) {
  const staff = viewer.role === "admin" || viewer.role === "tutor";
  const admin = viewer.role === "admin";
  const { posts, nextCursor } = await getFeed({ viewerId: viewer.id, staff, before });
  return (
    <>
      {!before && <Composer name={viewer.name} avatarKey={viewer.avatarKey} canPin={admin} />}
      {before && (
        <Link href={basePath} className="mb-4 inline-block text-sm font-semibold text-brand">
          ← Back to newest
        </Link>
      )}
      {posts.length ? (
        <div className="space-y-4">
          {posts.map((p) => (
            <PostCard key={p.id} post={p} admin={admin} />
          ))}
          {nextCursor && (
            <Link href={`${basePath}?before=${encodeURIComponent(nextCursor)}`} className={buttonVariants({ variant: "secondary", block: true })}>
              Load older posts
            </Link>
          )}
        </div>
      ) : (
        <EmptyState icon="🔥" title={before ? "No older posts" : "The wall is empty"} body={before ? undefined : "Be the first to post something!"} />
      )}
    </>
  );
}

export function Guidelines() {
  return (
    <details className="mb-5 rounded-2xl bg-surface-2 px-4 py-3 text-sm">
      <summary className="cursor-pointer font-semibold">Community guidelines 💙</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
        <li>Lift each other up: celebrate wins, give shout-outs, share what you&apos;re proud of.</li>
        <li>No bullying, put-downs, strong language or inappropriate photos.</li>
        <li>Keep private info private: no phone numbers, addresses or other people&apos;s photos without asking.</li>
        <li>See something wrong? Tap ⋯ and Report. Staff review every report, and posts with several reports are hidden.</li>
        <li>Everything here is visible to IGNITE students and staff.</li>
      </ul>
    </details>
  );
}
