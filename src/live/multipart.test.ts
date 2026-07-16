import { describe, expect, it } from "vitest";

import { readMultipartFormDataWithinLimit } from "./multipart";

const limitMessage = "The test upload exceeds the maximum request size.";

describe("bounded multipart parsing", () => {
  it("parses a multipart body only after reading it within the cap", async () => {
    const form = new FormData();
    form.set("synthetic", "true");
    form.set("content", "small synthetic input");
    const request = new Request("http://localhost/upload", {
      method: "POST",
      body: form,
    });

    const parsed = await readMultipartFormDataWithinLimit(
      request,
      4 * 1024,
      limitMessage,
    );

    expect(parsed.get("synthetic")).toBe("true");
    expect(parsed.get("content")).toBe("small synthetic input");
  });

  it("stops an oversized body even when Content-Length is absent", async () => {
    const request = new Request("http://localhost/upload", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=bounded" },
      body: "x".repeat(128),
    });

    await expect(
      readMultipartFormDataWithinLimit(request, 32, limitMessage),
    ).rejects.toMatchObject({
      code: "source_too_large",
      message: limitMessage,
    });
  });

  it("does not trust a forged smaller Content-Length", async () => {
    const request = new Request("http://localhost/upload", {
      method: "POST",
      headers: {
        "content-type": "multipart/form-data; boundary=bounded",
        "content-length": "1",
      },
      body: "x".repeat(128),
    });

    await expect(
      readMultipartFormDataWithinLimit(request, 32, limitMessage),
    ).rejects.toMatchObject({
      code: "source_too_large",
      message: limitMessage,
    });
  });

  it("rejects a declared oversized body before reading its stream", async () => {
    const request = new Request("http://localhost/upload", {
      method: "POST",
      headers: {
        "content-type": "multipart/form-data; boundary=bounded",
        "content-length": "100",
      },
      body: "tiny",
    });

    await expect(
      readMultipartFormDataWithinLimit(request, 32, limitMessage),
    ).rejects.toMatchObject({
      code: "source_too_large",
    });
  });
});
