import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { hashPassword } from "@/lib/auth/password";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { checkCsrfOrFail, jsonError, logServerError } from "@/lib/api/http";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit/limiter";
import { signUpSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest) {
  const csrfError = checkCsrfOrFail(request);
  if (csrfError) return csrfError;

  const ip = getClientIdentifier(request.headers);
  const rl = checkRateLimit(ip, { keyPrefix: "auth-signup", limit: 10, windowMs: 15 * 60 * 1000 });
  if (!rl.allowed) {
    return jsonError(
      429,
      "RATE_LIMITED",
      "Too many sign-up attempts. Please try again later.",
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

  const parsed = signUpSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Please check your registration details.", {
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }

  try {
    if (!process.env.DATABASE_URL?.trim()) {
      logServerError("signup", new Error("DATABASE_URL environment variable is missing."));
      return jsonError(500, "INTERNAL_ERROR", "Unable to complete sign up right now.");
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const { user, session } = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          displayName: parsed.data.displayName,
          email: parsed.data.email,
          passwordHash,
        },
        select: {
          id: true,
          displayName: true,
          email: true,
          role: true,
        },
      });

      const createdSession = await createSession(createdUser.id, tx);
      return { user: createdUser, session: createdSession };
    });

    await setSessionCookie(session.token, session.expiresAt);

    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return jsonError(
        409,
        "REGISTRATION_UNAVAILABLE",
        "Unable to register with those details. Please sign in or try another email."
      );
    }
    logServerError("signup", err);
    return jsonError(500, "INTERNAL_ERROR", "Unable to complete sign up right now.");
  }
}
