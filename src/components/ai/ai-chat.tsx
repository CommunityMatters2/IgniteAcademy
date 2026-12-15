"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { ArrowUp, RotateCcw, Sparkles, Square } from "lucide-react";
import { MAX_MESSAGE_CHARS } from "@/lib/ai/constants";
import { parseMarkdown, type Inline } from "@/lib/ai/markdown";
import { cn } from "@/lib/utils";

function textOf(message: UIMessage): string {
  return message.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
}

/** The route answers errors as JSON `{ error }`; show that sentence, or a friendly fallback. */
function friendlyError(error: Error | undefined): string | null {
  if (!error) return null;
  try {
    const parsed = JSON.parse(error.message) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    /* not JSON */
  }
  return "Sorry, I couldn't answer just now. Check your connection and try again.";
}

function Inlines({ items }: { items: Inline[] }) {
  return items.map((it, i) => {
    if (it.type === "bold") return <strong key={i} className="font-semibold">{it.text}</strong>;
    if (it.type === "link") {
      const cls = "font-semibold text-brand-strong underline underline-offset-2";
      return it.href.startsWith("/") ? (
        <Link key={i} href={it.href} className={cls}>
          {it.text}
        </Link>
      ) : (
        <a key={i} href={it.href} target="_blank" rel="noopener noreferrer" className={cls}>
          {it.text}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      );
    }
    return <Fragment key={i}>{it.text}</Fragment>;
  });
}

function Bubble({ role, text }: { role: "user" | "assistant"; text: string }) {
  if (role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-3xl rounded-br-lg bg-brand px-4 py-2.5 text-[15px] whitespace-pre-wrap text-brand-fg">
          <span className="sr-only">You said: </span>
          {text}
        </p>
      </div>
    );
  }
  return (
    <div className="max-w-[92%] space-y-2 rounded-3xl rounded-bl-lg border border-border bg-surface-2 px-4 py-3 text-[15px] leading-relaxed">
      <span className="sr-only">IGNITE AI said: </span>
      {parseMarkdown(text).map((b, i) =>
        b.type === "p" ? (
          <p key={i} className="whitespace-pre-wrap">
            <Inlines items={b.inlines} />
          </p>
        ) : (
          <Fragment key={i}>
            {(() => {
              const items = b.items.map((item, j) => (
                <li key={j}>
                  <Inlines items={item} />
                </li>
              ));
              return b.type === "ul" ? (
                <ul className="list-disc space-y-1 pl-5">{items}</ul>
              ) : (
                <ol className="list-decimal space-y-1 pl-5">{items}</ol>
              );
            })()}
          </Fragment>
        ),
      )}
    </div>
  );
}

/** IGNITE AI chat. Messages live in memory only; nothing is saved. */
export function AiChat({ greeting, suggestions }: { greeting: string; suggestions: string[] }) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState("");
  const transport = useMemo(() => new DefaultChatTransport({ api: "/api/ai" }), []);
  const { messages, sendMessage, status, stop, error, setMessages, clearError } = useChat({ transport });
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy || t.length > MAX_MESSAGE_CHARS) return;
    clearError();
    void sendMessage({ text: t });
    setInput("");
    inputRef.current?.focus();
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(input);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(input);
    }
  };

  const tooLong = input.length > MAX_MESSAGE_CHARS;
  const errorText = friendlyError(error);
  const last = messages.at(-1);
  const announce =
    status === "ready" && last?.role === "assistant" ? `IGNITE AI said: ${textOf(last)}` : status === "error" ? (errorText ?? "") : "";

  return (
    <div className="flex min-h-[calc(100dvh-16rem)] flex-col">
      <div className="flex-1 space-y-3 pb-4">
        {messages.length === 0 ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gold text-gold-fg">
                <Sparkles className="size-5" />
              </span>
              <p className="pt-2 text-[15px]">{greeting}</p>
            </div>
            <ul aria-label="Suggested questions" className="flex flex-col gap-2">
              {suggestions.map((q) => (
                <li key={q}>
                  <button
                    type="button"
                    onClick={() => send(q)}
                    className="min-h-11 w-full rounded-2xl border border-border bg-surface-2 px-4 py-2.5 text-left text-[15px] font-semibold transition-colors hover:border-brand"
                  >
                    {q}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          messages.map((m) => (m.role === "user" || m.role === "assistant" ? <Bubble key={m.id} role={m.role} text={textOf(m)} /> : null))
        )}
        {status === "submitted" && <p className="text-sm font-semibold text-muted">IGNITE AI is thinking…</p>}
        {errorText && (
          <p role="alert" className="rounded-2xl border border-border bg-surface-3 px-4 py-3 text-[15px]">
            {errorText}
          </p>
        )}
        <div ref={endRef} />
      </div>

      <p aria-live="polite" className="sr-only">
        {announce}
      </p>

      <form onSubmit={onSubmit} className="sticky bottom-[calc(env(safe-area-inset-bottom)+5rem)] mr-16 rounded-3xl md:mr-0 border border-border bg-surface p-2 shadow-card md:bottom-4">
        <div className="flex items-end gap-2">
          <label htmlFor="ai-input" className="sr-only">
            Ask IGNITE AI
          </label>
          <textarea
            id="ai-input"
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Ask about IGNITE…"
            aria-describedby="ai-note"
            aria-invalid={tooLong || undefined}
            className="max-h-40 min-h-11 flex-1 resize-none rounded-2xl bg-transparent px-3 py-2.5 text-base outline-none placeholder:text-muted"
          />
          {messages.length > 0 && !busy && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                clearError();
                inputRef.current?.focus();
              }}
              aria-label="New chat"
              className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-2"
            >
              <RotateCcw className="size-5" />
            </button>
          )}
          {busy ? (
            <button
              type="button"
              onClick={() => stop()}
              aria-label="Stop answering"
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-3"
            >
              <Square className="size-4" />
            </button>
          ) : (
            <button
              type="submit"
              aria-label="Send"
              disabled={!input.trim() || tooLong}
              className={cn("flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-brand-fg", "disabled:opacity-40")}
            >
              <ArrowUp className="size-5" strokeWidth={2.6} />
            </button>
          )}
        </div>
        <p id="ai-note" className="px-3 pt-1 pb-1 text-xs text-muted">
          {tooLong
            ? `Please keep it under ${MAX_MESSAGE_CHARS.toLocaleString()} characters (${input.length.toLocaleString()} now).`
            : "IGNITE AI can make mistakes. Never share passwords. Chats aren't saved."}
        </p>
      </form>
    </div>
  );
}
