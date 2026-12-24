import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  verifySessionToken: vi.fn(),
  cookies: vi.fn(),
  headers: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
  headers: mocks.headers,
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));
vi.mock("@/lib/db/client", () => ({
  getDb: mocks.getDb,
}));
vi.mock("@/lib/auth/session-token", () => ({
  SESSION_COOKIE_NAME: "tl_session",
  verifySessionToken: mocks.verifySessionToken,
}));

function makeDbWithLimit(limitFn: ReturnType<typeof vi.fn>) {
  return {
    select: () => ({
      from: () => ({
        leftJoin: () => ({
          where: () => ({
            limit: limitFn,
          }),
        }),
        where: () => ({
          limit: limitFn,
        }),
      }),
    }),
  };
}

describe("session DB resilience", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cookies.mockResolvedValue({ get: () => ({ value: "valid-jwt" }) });
    mocks.verifySessionToken.mockResolvedValue({ sub: "user-1", role: "lender" });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("retries once on a transient DB fetch error and succeeds", async () => {
    const limit = vi
      .fn()
      .mockRejectedValueOnce(new Error("fetch failed: socket hang up"))
      .mockResolvedValueOnce([
        {
          id: "user-1",
          walletAddress: "GABC",
          role: "lender",
          email: null,
          createdAt: "2026-12-01T00:00:00.000Z",
          lastSignInAt: null,
          fullName: "Maya",
        },
      ]);
    mocks.getDb.mockReturnValue(makeDbWithLimit(limit));

    const { getSessionUser } = await import("@/lib/auth/session");
    const user = await getSessionUser();

    expect(limit).toHaveBeenCalledTimes(2);
    expect(user).toEqual({
      id: "user-1",
      walletAddress: "GABC",
      role: "lender",
      fullName: "Maya",
      email: null,
      createdAt: "2026-12-01T00:00:00.000Z",
      lastSignInAt: null,
    });
  });

  it("returns null instead of throwing #441 when DB stays unavailable", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const limit = vi.fn().mockRejectedValue(Object.assign(new Error("connect ETIMEDOUT"), { cause: { code: "08006" } }));
    mocks.getDb.mockReturnValue(makeDbWithLimit(limit));

    const { getSessionUser } = await import("@/lib/auth/session");
    const user = await getSessionUser();

    expect(user).toBeNull();
    expect(limit).toHaveBeenCalledTimes(2);
    expect(errSpy).toHaveBeenCalledWith("[auth]", "getSessionUser unavailable", "08006");
  });

  it("ledgerToRow normalizes string timestamps without throwing", async () => {
    const { ledgerToRow } = await import("@/lib/db/rows");
    const row = ledgerToRow({
      id: "tx-1",
      userId: "user-1",
      category: "loan_funding",
      amount: "100",
      currency: "XLM",
      status: "confirmed",
      refType: "loan_fund",
      refId: "loan-1",
      anchorTxId: null,
      metadata: {},
      createdAt: "2026-12-24T00:00:00.000Z" as unknown as Date,
      updatedAt: "2026-12-24T00:00:00.000Z" as unknown as Date,
    });

    expect(row.created_at).toBe("2026-12-24T00:00:00.000Z");
    expect(row.updated_at).toBe("2026-12-24T00:00:00.000Z");
  });
});
