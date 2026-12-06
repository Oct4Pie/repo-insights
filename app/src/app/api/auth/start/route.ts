import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { cookieOptions, hash, randomToken } from "../../../../lib/auth";
import { demo, origin, required } from "../../../../lib/github";

export async function GET() {
  const state = randomToken();
  const verifier = randomToken();
  const jar = await cookies();
  jar.set("oauth_state", state, { ...cookieOptions(), maxAge: 600 });
  jar.set("oauth_verifier", verifier, { ...cookieOptions(), maxAge: 600 });
  const callback = new URL("/api/auth/callback", origin());
  const url = demo()
    ? callback
    : new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("state", state);
  if (demo()) url.searchParams.set("code", "fixture");
  else {
    url.searchParams.set("client_id", required("GITHUB_CLIENT_ID"));
    url.searchParams.set("redirect_uri", callback.toString());
    url.searchParams.set("code_challenge", hash(verifier));
    url.searchParams.set("code_challenge_method", "S256");
  }
  return NextResponse.redirect(url);
}
