import { importPKCS8, SignJWT } from "jose";
import { createPrivateKey } from "node:crypto";
import { z } from "zod";
import { fixture } from "./github-fixture";

export const demo = () => process.env.GITHUB_MODE === "fixture";
export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}
export const origin = () => process.env.APP_ORIGIN ?? "http://localhost:3000";
const api = "https://api.github.com";

export class GitHubError extends Error {
  constructor(
    public status: number,
    public retryAt: Date | null,
  ) {
    super(`GitHub returned HTTP ${status}`);
  }
}

export async function github<T>(
  path: string,
  schema: z.ZodType<T>,
  token: string,
  init?: RequestInit,
) {
  const url = new URL(path, api);
  if (url.origin !== api) throw new Error("Invalid GitHub pagination origin");
  const response = demo()
    ? fixture(url)
    : await fetch(url, {
        ...init,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
        headers: {
          accept: "application/vnd.github+json",
          "user-agent": "Repo-Insights",
          authorization: `Bearer ${token}`,
          "x-github-api-version": "2022-11-28",
          ...init?.headers,
        },
      });
  if (!response.ok) {
    const retry = response.headers.get("retry-after");
    const reset = response.headers.get("x-ratelimit-reset");
    const rateMessage =
      response.status === 403 ? await response.json().catch(() => null) : null;
    const rateLimited =
      response.status === 429 ||
      (response.status === 403 &&
        (retry !== null ||
          response.headers.get("x-ratelimit-remaining") === "0" ||
          (typeof rateMessage?.message === "string" &&
            /secondary rate limit/i.test(rateMessage.message))));
    const later =
      retry !== null
        ? Number.isFinite(Number(retry))
          ? Date.now() + Number(retry) * 1000
          : Date.parse(retry)
        : reset
          ? Number(reset) * 1000
          : NaN;
    throw new GitHubError(
      response.status,
      rateLimited ? new Date(Math.max(Date.now() + 60_000, later || 0)) : null,
    );
  }
  const next =
    response.headers.get("link")?.match(/<([^>]+)>;\s*rel="next"/)?.[1] ?? null;
  return { data: schema.parse(await response.json()), next };
}

export async function* pages<T>(
  path: string,
  item: z.ZodType<T>,
  token: string,
) {
  let next: string | null = path;
  while (next) {
    const page: { data: T[]; next: string | null } = await github(
      next,
      z.array(item),
      token,
    );
    yield page.data;
    next = page.next;
  }
}

export async function installationToken(id: string) {
  if (demo()) return "fixture";
  const pem = createPrivateKey(
    required("GITHUB_PRIVATE_KEY").replaceAll("\\n", "\n"),
  ).export({ type: "pkcs8", format: "pem" });
  const key = await importPKCS8(pem.toString(), "RS256");
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(required("GITHUB_APP_ID"))
    .setIssuedAt(Math.floor(Date.now() / 1000) - 60)
    .setExpirationTime("9m")
    .sign(key);
  const { data } = await github(
    `/app/installations/${id}/access_tokens`,
    z.object({ token: z.string() }),
    jwt,
    { method: "POST" },
  );
  return data.token;
}

export async function exchange(code: string, verifier: string) {
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
    body: new URLSearchParams({
      client_id: required("GITHUB_CLIENT_ID"),
      client_secret: required("GITHUB_CLIENT_SECRET"),
      code,
      code_verifier: verifier,
      redirect_uri: `${origin()}/api/auth/callback`,
    }),
  });
  if (!response.ok) throw new Error("GitHub sign-in failed");
  return z.object({ access_token: z.string() }).parse(await response.json())
    .access_token;
}
