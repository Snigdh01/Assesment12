import { describe, expect, it } from "vitest";
import { formatBytes, formatDate, formatMoney, formatMoneyCompact, humanize } from "@/lib/format";

describe("money formatting", () => {
  it("formats paise as Indian rupees without fractional units", () => {
    expect(formatMoney(100_000)).toBe("₹1,000");
    expect(formatMoney(80_000_000)).toBe("₹8,00,000");
  });

  it("handles missing values safely", () => {
    expect(formatMoney(null)).toBe("—");
    expect(formatMoney(undefined)).toBe("—");
  });

  it("formats compact rupee values", () => {
    expect(formatMoneyCompact(10_000_000)).toBe("₹1.00 L");
    expect(formatMoneyCompact(1_000_000_000)).toBe("₹1.00 Cr");
  });
});

describe("date and label formatting", () => {
  it("formats ISO dates deterministically", () => {
    expect(formatDate("2026-12-12")).toBe("12 Dec 2026");
  });

  it("returns a dash for empty dates", () => {
    expect(formatDate(null)).toBe("—");
  });

  it("humanizes snake_case statuses", () => {
    expect(humanize("under_review")).toBe("Under Review");
    expect(humanize("claims_officer")).toBe("Claims Officer");
  });

  it("formats byte sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
  });
});
