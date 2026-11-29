import type { NextRequest } from "next/server";

/**
 * Validates same-origin guarantees on cookie-authenticated mutations.
 * Blocks cross-site browser requests via Sec-Fetch-Site and Origin/Referer comparison.
 */
export function verifySameOrigin(request: NextRequest): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") {
    return false;
  }

  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const expectedOrigins = new Set<string>([request.nextUrl.origin]);

  if (process.env.APP_URL) {
    try {
      expectedOrigins.add(new URL(process.env.APP_URL).origin);
    } catch {
      // Ignore malformed APP_URL here; env validation covers startup
    }
  }
  if (host) {
    expectedOrigins.add(`http://${host}`);
    expectedOrigins.add(`https://${host}`);
  }

  if (origin) {
    return expectedOrigins.has(origin);
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      return expectedOrigins.has(refOrigin);
    } catch {
      return false;
    }
  }

  // Allow server-to-server / test harness calls without browser Origin/Referer
  // when Sec-Fetch-Site is absent.
  return true;
}
