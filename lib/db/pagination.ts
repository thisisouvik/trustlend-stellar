import { isUuid } from "@/lib/http/request-validation";

export const MAX_CURSOR_LENGTH = 256;

export type CursorKind = "timestamp" | "numeric" | "integer";
export type CursorDirection = "asc" | "desc";

export interface KeysetCursor<V extends string = string> {
  /** Exact sort column value (UTC ISO-8601 timestamp or decimal string). */
  v: V;
  /** UUID tie-breaker for deterministic keyset ordering. */
  id: string;
  /** Sort field identifier to prevent reusing a cursor across different sorts. */
  by?: string;
  /** Sort direction to prevent reusing a cursor across incompatible directions. */
  dir?: CursorDirection;
}

export interface DecodeCursorOptions {
  kind: CursorKind;
  by?: string;
  dir?: CursorDirection;
}

export class InvalidCursorError extends Error {
  constructor(message = "Invalid cursor") {
    super(message);
    this.name = "InvalidCursorError";
  }
}

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;
const ISO_UTC_TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?Z$/;
const DECIMAL_VALUE = /^-?\d+(?:\.\d{1,12})?$/;

export function clampLimit(value: number | undefined, defaultLimit: number, maxLimit: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return defaultLimit;
  const floored = Math.floor(value);
  if (floored < 1) return defaultLimit;
  return Math.min(floored, maxLimit);
}

export function encodeKeysetCursor(cursor: KeysetCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

function isValidUtcTimestamp(value: string): boolean {
  const match = ISO_UTC_TIMESTAMP.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (year < 1) return false;
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  date.setUTCFullYear(year);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    date.getUTCHours() === hour &&
    date.getUTCMinutes() === minute &&
    date.getUTCSeconds() === second
  );
}

function isValidCursorValue(value: unknown, kind: CursorKind): value is string {
  if (typeof value !== "string") return false;
  if (kind === "integer") {
    return /^-?\d+$/.test(value) && Number(value) >= -2147483648 && Number(value) <= 2147483647;
  }
  if (kind === "numeric") {
    return DECIMAL_VALUE.test(value);
  }
  return isValidUtcTimestamp(value);
}

export function decodeKeysetCursor(
  raw: string | null | undefined,
  options: DecodeCursorOptions,
): KeysetCursor | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_CURSOR_LENGTH || !BASE64URL_PATTERN.test(trimmed)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(trimmed, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const candidate = parsed as Record<string, unknown>;

  if (!isValidCursorValue(candidate.v, options.kind)) return null;
  if (!isUuid(candidate.id)) return null;

  if (options.by !== undefined && candidate.by !== options.by) return null;
  if (options.dir !== undefined && candidate.dir !== options.dir) return null;
  if (candidate.dir !== undefined && candidate.dir !== "asc" && candidate.dir !== "desc") {
    return null;
  }

  return {
    v: candidate.v,
    id: candidate.id,
    ...(typeof candidate.by === "string" ? { by: candidate.by } : {}),
    ...(candidate.dir === "asc" || candidate.dir === "desc" ? { dir: candidate.dir } : {}),
  };
}

/**
 * Slice a `limit + 1` query result into a bounded page plus an opaque cursor.
 */
export function buildKeysetPage<T>(
  rows: readonly T[],
  limit: number,
  cursorFromRow: (row: T) => KeysetCursor,
): { items: T[]; hasMore: boolean; nextCursor: string | null } {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : [...rows];
  const last = items[items.length - 1];
  const nextCursor = hasMore && last ? encodeKeysetCursor(cursorFromRow(last)) : null;
  return { items, hasMore, nextCursor };
}
