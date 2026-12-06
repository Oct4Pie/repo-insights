import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { cookies, headers } from 'next/headers';
import { db } from './db';
import { accounts, sessions } from './schema';
import { origin } from './github';

export const randomToken = () => randomBytes(32).toString('base64url');
export const hash = (value: string) => createHash('sha256').update(value).digest('base64url');
export const cookieOptions = () => ({
  httpOnly: true, sameSite: 'lax' as const, path: '/', secure: new URL(origin()).protocol === 'https:',
});
export async function setSession(identity: typeof accounts.$inferInsert) {
  const token = randomToken();
  await db.transaction(async (tx) => {
    await tx.insert(accounts).values(identity).onConflictDoUpdate({ target: accounts.id, set: { login: identity.login } });
    await tx.insert(sessions).values({
      tokenHash: hash(token), accountId: identity.id, expiresAt: new Date(Date.now() + 30 * 86_400_000),
    });
  });
  (await cookies()).set('insights_session', token, { ...cookieOptions(), maxAge: 30 * 86_400 });
}

export async function account() {
  const authorization = (await headers()).get('authorization');
  const bearer = authorization?.match(/^Bearer ([\w-]+)$/i)?.[1];
  const token = bearer ?? (await cookies()).get('insights_session')?.value;
  if (!token) return undefined;
  const [user] = await db.select({ id: accounts.id, login: accounts.login, email: accounts.email })
    .from(sessions).innerJoin(accounts, eq(sessions.accountId, accounts.id))
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, new Date())));
  return user;
}

export function sameOrigin(request: Request) {
  return request.headers.get('origin') === origin();
}
