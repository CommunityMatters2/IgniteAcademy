"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, gte, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { post, postComment, postReaction, postReport, profile, REACTIONS, type Reaction } from "@/db/schema";
import { audit, notify } from "@/lib/activity";
import { AUTO_HIDDEN_REASON, AUTO_HIDE_REPORTS, COMMENT_MAX, hasBlockedLanguage, POST_MAX } from "@/lib/feed";
import { requireUser } from "@/lib/session";
import { deleteStoredFile, saveFile, UploadError, validateUpload } from "@/lib/storage";
import { shortName, type ActionState } from "@/lib/utils";

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");
const POSTS_PER_DAY = 10;
const COMMENTS_PER_DAY = 80;
const LANGUAGE_ERROR = "Let's keep the feed positive — please remove the strong language and try again.";

/** Signed-in, activated students and all staff can use the feed. */
async function feedUser() {
  const { user } = await requireUser();
  const staff = user.role === "admin" || user.role === "tutor";
  if (!staff) {
    const p = await db.query.profile.findFirst({ where: eq(profile.userId, user.id) });
    if (!p?.onboardedAt) throw new Error("Finish setting up your profile first.");
  }
  return { user, staff, admin: user.role === "admin" };
}

function refresh() {
  revalidatePath("/feed");
  revalidatePath("/admin/feed");
}

const dayAgo = () => new Date(Date.now() - 86_400_000);

export async function createPostAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const { user, staff } = await feedUser();
    const body = str(fd.get("body")).slice(0, POST_MAX + 1);
    if (body.length > POST_MAX) return { error: `Keep it under ${POST_MAX} characters.` };
    const file = validateUpload(fd.get("image") as File | null, { required: false });
    if (file && !file.type.startsWith("image/")) return { error: "Only photos can be posted." };
    if (!body && !file) return { error: "Write something or add a photo." };
    if (hasBlockedLanguage(body)) return { error: LANGUAGE_ERROR };
    if (!staff) {
      const [{ n }] = await db.select({ n: count() }).from(post).where(and(eq(post.userId, user.id), gte(post.createdAt, dayAgo())));
      if (n >= POSTS_PER_DAY) return { error: "You've posted a lot today — try again tomorrow." };
    }
    const saved = file ? await saveFile(file, `feed/${user.id}`) : null;
    const [row] = await db
      .insert(post)
      .values({
        userId: user.id,
        body,
        imageKey: saved?.key ?? null,
        imageType: saved?.contentType ?? null,
        pinned: user.role === "admin" && fd.get("pinned") === "on",
      })
      .returning({ id: post.id });
    await audit(user.id, "feed.post", { type: "post", id: row.id });
  } catch (err) {
    if (err instanceof UploadError) return { error: err.message };
    console.error(err);
    return { error: (err as Error).message || "Couldn't post. Please try again." };
  }
  refresh();
  return { ok: true, message: "Posted! 🔥" };
}

export async function deletePostAction(fd: FormData) {
  const { user, admin } = await feedUser();
  const p = await db.query.post.findFirst({ where: eq(post.id, str(fd.get("id"))) });
  if (!p || (p.userId !== user.id && !admin)) return;
  await db.delete(post).where(eq(post.id, p.id));
  await deleteStoredFile(p.imageKey);
  await audit(user.id, "feed.post_delete", { type: "post", id: p.id }, p.userId !== user.id ? { authorId: p.userId, body: p.body.slice(0, 200) } : undefined);
  refresh();
}

/** Set, change or clear (null) the viewer's reaction. Called directly from the client. */
export async function reactAction(postId: string, reaction: Reaction | null) {
  const { user } = await feedUser();
  if (reaction && !REACTIONS.includes(reaction)) return;
  const p = await db.query.post.findFirst({ where: eq(post.id, postId) });
  if (!p || (p.hidden && p.userId !== user.id && user.role !== "admin")) return;
  if (!reaction) {
    await db.delete(postReaction).where(and(eq(postReaction.postId, postId), eq(postReaction.userId, user.id)));
  } else {
    const before = await db.query.postReaction.findFirst({
      where: and(eq(postReaction.postId, postId), eq(postReaction.userId, user.id)),
    });
    await db
      .insert(postReaction)
      .values({ postId, userId: user.id, reaction })
      .onConflictDoUpdate({ target: [postReaction.postId, postReaction.userId], set: { reaction, createdAt: new Date() } });
    if (!before && p.userId !== user.id) {
      // Only notify on the first few reactions so a popular post doesn't spam the author.
      const [{ n }] = await db.select({ n: count() }).from(postReaction).where(eq(postReaction.postId, postId));
      if (n <= 3) await notify(p.userId, `${shortName(user.name)} reacted to your post`, p.body.slice(0, 80) || "📷 Photo", "/feed");
    }
  }
  refresh();
}

export async function commentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const { user, staff } = await feedUser();
    const postId = str(fd.get("postId"));
    const body = str(fd.get("body"));
    if (!body) return { error: "Write a comment first." };
    if (body.length > COMMENT_MAX) return { error: `Keep comments under ${COMMENT_MAX} characters.` };
    if (hasBlockedLanguage(body)) return { error: LANGUAGE_ERROR };
    const p = await db.query.post.findFirst({ where: eq(post.id, postId) });
    if (!p || (p.hidden && !staff)) return { error: "This post isn't available." };
    if (!staff) {
      const [{ n }] = await db
        .select({ n: count() })
        .from(postComment)
        .where(and(eq(postComment.userId, user.id), gte(postComment.createdAt, dayAgo())));
      if (n >= COMMENTS_PER_DAY) return { error: "You've commented a lot today — try again tomorrow." };
    }
    await db.insert(postComment).values({ postId, userId: user.id, body });
    if (p.userId !== user.id) await notify(p.userId, `${shortName(user.name)} commented on your post`, body.slice(0, 100), "/feed");
  } catch (err) {
    console.error(err);
    return { error: (err as Error).message || "Couldn't comment. Please try again." };
  }
  refresh();
  return { ok: true };
}

