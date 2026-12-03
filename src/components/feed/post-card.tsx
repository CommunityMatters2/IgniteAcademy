"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { formatDistanceToNowStrict } from "date-fns";
import { toast } from "sonner";
import { EyeOff, Flag, MessageCircle, MoreHorizontal, Pin, PinOff, RotateCcw, SendHorizontal, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { FormShell, SubmitButton, Textarea, useFormAction } from "@/components/ui/form";
import { Sheet, useSheet } from "@/components/ui/sheet";
import {
  commentAction,
  deleteCommentAction,
  deletePostAction,
  moderateCommentAction,
  moderatePostAction,
  reactAction,
  reportAction,
} from "@/actions/feed";
import type { Reaction } from "@/db/schema";
import type { FeedComment, FeedPost } from "@/lib/feed";
import { cn } from "@/lib/utils";

export const REACTION_EMOJI: Record<Reaction, { emoji: string; label: string }> = {
  fire: { emoji: "🔥", label: "Fire" },
  heart: { emoji: "❤️", label: "Love" },
  clap: { emoji: "👏", label: "Proud" },
  laugh: { emoji: "😂", label: "Funny" },
  hundred: { emoji: "💯", label: "100" },
};
const ORDER = Object.keys(REACTION_EMOJI) as Reaction[];

function ago(d: Date) {
  return formatDistanceToNowStrict(new Date(d), { addSuffix: false })
    .replace(/ seconds?/, "s")
    .replace(/ minutes?/, "m")
    .replace(/ hours?/, "h")
    .replace(/ days?/, "d")
    .replace(/ weeks?/, "w")
    .replace(/ months?/, "mo")
    .replace(/ years?/, "y");
}

function TimeAgo({ date }: { date: Date }) {
  return (
    <time dateTime={new Date(date).toISOString()} title={new Date(date).toLocaleString()} suppressHydrationWarning>
      {ago(date)}
    </time>
  );
}

function StaffPill() {
  return <span className="rounded-full bg-info-soft px-2 py-0.5 text-[10px] font-bold tracking-wide text-info uppercase">Staff</span>;
}

/** Small "⋯" menu built on <details> so it works without extra libraries. */
function Menu({ children, label }: { children: React.ReactNode; label: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <details ref={ref} className="relative">
      <summary
        aria-label={label}
        className="flex size-9 cursor-pointer list-none items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-fg [&::-webkit-details-marker]:hidden"
      >
        <MoreHorizontal className="size-5" />
      </summary>
      <div className="absolute right-0 z-20 mt-1 w-52 overflow-hidden rounded-2xl border border-border bg-surface py-1 shadow-card">{children}</div>
    </details>
  );
}

function MenuForm({ action, fields, icon, label, danger }: {
  action: (fd: FormData) => Promise<void>;
  fields: Record<string, string>;
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
}) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        const fd = new FormData();
        for (const [k, v] of Object.entries(fields)) fd.set(k, v);
        start(async () => {
          await action(fd);
        });
      }}
      className={cn(
        "flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-medium hover:bg-surface-2 disabled:opacity-50 [&_svg]:size-4",
        danger && "text-danger",
      )}
    >
      {icon}
      {pending ? "Working…" : label}
    </button>
  );
}

const REPORT_REASONS = ["Mean or bullying", "Inappropriate content", "Not safe / someone could get hurt", "Spam", "Something else"];

