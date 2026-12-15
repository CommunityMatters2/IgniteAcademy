import type { Metadata } from "next";
import { AiChat } from "@/components/ai/ai-chat";
import { PageHeader } from "@/components/ui/primitives";
import { requireStudent } from "@/lib/session";
import { firstName } from "@/lib/utils";

export const metadata: Metadata = { title: "Ask IGNITE AI" };

export default async function AskPage() {
  const { user, profile } = await requireStudent();
  return (
    <div className="animate-rise">
      <PageHeader eyebrow="Your IGNITE helper" title="Ask IGNITE AI" subtitle="Questions about your to-dos, points, check-ins or how the app works." />
      <AiChat
        greeting={`Hey ${firstName(user.name, profile.preferredName)}! I can tell you what's left on your checklist, when your next check-in is due, or how anything in IGNITE works.`}
        suggestions={["What do I still need to do?", "When is my next school check-in due?", "How do I earn more points?", "How do I claim a badge?"]}
      />
    </div>
  );
}
