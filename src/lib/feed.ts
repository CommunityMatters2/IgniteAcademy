import "server-only";
import { and, asc, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { post, postComment, postReaction, postReport, profile, user, type Reaction } from "@/db/schema";
import { shortName } from "@/lib/utils";

export const FEED_PAGE_SIZE = 15;
export const POST_MAX = 2000;
export const COMMENT_MAX = 500;
/** Reports from this many different people hide a post until staff review it. */
export const AUTO_HIDE_REPORTS = 3;
export const AUTO_HIDDEN_REASON = "Hidden after several reports — waiting for staff review.";

export type FeedAuthor = { id: string; name: string; avatarKey: string | null; isStaff: boolean };
export type FeedComment = { id: string; body: string; hidden: boolean; createdAt: Date; author: FeedAuthor; mine: boolean };
export type FeedPost = {
  id: string;
  body: string;
  imageUrl: string | null;
  pinned: boolean;
  hidden: boolean;
  hiddenReason: string | null;
  createdAt: Date;
  editedAt: Date | null;
  author: FeedAuthor;
  mine: boolean;
  reactions: Partial<Record<Reaction, number>>;
  myReaction: Reaction | null;
  comments: FeedComment[];
  openReports: number;
};

const authorCols = {
  id: user.id,
  name: user.name,
  role: user.role,
  preferredName: profile.preferredName,
  avatarKey: profile.avatarKey,
};

function toAuthor(r: { id: string; name: string; role: string | null; preferredName: string | null; avatarKey: string | null }): FeedAuthor {
  const isStaff = r.role === "admin" || r.role === "tutor";
  return { id: r.id, name: isStaff ? r.name : shortName(r.name, r.preferredName), avatarKey: r.avatarKey, isStaff };
}

/**
 * Newest first, pinned posts on top of the first page. `before` is an ISO cursor for older pages.
 * Students see visible posts plus their own hidden ones; staff see everything.
 */
export async function getFeed({ viewerId, staff, before }: { viewerId: string; staff: boolean; before?: string | null }) {
  const cursor = before ? new Date(before) : null;
  const visible = staff ? undefined : or(eq(post.hidden, false), eq(post.userId, viewerId));
  const [pinned, rows] = await Promise.all([
    cursor
      ? Promise.resolve([])
      : db
          .select({ p: post, a: authorCols })
          .from(post)
          .innerJoin(user, eq(user.id, post.userId))
          .leftJoin(profile, eq(profile.userId, post.userId))
          .where(and(eq(post.pinned, true), visible))
          .orderBy(desc(post.createdAt))
          .limit(5),
    db
      .select({ p: post, a: authorCols })
      .from(post)
      .innerJoin(user, eq(user.id, post.userId))
      .leftJoin(profile, eq(profile.userId, post.userId))
      .where(and(eq(post.pinned, false), visible, cursor && !Number.isNaN(cursor.getTime()) ? lt(post.createdAt, cursor) : undefined))
      .orderBy(desc(post.createdAt))
      .limit(FEED_PAGE_SIZE + 1),
  ]);
  const hasMore = rows.length > FEED_PAGE_SIZE;
  const page = [...pinned, ...rows.slice(0, FEED_PAGE_SIZE)];
  const ids = page.map((r) => r.p.id);
  if (!ids.length) return { posts: [] as FeedPost[], nextCursor: null };

  const [reactions, comments, reports] = await Promise.all([
    db.select().from(postReaction).where(inArray(postReaction.postId, ids)),
    db
      .select({ c: postComment, a: authorCols })
      .from(postComment)
      .innerJoin(user, eq(user.id, postComment.userId))
      .leftJoin(profile, eq(profile.userId, postComment.userId))
      .where(and(inArray(postComment.postId, ids), staff ? undefined : or(eq(postComment.hidden, false), eq(postComment.userId, viewerId))))
      .orderBy(asc(postComment.createdAt)),
    staff
      ? db
          .select({ postId: postReport.postId, n: sql<number>`count(*)::int` })
          .from(postReport)
          .where(and(inArray(postReport.postId, ids), eq(postReport.status, "open")))
          .groupBy(postReport.postId)
      : Promise.resolve([] as { postId: string; n: number }[]),
  ]);

  const posts: FeedPost[] = page.map(({ p, a }) => {
    const counts: Partial<Record<Reaction, number>> = {};
    let myReaction: Reaction | null = null;
    for (const r of reactions)
      if (r.postId === p.id) {
        counts[r.reaction] = (counts[r.reaction] ?? 0) + 1;
        if (r.userId === viewerId) myReaction = r.reaction;
      }
    return {
      id: p.id,
      body: p.body,
      imageUrl: p.imageKey ? `/api/files/${p.imageKey}` : null,
      pinned: p.pinned,
      hidden: p.hidden,
      hiddenReason: p.hiddenReason,
      createdAt: p.createdAt,
      editedAt: p.editedAt,
      author: toAuthor(a),
      mine: p.userId === viewerId,
      reactions: counts,
      myReaction,
      comments: comments
        .filter((c) => c.c.postId === p.id)
        .map(({ c, a: ca }) => ({ id: c.id, body: c.body, hidden: c.hidden, createdAt: c.createdAt, author: toAuthor(ca), mine: c.userId === viewerId })),
      openReports: reports.find((r) => r.postId === p.id)?.n ?? 0,
    };
  });
  return { posts, nextCursor: hasMore ? rows[FEED_PAGE_SIZE - 1].p.createdAt.toISOString() : null };
}

/** Open reports for the staff moderation queue. */
export async function getOpenReports() {
  return db
    .select({ r: postReport, reporter: user.name, postBody: post.body, postHidden: post.hidden, commentBody: postComment.body })
    .from(postReport)
    .innerJoin(user, eq(user.id, postReport.reporterId))
    .innerJoin(post, eq(post.id, postReport.postId))
    .leftJoin(postComment, eq(postComment.id, postReport.commentId))
    .where(eq(postReport.status, "open"))
    .orderBy(desc(postReport.createdAt))
    .limit(50);
}

/* A light filter for a youth space. Staff moderation and reports do the real work. */
const BLOCKED = [
  "fuck", "fucking", "fucker", "motherfucker", "shit", "bullshit", "bitch", "bitches", "asshole", "dick", "pussy",
  "cunt", "whore", "slut", "bastard", "nigga", "nigger", "faggot", "fag", "retard", "kys",
];
const blockedRe = new RegExp(`\\b(${BLOCKED.join("|")})\\b`, "i");
// Common letter swaps people use to dodge filters.
const unleet = (t: string) => t.toLowerCase().replace(/[@4]/g, "a").replace(/3/g, "e").replace(/[1!]/g, "i").replace(/0/g, "o").replace(/\$/g, "s");

export function hasBlockedLanguage(text: string) {
  return blockedRe.test(text) || blockedRe.test(unleet(text));
}