function ReportForm({ postId, commentId }: { postId: string; commentId?: string }) {
  const sheet = useSheet();
  const [state, onSubmit, pending] = useFormAction(reportAction, undefined);
  useEffect(() => {
    if (state?.ok) {
      toast.success(state.message ?? "Reported.");
      sheet?.close();
    } else if (state?.error) toast.error(state.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  return (
    <FormShell onSubmit={onSubmit} pending={pending} className="space-y-2">
      <input type="hidden" name="postId" value={postId} />
      {commentId && <input type="hidden" name="commentId" value={commentId} />}
      {REPORT_REASONS.map((r, i) => (
        <label key={r} className="flex cursor-pointer items-center gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3 text-sm has-[:checked]:border-brand">
          <input type="radio" name="reason" value={r} required defaultChecked={i === 0} className="accent-[var(--brand)]" />
          {r}
        </label>
      ))}
      <p className="pt-1 text-xs text-muted">Reports are private. If someone is in danger, tell a staff member right away.</p>
      <SubmitButton block variant="danger" pendingText="Sending…">
        Report
      </SubmitButton>
    </FormShell>
  );
}

function ReportItem({ postId, commentId }: { postId: string; commentId?: string }) {
  return (
    <Sheet
      title={commentId ? "Report this comment" : "Report this post"}
      description="What's wrong? Staff will review it."
      trigger={
        <button type="button" className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-medium hover:bg-surface-2 [&_svg]:size-4">
          <Flag /> Report
        </button>
      }
    >
      <ReportForm postId={postId} commentId={commentId} />
    </Sheet>
  );
}

function Body({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  const long = text.length > 320;
  return (
    <p className="px-4 pt-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap">
      {long && !open ? `${text.slice(0, 300).trimEnd()}… ` : text}
      {long && !open && (
        <button type="button" onClick={() => setOpen(true)} className="font-semibold text-muted hover:text-fg">
          see more
        </button>
      )}
    </p>
  );
}

function CommentRow({ c, postId, admin }: { c: FeedComment; postId: string; admin: boolean }) {
  return (
    <li className={cn("flex gap-2.5", c.hidden && "opacity-60")}>
      <Avatar name={c.author.name} avatarKey={c.author.avatarKey} size={30} />
      <div className="min-w-0 flex-1">
        <div className="rounded-2xl bg-surface-2 px-3 py-2">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold">
            {c.author.name} {c.author.isStaff && <StaffPill />}
          </p>
          <p className="text-sm break-words whitespace-pre-wrap">{c.body}</p>
        </div>
        <p className="mt-0.5 px-3 text-[11px] text-muted">
          <TimeAgo date={c.createdAt} />
          {c.hidden && " · hidden"}
        </p>
      </div>
      <Menu label="Comment options">
          {(c.mine || admin) && <MenuForm action={deleteCommentAction} fields={{ id: c.id }} icon={<Trash2 />} label="Delete" danger />}
          {admin && !c.mine && (
            <MenuForm
              action={moderateCommentAction}
              fields={{ id: c.id, op: c.hidden ? "restore" : "hide" }}
              icon={c.hidden ? <RotateCcw /> : <EyeOff />}
              label={c.hidden ? "Restore" : "Hide"}
            />
          )}
          {!c.mine && <ReportItem postId={postId} commentId={c.id} />}
      </Menu>
    </li>
  );
}

function CommentBox({ postId, inputRef }: { postId: string; inputRef: React.RefObject<HTMLTextAreaElement | null> }) {
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      const res = await commentAction(undefined, fd);
      if (res?.ok) setText("");
      else if (res?.error) toast.error(res.error);
    });
  };
  return (
    <FormShell onSubmit={onSubmit} pending={pending} className="flex items-end gap-2">
      <input type="hidden" name="postId" value={postId} />
      <Textarea
        ref={inputRef}
        name="body"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && text.trim()) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        rows={1}
        maxLength={500}
        placeholder="Write a comment…"
        className="min-h-0 flex-1 resize-none rounded-full py-2.5 text-sm"
      />
      <SubmitButton size="icon-sm" disabled={!text.trim()} pendingText="" aria-label="Send comment">
        <SendHorizontal />
      </SubmitButton>
    </FormShell>
  );
}