export async function deleteCommentAction(fd: FormData) {
  const { user, admin } = await feedUser();
  const c = await db.query.postComment.findFirst({ where: eq(postComment.id, str(fd.get("id"))) });
  if (!c || (c.userId !== user.id && !admin)) return;
  await db.delete(postComment).where(eq(postComment.id, c.id));
  if (c.userId !== user.id) await audit(user.id, "feed.comment_delete", { type: "post", id: c.postId }, { body: c.body.slice(0, 200) });
  refresh();
}

export async function reportAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user } = await feedUser();
  const postId = str(fd.get("postId"));
  const commentId = str(fd.get("commentId")) || null;
  const reason = str(fd.get("reason")).slice(0, 300) || "Not appropriate";
  const p = await db.query.post.findFirst({ where: eq(post.id, postId) });
  if (!p) return { error: "Not found." };
  const target = commentId ? eq(postReport.commentId, commentId) : and(eq(postReport.postId, postId), isNull(postReport.commentId));
  const already = await db.query.postReport.findFirst({ where: and(target, eq(postReport.reporterId, user.id)) });
  if (already) return { ok: true, message: "Thanks — staff already have your report." };
  await db.insert(postReport).values({ postId, commentId, reporterId: user.id, reason });
  const [{ n }] = await db.select({ n: count() }).from(postReport).where(and(target, eq(postReport.status, "open")));
  if (n >= AUTO_HIDE_REPORTS) {
    if (commentId) await db.update(postComment).set({ hidden: true }).where(eq(postComment.id, commentId));
    else await db.update(post).set({ hidden: true, hiddenReason: AUTO_HIDDEN_REASON }).where(eq(post.id, postId));
  }
  await audit(user.id, "feed.report", { type: "post", id: postId }, { commentId, reason });
  refresh();
  return { ok: true, message: "Thanks for letting us know. Staff will take a look. 💙" };
}

/* ───────────── Staff moderation (admins) ───────────── */

/** Admins only. Returns null (and the action does nothing) for anyone else. */
async function requireModerator() {
  const ctx = await feedUser();
  return ctx.admin ? ctx : null;
}

export async function moderatePostAction(fd: FormData) {
  const mod = await requireModerator();
  if (!mod) return;
  const { user } = mod;
  const id = str(fd.get("id"));
  const op = str(fd.get("op"));
  const p = await db.query.post.findFirst({ where: eq(post.id, id) });
  if (!p) return;
  if (op === "pin" || op === "unpin") await db.update(post).set({ pinned: op === "pin" }).where(eq(post.id, id));
  else if (op === "hide") {
    const reason = str(fd.get("reason")) || "Removed by staff for breaking the community guidelines.";
    await db.update(post).set({ hidden: true, hiddenReason: reason }).where(eq(post.id, id));
    await db.update(postReport).set({ status: "resolved", resolvedBy: user.id }).where(and(eq(postReport.postId, id), isNull(postReport.commentId)));
    if (p.userId !== user.id) await notify(p.userId, "A staff member hid your post", reason, "/feed");
  } else if (op === "restore") {
    await db.update(post).set({ hidden: false, hiddenReason: null }).where(eq(post.id, id));
    await db.update(postReport).set({ status: "resolved", resolvedBy: user.id }).where(and(eq(postReport.postId, id), isNull(postReport.commentId)));
  } else return;
  await audit(user.id, `feed.${op}`, { type: "post", id }, { authorId: p.userId });
  refresh();
}

export async function moderateCommentAction(fd: FormData) {
  const mod = await requireModerator();
  if (!mod) return;
  const { user } = mod;
  const id = str(fd.get("id"));
  const op = str(fd.get("op"));
  if (op !== "hide" && op !== "restore") return;
  const [c] = await db.update(postComment).set({ hidden: op === "hide" }).where(eq(postComment.id, id)).returning();
  if (!c) return;
  await db.update(postReport).set({ status: "resolved", resolvedBy: user.id }).where(eq(postReport.commentId, id));
  await audit(user.id, `feed.comment_${op}`, { type: "post", id: c.postId }, { commentId: id });
  refresh();
}

/** Dismiss a report without hiding anything. Also un-hides content that was only auto-hidden. */
export async function dismissReportAction(fd: FormData) {
  const mod = await requireModerator();
  if (!mod) return;
  const { user } = mod;
  const r = await db.query.postReport.findFirst({ where: eq(postReport.id, str(fd.get("id"))) });
  if (!r) return;
  const target = r.commentId ? eq(postReport.commentId, r.commentId) : and(eq(postReport.postId, r.postId), isNull(postReport.commentId));
  await db.update(postReport).set({ status: "resolved", resolvedBy: user.id }).where(and(target, ne(postReport.status, "resolved")));
  if (r.commentId) await db.update(postComment).set({ hidden: false }).where(eq(postComment.id, r.commentId));
  else
    await db
      .update(post)
      .set({ hidden: false, hiddenReason: null })
      .where(and(eq(post.id, r.postId), eq(post.hiddenReason, AUTO_HIDDEN_REASON)));
  await audit(user.id, "feed.report_dismiss", { type: "post", id: r.postId });
  refresh();
}
