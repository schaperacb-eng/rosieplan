import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/plaid/api-auth", () => ({
  getPlaidApiUser: vi.fn(),
}));

vi.mock("@/lib/plaid/gateway", () => ({
  createPlaidGateway: vi.fn(),
}));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: vi.fn(() => ({})),
}));

vi.mock("@/lib/plaid/sync-item", () => ({
  syncPlaidItem: vi.fn(),
}));

import { getPlaidApiUser } from "@/lib/plaid/api-auth";
import { syncPlaidItem } from "@/lib/plaid/sync-item";
import { POST } from "@/app/api/plaid/sync/route";

const ACCESS_TOKEN = "access-sandbox-do-not-leak";

function request(body?: unknown) {
  return new Request("http://localhost/api/plaid/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("POST /api/plaid/sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires a signed-in user", async () => {
    vi.mocked(getPlaidApiUser).mockResolvedValue({
      error: "You must be signed in to connect a bank.",
      status: 401,
    });
    const response = await POST(request({ plaid_item_id: "item-1" }));
    expect(response.status).toBe(401);
    expect(syncPlaidItem).not.toHaveBeenCalled();
  });

  it("syncs the session user's item and returns no access token", async () => {
    vi.mocked(getPlaidApiUser).mockResolvedValue({ userId: "user-real" });
    vi.mocked(syncPlaidItem).mockResolvedValue({
      ok: true,
      connectionStatus: "active",
      added: 4,
      modified: 1,
      removed: 0,
      error: null,
    });

    const response = await POST(
      request({ plaid_item_id: "item-1", access_token: ACCESS_TOKEN, user_id: "user-attacker" }),
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toEqual({
      ok: true,
      connectionStatus: "active",
      added: 4,
      modified: 1,
      removed: 0,
      error: null,
    });
    expect(JSON.stringify(body)).not.toContain(ACCESS_TOKEN);
    expect(JSON.stringify(body)).not.toContain("user-attacker");
    const args = vi.mocked(syncPlaidItem).mock.calls[0]?.[0];
    expect(args?.userId).toBe("user-real");
    expect(args?.itemRowId).toBe("item-1");
    expect(args).not.toHaveProperty("accessToken");
  });
});