export function PostCard({ post, admin }: { post: FeedPost; admin: boolean }) {
  const [opt, setOpt] = useOptimistic(
    { reactions: post.reactions, mine: post.myReaction },
    (cur, next: Reaction | null) => {
      const reactions = { ...cur.reactions };
      if (cur.mine) reactions[cur.mine] = Math.max(0, (reactions[cur.mine] ?? 1) - 1);
      if (next) reactions[next] = (reactions[next] ?? 0) + 1;
      return { reactions, mine: next };
    },
  );
  const [, start] = useTransition();
  const [picker, setPicker] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [burst, setBurst] = useState(0);
  const commentRef = useRef<HTMLTextAreaElement>(null);

  const react = (r: Reaction | null) => {
    setPicker(false);
    start(async () => {
      setOpt(r);
      await reactAction(post.id, r);
    });
  };

  const total = ORDER.reduce((n, r) => n + (opt.reactions[r] ?? 0), 0);
  const top = ORDER.filter((r) => (opt.reactions[r] ?? 0) > 0).sort((a, b) => (opt.reactions[b] ?? 0) - (opt.reactions[a] ?? 0)).slice(0, 3);
  const comments = showAll ? post.comments : post.comments.slice(-2);

  return (
    <article
      className={cn(
        "overflow-hidden rounded-3xl border bg-surface shadow-card",
        post.pinned ? "border-gold/50" : "border-border",
        post.hidden && "border-dashed border-danger/60",
      )}
    >
      {(post.pinned || post.hidden) && (
        <div className={cn("flex items-center gap-1.5 px-4 pt-3 text-xs font-semibold", post.hidden ? "text-danger" : "text-gold")}>
          {post.hidden ? (
            <>
              <EyeOff className="size-3.5" /> Hidden{post.hiddenReason ? `: ${post.hiddenReason}` : ""}
              {admin && post.openReports > 0 && ` · ${post.openReports} open report${post.openReports === 1 ? "" : "s"}`}
            </>
          ) : (
            <>
              <Pin className="size-3.5" /> Pinned
            </>
          )}
        </div>
      )}
      <header className="flex items-center gap-3 px-4 pt-3">
        <Avatar name={post.author.name} avatarKey={post.author.avatarKey} size={42} ring={post.author.isStaff ? "brand" : undefined} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 truncate font-semibold">
            {post.author.name} {post.author.isStaff && <StaffPill />}
          </p>
          <p className="text-xs text-muted">
            <TimeAgo date={post.createdAt} />
            {admin && !post.hidden && post.openReports > 0 && (
              <span className="font-semibold text-danger"> · {post.openReports} report{post.openReports === 1 ? "" : "s"}</span>
            )}
          </p>
        </div>
        <Menu label="Post options">
          {admin && (
            <MenuForm
              action={moderatePostAction}
              fields={{ id: post.id, op: post.pinned ? "unpin" : "pin" }}
              icon={post.pinned ? <PinOff /> : <Pin />}
              label={post.pinned ? "Unpin" : "Pin to top"}
            />
          )}
          {admin && !post.mine && (
            <MenuForm
              action={moderatePostAction}
              fields={{ id: post.id, op: post.hidden ? "restore" : "hide" }}
              icon={post.hidden ? <RotateCcw /> : <EyeOff />}
              label={post.hidden ? "Restore post" : "Hide post"}
            />
          )}
          {(post.mine || admin) && <MenuForm action={deletePostAction} fields={{ id: post.id }} icon={<Trash2 />} label="Delete post" danger />}
          {!post.mine && <ReportItem postId={post.id} />}
        </Menu>
      </header>

      <Body text={post.body} />

      {post.imageUrl && (
        <div
          className="relative mt-3 bg-surface-2 select-none"
          onDoubleClick={() => {
            setBurst((b) => b + 1);
            if (opt.mine !== "fire") react("fire");
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={post.imageUrl} alt={post.body ? post.body.slice(0, 120) : `Photo from ${post.author.name}`} loading="lazy" className="max-h-[560px] w-full object-cover" />
          {burst > 0 && (
            <span key={burst} className="pointer-events-none absolute inset-0 flex items-center justify-center text-7xl animate-[feed-burst_0.8s_ease-out_forwards]">
              🔥
            </span>
          )}
        </div>
      )}

      {(total > 0 || post.comments.length > 0) && (
        <div className="flex items-center justify-between px-4 pt-3 text-xs text-muted">
          <span className="flex items-center gap-1">
            {top.length > 0 && <span className="text-sm">{top.map((r) => REACTION_EMOJI[r].emoji).join("")}</span>}
            {total > 0 && <span>{total}</span>}
          </span>
          {post.comments.length > 0 && (
            <button type="button" onClick={() => setShowAll((s) => !s)} className="hover:underline">
              {post.comments.length} comment{post.comments.length === 1 ? "" : "s"}
            </button>
          )}
        </div>
      )}

      <div className="relative mx-4 mt-2 flex border-t border-border pt-1">
        {picker && (
          <div className="absolute bottom-full left-0 z-10 mb-2 flex gap-1 rounded-full border border-border bg-surface px-2 py-1.5 shadow-card">
            {ORDER.map((r) => (
              <button
                key={r}
                type="button"
                aria-label={REACTION_EMOJI[r].label}
                title={REACTION_EMOJI[r].label}
                onClick={() => react(opt.mine === r ? null : r)}
                className={cn("flex size-10 items-center justify-center rounded-full text-2xl transition-transform hover:scale-125", opt.mine === r && "bg-brand-soft")}
              >
                {REACTION_EMOJI[r].emoji}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => (opt.mine ? react(null) : react("fire"))}
          onContextMenu={(e) => {
            e.preventDefault();
            setPicker((p) => !p);
          }}
          className={cn(
            "flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors hover:bg-surface-2",
            opt.mine ? "text-brand" : "text-muted",
          )}
        >
          <span className="text-lg">{opt.mine ? REACTION_EMOJI[opt.mine].emoji : "🔥"}</span>
          {opt.mine ? REACTION_EMOJI[opt.mine].label : "React"}
        </button>
        <button
          type="button"
          aria-label="More reactions"
          aria-expanded={picker}
          onClick={() => setPicker((p) => !p)}
          className="flex h-10 items-center justify-center rounded-xl px-3 text-lg hover:bg-surface-2"
        >
          😊
        </button>
        <button
          type="button"
          onClick={() => {
            setShowAll(true);
            setTimeout(() => commentRef.current?.focus(), 0);
          }}
          className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-muted transition-colors hover:bg-surface-2"
        >
          <MessageCircle className="size-[18px]" /> Comment
        </button>
      </div>

      <div className="space-y-3 px-4 pt-2 pb-4">
        {post.comments.length > 2 && !showAll && (
          <button type="button" onClick={() => setShowAll(true)} className="text-sm font-semibold text-muted hover:text-fg">
            View all {post.comments.length} comments
          </button>
        )}
        {comments.length > 0 && (
          <ul className="space-y-2.5">
            {comments.map((c) => (
              <CommentRow key={c.id} c={c} postId={post.id} admin={admin} />
            ))}
          </ul>
        )}
        {!post.hidden || admin ? <CommentBox postId={post.id} inputRef={commentRef} /> : null}
      </div>
    </article>
  );
}
