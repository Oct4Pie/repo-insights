import { and, eq, gt } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { database } from "./db";
import { accounts, sessions } from "./schema";
import { origin } from "./github";

import { hash, randomToken } from "./tokens";
export { hash, randomToken } from "./tokens";
export const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: new URL(origin()).protocol === "https:",
});
export async function setSession(identity: typeof accounts.$inferInsert) {
  const token = randomToken();
  await database().transaction(async (tx) => {
    await tx
      .insert(accounts)
      .values(identity)
      .onConflictDoUpdate({
        target: accounts.id,
        set: { login: identity.login },
      });
    await tx.insert(sessions).values({
      tokenHash: hash(token),
      accountId: identity.id,
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    });
  });
  (await cookies()).set("insights_session", token, {
    ...cookieOptions(),
    maxAge: 30 * 86_400,
  });
}

export async function account(
  mode: "browser" | "either" | "mobile" = "browser",
) {
  const authorization = (await headers()).get("authorization");
  const mobile =
    mode === "mobile" || (mode === "either" && authorization !== null);
  const token = mobile
    ? authorization?.match(/^Bearer ([\w-]+)$/i)?.[1]
    : (await cookies()).get("insights_session")?.value;
  if (!token) return undefined;
  const [user] = await database()
    .select({ id: accounts.id, login: accounts.login, email: accounts.email })
    .from(sessions)
    .innerJoin(accounts, eq(sessions.accountId, accounts.id))
    .where(
      and(
        eq(sessions.tokenHash, hash(token)),
        gt(sessions.expiresAt, new Date()),
        eq(sessions.kind, mobile ? "mobile" : "browser"),
      ),
    );
  return user;
}

export function sameOrigin(request: Request) {
  return request.headers.get("origin") === origin();
}
