import type { Metadata } from "next";
import { FeedView, Guidelines } from "@/components/feed/feed-view";
import { PageHeader } from "@/components/ui/primitives";
import { requireStudent } from "@/lib/session";

export const metadata: Metadata = { title: "Feed" };

export default async function FeedPage({ searchParams }: PageProps<"/feed">) {
  const { user, profile } = await requireStudent();
  const sp = await searchParams;
  const before = typeof sp.before === "string" ? sp.before : null;
  return (
    <div className="animate-rise">
      <PageHeader eyebrow="Community" title="The IGNITE wall" subtitle="Wins, shout-outs and moments from the IGNITE family." />
      <Guidelines />
      <FeedView viewer={{ id: user.id, name: user.name, avatarKey: profile.avatarKey, role: user.role }} before={before} basePath="/feed" />
    </div>
  );
}
