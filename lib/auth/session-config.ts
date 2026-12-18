export const SESSION_COOKIE_NAME = "tl_session";
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const MIN_SECRET_LENGTH = 32;
const MIN_ESTIMATED_ENTROPY_PER_CHAR = 3.5;

export function configuredSessionSecret(): string | null {
  const secret = process.env.SESSION_SECRET;
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

/** Cookie attributes shared by set and clear so the browser matches them. */
export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

function hasLowEntropy(secret: string): boolean {
  const counts = new Map<string, number>();
  const characters = [...secret];
  if (characters.length < MIN_SECRET_LENGTH) return true;
  for (const character of characters) {
    counts.set(character, (counts.get(character) ?? 0) + 1);
  }

  // This catches low-diversity values. Generate the actual secret with a CSPRNG.
  const entropy = [...counts.values()].reduce((sum, count) => {
    const frequency = count / characters.length;
    return sum - frequency * Math.log2(frequency);
  }, 0);
  if (entropy < MIN_ESTIMATED_ENTROPY_PER_CHAR) return true;

  for (let period = 1; period <= characters.length / 2; period++) {
    if (characters.every((character, index) => character === characters[index % period])) return true;
  }
  return false;
}

/** Validate the production session configuration before accepting requests. */
export function validateSessionEnvironment(): void {
  if (process.env.NODE_ENV !== "production") return;

  const secret = configuredSessionSecret();
  if (!secret || secret !== secret.trim() || hasLowEntropy(secret)) {
    throw new Error("SESSION_SECRET must contain at least 32 characters with sufficient entropy. Generate one with openssl rand -base64 48.");
  }

  const cookie = sessionCookieOptions();
  if (
    !cookie.secure
    || !cookie.httpOnly
    || !["lax", "strict"].includes(cookie.sameSite)
    || cookie.path !== "/"
    || "domain" in cookie
  ) {
    throw new Error("Production session cookies require Secure, HttpOnly, SameSite protection and a host-only root path.");
  }
}
