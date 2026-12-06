import { int, mysqlEnum, mysqlTable, text, timestamp, varchar, uniqueIndex, index } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/** One shared entry per local calendar date for the Maram rating notebook. */
export const dailyReviews = mysqlTable("maram_daily_reviews", {
  reviewDate: varchar("reviewDate", { length: 10 }).primaryKey(),
  score: int("score").notNull(),
  traits: text("traits").notNull(),
  note: text("note").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type DailyReview = typeof dailyReviews.$inferSelect;
export type InsertDailyReview = typeof dailyReviews.$inferInsert;


/** One rating per authenticated Manus account per local calendar date. */
export const communityRatings = mysqlTable("maram_community_ratings", {
  id: int("id").autoincrement().primaryKey(),
  reviewerOpenId: varchar("reviewerOpenId", { length: 64 }).notNull(),
  reviewerName: varchar("reviewerName", { length: 255 }).notNull(),
  reviewDate: varchar("reviewDate", { length: 10 }).notNull(),
  score: int("score").notNull(),
  traits: text("traits").notNull(),
  note: text("note").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  reviewerDateUnique: uniqueIndex("maram_rating_reviewer_date_uq").on(table.reviewerOpenId, table.reviewDate),
  dateIndex: index("maram_rating_date_idx").on(table.reviewDate),
}));

export type CommunityRating = typeof communityRatings.$inferSelect;
export type InsertCommunityRating = typeof communityRatings.$inferInsert;
