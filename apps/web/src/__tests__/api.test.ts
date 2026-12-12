import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest } from "@/lib/api";

afterEach(() => {
  vi.unstubAllGlobals();
});

function mockFetch(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: status >= 200 && status < 300,
      status,
      text: async () => JSON.stringify(body)
    }))
  );
}

describe("apiRequest", () => {
  it("unwraps the data envelope on success", async () => {
    mockFetch(200, { data: { id: "quote-1" } });
    const result = await apiRequest<{ id: string }>("/quotes/quote-1", { token: null });
    expect(result).toEqual({ id: "quote-1" });
  });

  it("maps the standard API error envelope into ApiError", async () => {
    mockFetch(422, { error: { code: "BUSINESS_RULE_VIOLATION", message: "Claim not eligible", details: { checks: [] } } });
    await expect(apiRequest("/claims", { token: null })).rejects.toMatchObject({
      name: "ApiError",
      status: 422,
      code: "BUSINESS_RULE_VIOLATION",
      message: "Claim not eligible"
    });
  });

  it("exposes the HTTP status for authorization failures", async () => {
    mockFetch(403, { error: { code: "FORBIDDEN", message: "Not allowed" } });
    try {
      await apiRequest("/audit-logs", { token: "token" });
      throw new Error("expected rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).status).toBe(403);
    }
  });
});
