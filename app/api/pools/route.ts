import { NextRequest, NextResponse } from "next/server";
import { enforceRouteRateLimit } from "@/lib/rate-limit";
import { getDb } from "@/lib/db/client";
import { InvalidCursorError } from "@/lib/db/pagination";
import { fetchPools } from "@/lib/db/pools";
import { parseBoundedInteger } from "@/lib/http/request-validation";

const VALID_STATUSES = new Set(["active", "paused", "closed"]);
const VALID_ORDER_BY = new Set(["created_at", "available_liquidity"]);
const VALID_ORDER_DIR = new Set(["asc", "desc"]);

/**
 * GET /api/pools
 *
 * Fetch lending pools with optional filtering and bounded keyset cursor pagination.
 *
 * QUERY PARAMETERS:
 * - status: optional pool status filter ('active', 'paused', 'closed')
 * - limit: page size (default: 10, max: 100)
 * - cursor: opaque keyset cursor returned by the previous page's pagination.nextCursor
 * - orderBy: sort column ('created_at' or 'available_liquidity', default: 'created_at')
 * - orderDirection: sort direction ('asc' or 'desc', default: 'desc')
 *
 * RESPONSE:
 * {
 *   success: boolean,
 *   pools: Pool[],
 *   pagination: {
 *     limit: number,
 *     hasMore: boolean,
 *     nextCursor: string | null
 *   }
 * }
 */
export async function GET(request: NextRequest) {
  try {
    // ── Rate limit ───────────────────────────────────────────────────────────
    const rateLimited = await enforceRouteRateLimit(request);
    if (rateLimited) return rateLimited;

    const db = getDb();
    if (!db) {
      return NextResponse.json(
        { error: "Database service unavailable" },
        { status: 500 }
      );
    }

    const { searchParams } = request.nextUrl;

    // Parse and validate query parameters
    const rawStatus = searchParams.get("status");
    if (rawStatus !== null && rawStatus !== "" && !VALID_STATUSES.has(rawStatus)) {
      return NextResponse.json({ error: "Invalid status parameter" }, { status: 400 });
    }
    const status = rawStatus ? (rawStatus as "active" | "paused" | "closed") : undefined;

    const rawOffset = searchParams.get("offset");
    if (rawOffset !== null && rawOffset.trim() !== "" && rawOffset.trim() !== "0") {
      return NextResponse.json(
        { error: "Offset pagination is not supported; use cursor instead" },
        { status: 400 },
      );
    }

    const safeLimit = parseBoundedInteger(searchParams.get("limit"), 10, 1, 100);
    if (safeLimit === null) {
      return NextResponse.json({ error: "Invalid pagination parameters" }, { status: 400 });
    }

    const rawOrderBy = searchParams.get("orderBy") || "created_at";
    if (!VALID_ORDER_BY.has(rawOrderBy)) {
      return NextResponse.json({ error: "Invalid orderBy parameter" }, { status: 400 });
    }
    const orderBy = rawOrderBy as "created_at" | "available_liquidity";

    const rawOrderDirection = searchParams.get("orderDirection") || "desc";
    if (!VALID_ORDER_DIR.has(rawOrderDirection)) {
      return NextResponse.json({ error: "Invalid orderDirection parameter" }, { status: 400 });
    }
    const orderDirection = rawOrderDirection as "asc" | "desc";

    const cursor = searchParams.get("cursor")?.trim() || undefined;

    // Fetch pools using keyset cursor pagination
    const result = await fetchPools(db, {
      status,
      limit: safeLimit,
      cursor,
      orderBy,
      orderDirection,
    });

    return NextResponse.json(
      {
        success: true,
        pools: result.pools,
        pagination: {
          limit: safeLimit,
          hasMore: result.hasMore,
          nextCursor: result.nextCursor,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof InvalidCursorError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const message =
      error instanceof Error ? error.message : "Internal Server Error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
