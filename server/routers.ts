import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { communityRatings, dailyReviews } from "../drizzle/schema";
import { getDb } from "./db";
import { sendReviewNotification } from "./email";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { isProjectOwner, ownerProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";

const reviewDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T12:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Invalid calendar date");

const reviewInput = z.object({
  date: reviewDate,
  score: z.number().int().min(1).max(10),
  traits: z.array(z.string().trim().min(1).max(64)).max(12),
  note: z.string().max(240).transform((value) => value.trim()),
});

function parseTraits(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function databaseUnavailable() {
  return new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The review database is not available." });
}

function asInsert(review: z.infer<typeof reviewInput>) {
  return {
    reviewDate: review.date,
    score: review.score,
    traits: JSON.stringify(review.traits),
    note: review.note,
  };
}


function egyptTodayKey() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

const communityRouter = router({
  mine: protectedProcedure.input(z.object({ date: reviewDate })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw databaseUnavailable();
    const [own] = await db.select().from(communityRatings).where(and(
      eq(communityRatings.reviewerOpenId, ctx.user.openId),
      eq(communityRatings.reviewDate, input.date),
    )).limit(1);
    return own ? {
      date: own.reviewDate,
      score: own.score,
      traits: parseTraits(own.traits),
      note: own.note,
      updatedAt: own.updatedAt.toISOString(),
    } : null;
  }),

  submit: protectedProcedure.input(reviewInput).mutation(async ({ ctx, input }) => {
    if (input.date !== egyptTodayKey()) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "You can only submit today's rating." });
    }
    const db = await getDb();
    if (!db) throw databaseUnavailable();
    const reviewerName = (ctx.user.name || ctx.user.email || "Manus user").slice(0, 255);
    await db.insert(communityRatings).values({
      reviewerOpenId: ctx.user.openId,
      reviewerName,
      reviewDate: input.date,
      score: input.score,
      traits: JSON.stringify(input.traits),
      note: input.note,
    }).onDuplicateKeyUpdate({
      set: {
        reviewerName,
        score: input.score,
        traits: JSON.stringify(input.traits),
        note: input.note,
        updatedAt: new Date(),
      },
    });
    await sendReviewNotification({ ...input, reviewerName, createdAt: new Date() });
    return { success: true as const, date: input.date };
  }),

  listAll: ownerProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw databaseUnavailable();
    const rows = await db.select().from(communityRatings).orderBy(desc(communityRatings.createdAt));
    return rows.map((row) => ({
      id: row.id,
      reviewerName: row.reviewerName,
      date: row.reviewDate,
      score: row.score,
      traits: parseTraits(row.traits),
      note: row.note,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }),
});

const reviewsRouter = router({
  list: ownerProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw databaseUnavailable();

    const rows = await db.select().from(dailyReviews).orderBy(desc(dailyReviews.reviewDate));
    return rows.map((row) => ({
      date: row.reviewDate,
      score: row.score,
      traits: parseTraits(row.traits),
      note: row.note,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }),

  save: ownerProcedure.input(reviewInput).mutation(async ({ input }) => {
    const db = await getDb();
    if (!db) throw databaseUnavailable();

    await db.insert(dailyReviews).values(asInsert(input)).onDuplicateKeyUpdate({
      set: {
        score: input.score,
        traits: JSON.stringify(input.traits),
        note: input.note,
        updatedAt: new Date(),
      },
    });

    await sendReviewNotification(input);

    return { success: true as const, date: input.date };
  }),

  importLocal: ownerProcedure.input(z.array(reviewInput).max(1000)).mutation(async ({ input }) => {
    const db = await getDb();
    if (!db) throw databaseUnavailable();
    if (input.length === 0) return { imported: 0 };

    const uniqueReviews = [...new Map(input.map((review) => [review.date, review])).values()];
    const existingRows = await db
      .select({ reviewDate: dailyReviews.reviewDate })
      .from(dailyReviews)
      .where(inArray(dailyReviews.reviewDate, uniqueReviews.map((review) => review.date)));
    const existingDates = new Set(existingRows.map((row) => row.reviewDate));
    const missingReviews = uniqueReviews.filter((review) => !existingDates.has(review.date));

    if (missingReviews.length > 0) {
      await db.insert(dailyReviews).values(missingReviews.map(asInsert));
    }
    return { imported: missingReviews.length };
  }),
});

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    ownerAccess: protectedProcedure.query(({ ctx }) => isProjectOwner(ctx.user.email)),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),
  reviews: reviewsRouter,
  community: communityRouter,
});

export type AppRouter = typeof appRouter;
