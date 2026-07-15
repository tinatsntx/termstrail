import { describe, expect, it } from "vitest";

import {
  applyPolarity,
  formatCurrency,
  parseCurrencyToCents,
} from "./currency";

describe("currency normalization", () => {
  it.each([
    ["$28,480", 2_848_000],
    ["1,295.50", 129_550],
    ["$0.09", 9],
    ["-$1,500", -150_000],
    ["($495.00)", -49_500],
  ])("parses %s into integer cents", (input, expected) => {
    expect(parseCurrencyToCents(input)).toBe(expected);
  });

  it.each(["", "$12.345", "twelve dollars", "$1,2x0"])(
    "rejects malformed value %s",
    (input) => {
      expect(() => parseCurrencyToCents(input)).toThrow(
        "Invalid currency value",
      );
    },
  );

  it("applies discount signs once, regardless of source sign", () => {
    expect(applyPolarity(150_000, "discount")).toBe(-150_000);
    expect(applyPolarity(-150_000, "discount")).toBe(-150_000);
    expect(applyPolarity(-49_500, "charge")).toBe(49_500);
  });

  it("formats integer cents for judge-facing output", () => {
    expect(formatCurrency(222_000)).toBe("$2,220");
    expect(formatCurrency(129_550)).toBe("$1,295.50");
  });
});
