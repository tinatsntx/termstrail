import { describe, expect, it } from "vitest";

import type { SourceDocument } from "../domain/schema";
import { LiveExtractionError } from "./errors";
import {
  createExtractionCacheKey,
  normalizeLiveText,
  prepareLiveSource,
} from "./source";

const textSource: SourceDocument = {
  id: "source-live-text",
  name: "synthetic-note.txt",
  kind: "text",
  mimeType: "text/plain",
  locatorLabel: "Pasted text",
  content: "Synthetic quote\r\nPrice: $12,345   ",
  synthetic: true,
};

function makePdf(pageCount: number) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${Array.from(
      { length: pageCount },
      (_, index) => `${index + 3} 0 R`,
    ).join(" ")}] /Count ${pageCount} >>`,
    ...Array.from(
      { length: pageCount },
      () => "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 10 10] >>",
    ),
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  pdf += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xrefOffset}\n%%EOF\n`;
  return Uint8Array.from(Buffer.from(pdf, "latin1"));
}

async function expectCode(
  promise: Promise<unknown>,
  code: LiveExtractionError["code"],
) {
  await expect(promise).rejects.toMatchObject({ code });
}

describe("bounded live source preparation", () => {
  it("normalizes pasted text before hashing", async () => {
    const first = await prepareLiveSource({ source: textSource });
    const second = await prepareLiveSource({
      source: {
        ...textSource,
        content: "Synthetic quote\nPrice: $12,345",
      },
    });

    expect(normalizeLiveText(textSource.content)).toBe(
      "Synthetic quote\nPrice: $12,345",
    );
    expect(first.sourceHash).toBe(second.sourceHash);
  });

  it("changes the source hash and cache tuple when material changes", async () => {
    const first = await prepareLiveSource({ source: textSource });
    const changed = await prepareLiveSource({
      source: { ...textSource, content: "Synthetic quote\nPrice: $12,346" },
    });

    expect(first.sourceHash).not.toBe(changed.sourceHash);
    const base = createExtractionCacheKey({
      sourceHash: first.sourceHash,
      sourceName: first.source.name,
      sourceKind: first.source.kind,
      sourceMimeType: first.source.mimeType,
      locatorLabel: first.source.locatorLabel,
      model: "gpt-5.6",
      maxOutputTokens: 2_500,
      promptVersion: "prompt-v1",
      schemaVersion: "schema-v1",
    });
    expect(
      createExtractionCacheKey({
        sourceHash: first.sourceHash,
        sourceName: first.source.name,
        sourceKind: first.source.kind,
        sourceMimeType: first.source.mimeType,
        locatorLabel: first.source.locatorLabel,
        model: "gpt-5.6",
        maxOutputTokens: 2_500,
        promptVersion: "prompt-v2",
        schemaVersion: "schema-v1",
      }),
    ).not.toBe(base);
  });

  it("keys every request-affecting source detail but not the local source id", async () => {
    const prepared = await prepareLiveSource({ source: textSource });
    const identity = {
      sourceHash: prepared.sourceHash,
      sourceName: prepared.source.name,
      sourceKind: prepared.source.kind,
      sourceMimeType: prepared.source.mimeType,
      locatorLabel: prepared.source.locatorLabel,
      model: "gpt-5.6",
      maxOutputTokens: 2_500,
      promptVersion: "prompt-v1",
      schemaVersion: "schema-v1",
    } as const;
    const base = createExtractionCacheKey(identity);
    const sameRequestWithNewId = await prepareLiveSource({
      source: { ...textSource, id: "source-live-text-copy" },
    });

    expect(
      createExtractionCacheKey({
        ...identity,
        sourceHash: sameRequestWithNewId.sourceHash,
        sourceName: sameRequestWithNewId.source.name,
        sourceKind: sameRequestWithNewId.source.kind,
        sourceMimeType: sameRequestWithNewId.source.mimeType,
        locatorLabel: sameRequestWithNewId.source.locatorLabel,
      }),
    ).toBe(base);

    for (const changed of [
      { sourceName: "renamed-synthetic-note.txt" },
      { sourceKind: "response" as const },
      { sourceMimeType: "text/synthetic" },
      { locatorLabel: "Later response" },
      { maxOutputTokens: 2_501 },
    ]) {
      expect(createExtractionCacheKey({ ...identity, ...changed })).not.toBe(
        base,
      );
    }
  });

  it("rejects real material and a fifth source before transport", async () => {
    await expectCode(
      prepareLiveSource({ source: { ...textSource, synthetic: false } }),
      "real_data_forbidden",
    );
    await expectCode(
      prepareLiveSource({ source: textSource, trailSourceCount: 5 }),
      "source_limit",
    );
  });

  it("validates image MIME signatures and size", async () => {
    const imageSource: SourceDocument = {
      ...textSource,
      id: "source-live-image",
      name: "synthetic-quote.png",
      kind: "image",
      mimeType: "image/png",
      content: "Synthetic image preview",
    };

    await expectCode(
      prepareLiveSource({
        source: imageSource,
        bytes: Uint8Array.from([1, 2, 3]),
      }),
      "unsupported_source",
    );

    const png = new Uint8Array(5 * 1024 * 1024 + 1);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await expectCode(
      prepareLiveSource({ source: imageSource, bytes: png }),
      "source_too_large",
    );
  });

  it("uses a real parser to enforce the PDF page cap", async () => {
    const pdfSource: SourceDocument = {
      ...textSource,
      id: "source-live-pdf",
      name: "synthetic-quote.pdf",
      kind: "pdf",
      mimeType: "application/pdf",
      content: "Synthetic PDF preview",
    };

    const accepted = await prepareLiveSource({
      source: pdfSource,
      bytes: makePdf(2),
    });
    expect(accepted.payload.kind).toBe("pdf");
    if (accepted.payload.kind === "pdf") {
      expect(accepted.payload.pageCount).toBe(2);
    }

    await expectCode(
      prepareLiveSource({ source: pdfSource, bytes: makePdf(11) }),
      "page_limit",
    );
  });
});
