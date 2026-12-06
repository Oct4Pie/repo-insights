import { bigint, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const accounts = pgTable("accounts", {
  id: bigint("id", { mode: "number" }).primaryKey(),
  login: text("login").notNull(),
  email: text("email"),
});

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  accountId: bigint("account_id", { mode: "number" })
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("browser"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
