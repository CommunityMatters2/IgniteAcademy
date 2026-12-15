import { z } from "zod";

import { MAX_HISTORY, MAX_MESSAGE_CHARS } from "./constants";

export { MAX_HISTORY, MAX_MESSAGE_CHARS };

const textPart = z.object({ type: z.literal("text"), text: z.string() });

const incomingMessage = z.object({
  id: z.string().max(100),
  role: z.enum(["user", "assistant"]),
  parts: z.array(z.unknown()).max(50),
});

export const chatRequestSchema = z.object({
  messages: z.array(incomingMessage).min(1).max(200),
});

export interface CleanMessage {
  id: string;
  role: "user" | "assistant";
  parts: { type: "text"; text: string }[];
}

/**
 * Keep only text parts and the last MAX_HISTORY messages; the conversation must end with
 * a user message of at most MAX_MESSAGE_CHARS. Returns null when the request isn't usable.
 */
export function cleanMessages(messages: z.infer<typeof chatRequestSchema>["messages"]): CleanMessage[] | null {
  const cleaned: CleanMessage[] = messages
    .map((m) => ({
      id: m.id,
      role: m.role,
      parts: m.parts
        .map((p) => textPart.safeParse(p))
        .filter((r) => r.success)
        .map((r) => ({ type: "text" as const, text: r.data.text.slice(0, MAX_MESSAGE_CHARS * 4) })),
    }))
    .filter((m) => m.parts.some((p) => p.text.trim()));

  const last = cleaned.at(-1);
  if (!last || last.role !== "user") return null;
  const lastText = last.parts.map((p) => p.text).join("");
  if (lastText.length > MAX_MESSAGE_CHARS) return null;

  const recent = cleaned.slice(-MAX_HISTORY);
  // Start the window on a user turn so the model never sees a dangling assistant reply first.
  const firstUser = recent.findIndex((m) => m.role === "user");
  return recent.slice(firstUser);
}
