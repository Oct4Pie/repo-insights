import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { account, cookieOptions, randomToken } from "../../../../lib/auth";
import { demo, origin, required } from "../../../../lib/github";

export async function GET() {
  if (!(await account())) return new Response(null, { status: 401 });
  const state = randomToken();
  (await cookies()).set("install_state", state, {
    ...cookieOptions(),
    maxAge: 600,
  });
  const url = demo()
    ? new URL("/api/install/callback?installation_id=100", origin())
    : new URL(
        `https://github.com/apps/${required("GITHUB_APP_SLUG")}/installations/new`,
      );
  url.searchParams.set("state", state);
  return NextResponse.redirect(url);
}
