import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { account, setSession } from "../../../../lib/auth";
import { demo, exchange, github, origin } from "../../../../lib/github";
import { connectRepos, verifyInstallation } from "../../../../lib/installs";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const jar = await cookies();
  const state = jar.get("oauth_state")?.value;
  const verifier = jar.get("oauth_verifier")?.value;
  const installation = jar.get("pending_installation")?.value;
  const code = params.get("code");
  jar.delete("oauth_state");
  jar.delete("oauth_verifier");
  jar.delete("pending_installation");
  if (!state || params.get("state") !== state || !code || !verifier) {
    return Response.json({ error: "Invalid sign-in state" }, { status: 400 });
  }
  try {
    if (demo()) {
      if (code !== "fixture") return new Response(null, { status: 400 });
      await setSession({ id: 1, login: "demo-maintainer" });
    } else {
      const token = await exchange(code, verifier);
      const { data } = await github(
        "/user",
        z.object({ id: z.number(), login: z.string() }),
        token,
      );
      if (installation) {
        if ((await account())?.id !== data.id)
          return new Response(null, { status: 403 });
        const repos = await verifyInstallation(token, installation);
        if (!repos.length)
          return NextResponse.redirect(
            new URL("/dashboard?error=installation", origin()),
          );
        await connectRepos(data.id, installation, repos);
      }
      await setSession(data);
    }
    return NextResponse.redirect(new URL("/dashboard", origin()));
  } catch (error) {
    console.error(
      "GitHub sign-in failed",
      error instanceof Error ? error.name : "unknown",
    );
    return NextResponse.redirect(new URL("/?error=signin", origin()));
  }
}
