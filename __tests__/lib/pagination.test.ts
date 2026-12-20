import { describe, expect, it } from "vitest";
import {
  MAX_CURSOR_LENGTH,
  buildKeysetPage,
  clampLimit,
  decodeKeysetCursor,
  encodeKeysetCursor,
} from "@/lib/db/pagination";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";

describe("keyset pagination helpers", () => {
  it("round-trips microsecond UTC timestamp cursors with sort metadata", () => {
    const cursor = {
      v: "2026-12-20T01:02:03.456789Z",
      id: UUID_1,
      by: "created_at",
      dir: "desc" as const,
    };
    const encoded = encodeKeysetCursor(cursor);
    expect(
      decodeKeysetCursor(encoded, { kind: "timestamp", by: "created_at", dir: "desc" }),
    ).toEqual(cursor);
  });

  it("round-trips exact decimal numeric cursors", () => {
    const cursor = {
      v: "123456.789000",
      id: UUID_2,
      by: "available_liquidity",
      dir: "asc" as const,
    };
    const encoded = encodeKeysetCursor(cursor);
    expect(
      decodeKeysetCursor(encoded, {
        kind: "numeric",
        by: "available_liquidity",
        dir: "asc",
      }),
    ).toEqual(cursor);
  });

  it("rejects cursors reused across different sort columns or directions", () => {
    const encoded = encodeKeysetCursor({
      v: "2026-12-20T01:02:03.000Z",
      id: UUID_1,
      by: "created_at",
      dir: "desc",
    });
    expect(
      decodeKeysetCursor(encoded, {
        kind: "timestamp",
        by: "available_liquidity",
        dir: "desc",
      }),
    ).toBeNull();
    expect(
      decodeKeysetCursor(encoded, {
        kind: "timestamp",
        by: "created_at",
        dir: "asc",
      }),
    ).toBeNull();
  });

  it("rejects malformed, oversized, non-UUID, and wrong-kind cursors", () => {
    expect(decodeKeysetCursor("", { kind: "timestamp" })).toBeNull();
    expect(decodeKeysetCursor("not-valid-json!", { kind: "timestamp" })).toBeNull();
    expect(decodeKeysetCursor("a".repeat(MAX_CURSOR_LENGTH + 1), { kind: "timestamp" })).toBeNull();
    expect(
      decodeKeysetCursor(encodeKeysetCursor({ v: "2026-12-20T01:02:03Z", id: "not-a-uuid" }), {
        kind: "timestamp",
      }),
    ).toBeNull();
    expect(
      decodeKeysetCursor(encodeKeysetCursor({ v: "2026-99-99T01:02:03Z", id: UUID_1 }), {
        kind: "timestamp",
      }),
    ).toBeNull();
    expect(
      decodeKeysetCursor(encodeKeysetCursor({ v: "2026-02-31T01:02:03.000000Z", id: UUID_1 }), {
        kind: "timestamp",
      }),
    ).toBeNull();
    expect(
      decodeKeysetCursor(encodeKeysetCursor({ v: "123.45; DROP TABLE loans", id: UUID_1 }), {
        kind: "numeric",
      }),
    ).toBeNull();
    expect(
      decodeKeysetCursor(encodeKeysetCursor({ v: "123.45", id: UUID_1 }), {
        kind: "timestamp",
      }),
    ).toBeNull();
  });

  it.each(["30.5", "2147483648", "-2147483649", "1e4"])("rejects invalid PostgreSQL integer %s", (v) => {
    const encoded = encodeKeysetCursor({ v, id: UUID_1 });
    expect(decodeKeysetCursor(encoded, { kind: "integer" })).toBeNull();
  });

  it("clamps limits cleanly into [1, maxLimit]", () => {
    expect(clampLimit(undefined, 20, 100)).toBe(20);
    expect(clampLimit(0, 20, 100)).toBe(20);
    expect(clampLimit(-5, 20, 100)).toBe(20);
    expect(clampLimit(15.9, 20, 100)).toBe(15);
    expect(clampLimit(500, 20, 100)).toBe(100);
    expect(clampLimit(Number.NaN, 20, 100)).toBe(20);
  });

  it("slices limit + 1 rows and only emits nextCursor when more rows exist", () => {
    const rows = [
      { id: UUID_1, ts: "2026-12-20T01:02:03.100000Z" },
      { id: UUID_2, ts: "2026-12-20T01:02:02.100000Z" },
    ];
    const hasMorePage = buildKeysetPage(rows, 1, (row) => ({
      v: row.ts,
      id: row.id,
      by: "created_at",
      dir: "desc",
    }));
    expect(hasMorePage.items).toEqual([rows[0]]);
    expect(hasMorePage.hasMore).toBe(true);
    expect(hasMorePage.nextCursor).toBeTruthy();
    expect(
      decodeKeysetCursor(hasMorePage.nextCursor, {
        kind: "timestamp",
        by: "created_at",
        dir: "desc",
      }),
    ).toEqual({
      v: rows[0].ts,
      id: UUID_1,
      by: "created_at",
      dir: "desc",
    });

    const lastPage = buildKeysetPage(rows, 2, (row) => ({ v: row.ts, id: row.id }));
    expect(lastPage.items).toEqual(rows);
    expect(lastPage.hasMore).toBe(false);
    expect(lastPage.nextCursor).toBeNull();
  });
});
