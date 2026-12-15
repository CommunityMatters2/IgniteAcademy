import type { Metadata } from "next";
import { AiChat } from "@/components/ai/ai-chat";
import { PageHeader } from "@/components/ui/primitives";
import { requireStaff } from "@/lib/session";
import { firstName } from "@/lib/utils";

export const metadata: Metadata = { title: "Ask IGNITE AI" };

export default async function AdminAskPage() {
  const { user } = await requireStaff();
  const tutor = user.role === "tutor";
  return (
    <div className="animate-rise">
      <PageHeader eyebrow="Staff helper" title="Ask IGNITE AI" subtitle="Program counts, what's waiting, and how to do things in the console." />
      <AiChat
        greeting={`Hi ${firstName(user.name)}! Ask me what's waiting for you or how to do something in the admin console.`}
        suggestions={
          tutor
            ? ["How many help requests are open?", "How do I mark attendance for a session?", "How do I create a repeating session?"]
            : ["What's waiting in the review queue?", "How many students need action?", "How do I invite students from a CSV?", "How do I change point values?"]
        }
      />
    </div>
  );
}
