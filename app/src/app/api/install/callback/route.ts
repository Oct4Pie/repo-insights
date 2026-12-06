import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { account, cookieOptions } from "../../../../lib/auth";
import { demo, origin } from "../../../../lib/github";
import { fixtureRepos } from "../../../../lib/github-fixture";
import { connectRepos } from "../../../../lib/installs";

export async function GET(request: Request) {
  const user = await account();
  if (!user) return new Response(null, { status: 401 });
  const params = new URL(request.url).searchParams;
  const jar = await cookies();
  const state = jar.get("install_state")?.value;
  jar.delete("install_state");
  const id = params.get("installation_id");
  if (
    !state ||
    params.get("state") !== state ||
    !id ||
    !/^\d{1,18}$/.test(id)
  ) {
    return Response.json(
      { error: "Invalid installation callback" },
      { status: 400 },
    );
  }
  if (demo()) {
    if (id !== "100") return new Response(null, { status: 400 });
    await connectRepos(user.id, id, fixtureRepos);
    return NextResponse.redirect(new URL("/dashboard", origin()));
  }
  jar.set("pending_installation", id, { ...cookieOptions(), maxAge: 600 });
  return NextResponse.redirect(new URL("/api/auth/start", origin()));
}
