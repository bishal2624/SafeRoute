import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { verifyPassword } from "@/lib/auth/password";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { checkCsrfOrFail, jsonError, logServerError } from "@/lib/api/http";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit/limiter";
import { signInSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  const ip = getClientIdentifier(request.headers);
  const rl = checkRateLimit(ip, { keyPrefix: "auth-signin", limit: 20, windowMs: 15 * 60 * 1000 });
  if (!rl.allowed) {
    return jsonError(
      429,
      "RATE_LIMITED",
      "Too many sign-in attempts. Please wait a few minutes.",
      undefined,
      { "Retry-After": String(rl.retryAfterSeconds) }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  const parsed = signInSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Enter a valid email and password.");
  }

  try {
    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: {
        id: true,
        displayName: true,
        email: true,
        role: true,
        passwordHash: true,
        deletedAt: true,
      },
    });

    // Constant-shape generic auth failure so account existence is never leaked
    if (!user || user.deletedAt !== null) {
      await verifyPassword(
        parsed.data.password,
        "$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva"
      ).catch(() => false);
      return jsonError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    const matches = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!matches) {
      return jsonError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    const session = await createSession(user.id);
    await setSessionCookie(session.token, session.expiresAt);

    return NextResponse.json({
      user: {
        id: user.id,
        displayName: user.displayName,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    logServerError("signin", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to sign in right now.");
  }
}
