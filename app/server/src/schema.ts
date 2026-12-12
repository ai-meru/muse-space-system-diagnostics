import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const snapshots = sqliteTable("snapshots", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  measuredAt: integer("measured_at", { mode: "timestamp_ms" }).notNull(),
  payload: text("payload").notNull(),
  // How this measurement run was started: "scheduled" for the daily
  // scheduled refresh, "manual" for a user-pressed update, "repair" for
  // the post-repair re-measurement. Null for snapshots saved before this
  // column existed (origin unknown — never treated as scheduled).
  origin: text("origin"),
});

export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
