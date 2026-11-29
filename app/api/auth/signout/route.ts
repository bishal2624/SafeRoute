import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  clearSessionCookie,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { checkCsrfOrFail, logServerError } from "@/lib/api/http";

export async function POST(request: NextRequest) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (token) {
      await revokeSessionByToken(token);
    }
    await clearSessionCookie();
    return NextResponse.json({ signedOut: true });
  } catch (err) {
    logServerError("signout", err);
    await clearSessionCookie().catch(() => undefined);
    return NextResponse.json({ signedOut: true });
  }
}
