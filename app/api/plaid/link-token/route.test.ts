import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/plaid/api-auth", () => ({
  getPlaidApiUser: vi.fn(),
}));

vi.mock("@/lib/plaid/gateway", () => ({
  createLinkTokenForUser: vi.fn(),
}));

import { getPlaidApiUser } from "@/lib/plaid/api-auth";
import { createLinkTokenForUser } from "@/lib/plaid/gateway";
import { POST } from "@/app/api/plaid/link-token/route";

describe("POST /api/plaid/link-token", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires a signed-in user", async () => {
    vi.mocked(getPlaidApiUser).mockResolvedValue({
      error: "You must be signed in to connect a bank.",
      status: 401,
    });

    const response = await POST();
    expect(response.status).toBe(401);
    expect(createLinkTokenForUser).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toEqual({
      error: "You must be signed in to connect a bank.",
    });
  });

  it("returns only a link token", async () => {
    vi.mocked(getPlaidApiUser).mockResolvedValue({ userId: "user-real" });
    vi.mocked(createLinkTokenForUser).mockResolvedValue("link-sandbox-123");

    const response = await POST();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ link_token: "link-sandbox-123" });
    expect(Object.keys(body)).toEqual(["link_token"]);
    expect(createLinkTokenForUser).toHaveBeenCalledWith("user-real");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("does not return an access token if token creation is poisoned", async () => {
    vi.mocked(getPlaidApiUser).mockResolvedValue({ userId: "user-real" });
    vi.mocked(createLinkTokenForUser).mockResolvedValue("access-sandbox-do-not-leak");

    const response = await POST();
    const body = await response.json();
    expect(response.status).toBe(500);
    expect(JSON.stringify(body)).not.toContain("access-sandbox-do-not-leak");
  });
});
