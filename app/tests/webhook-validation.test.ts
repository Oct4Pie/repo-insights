import { createHmac, randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";
import { POST } from "../src/app/api/webhooks/route";
import { requestPool } from "../src/lib/db";

afterAll(() => requestPool().end());

it("rejects fractional IDs before claiming delivery", async () => {
  const id = randomUUID();
  const body = JSON.stringify({
    installation: { id: 1.5 },
    repository: { id: 101 },
  });
  const signature = createHmac("sha256", "fixture-webhook-secret")
    .update(body)
    .digest("hex");
  vi.stubEnv("GITHUB_MODE", "fixture");
  try {
    const response = await POST(
      new Request("http://localhost/api/webhooks", {
        method: "POST",
        body,
        headers: {
          "x-github-delivery": id,
          "x-github-event": "fork",
          "x-hub-signature-256": `sha256=${signature}`,
        },
      }),
    );
    expect(response.status).toBe(400);
    expect(
      (await requestPool().query("SELECT 1 FROM deliveries WHERE id=$1", [id]))
        .rowCount,
    ).toBe(0);
  } finally {
    vi.unstubAllEnvs();
    await requestPool().query("DELETE FROM deliveries WHERE id=$1", [id]);
  }
});
