import { afterEach, describe, expect, it } from "vitest";

import { POST } from "./route";

const originalLiveFlag = process.env.TERMS_TRAIL_LIVE_AI;

afterEach(() => {
  if (originalLiveFlag === undefined) {
    delete process.env.TERMS_TRAIL_LIVE_AI;
  } else {
    process.env.TERMS_TRAIL_LIVE_AI = originalLiveFlag;
  }
});

describe("guarded live extraction route", () => {
  it("rejects before parsing a request while live AI is disabled", async () => {
    process.env.TERMS_TRAIL_LIVE_AI = "0";
    const response = await POST(
      new Request("http://localhost/api/live-extract", {
        method: "POST",
        body: "this body must not be parsed",
      }),
    );

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      error: { code: "live_disabled" },
    });
  });
});
