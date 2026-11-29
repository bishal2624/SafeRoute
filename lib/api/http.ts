import { NextRequest, NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/auth/csrf";
import {
  getSessionUser,
  isModeratorRole,
  type SessionUser,
} from "@/lib/auth/session";

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export function jsonError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
  headers?: Record<string, string>
): NextResponse<ApiErrorBody> {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status, headers }
  );
}

export function checkCsrfOrFail(request: NextRequest): NextResponse<ApiErrorBody> | null {
  if (!verifySameOrigin(request)) {
    return jsonError(403, "CSRF_FORBIDDEN", "Cross-origin request rejected.");
  }
  return null;
}

export async function requireAuthenticatedUser(): Promise<
  { user: SessionUser; errorResponse?: never } | { user?: never; errorResponse: NextResponse<ApiErrorBody> }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      errorResponse: jsonError(401, "UNAUTHORIZED", "Authentication required."),
    };
  }
  return { user };
}

export async function requireModeratorUser(): Promise<
  { user: SessionUser; errorResponse?: never } | { user?: never; errorResponse: NextResponse<ApiErrorBody> }
> {
  const auth = await requireAuthenticatedUser();
  if (auth.errorResponse) return auth;
  if (!isModeratorRole(auth.user.role)) {
    return {
      errorResponse: jsonError(
        403,
        "FORBIDDEN",
        "Moderator or administrator privileges are required."
      ),
    };
  }
  return { user: auth.user };
}

function sanitizeErrorMessage(raw: string): string {
  return raw
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^:@\s/]+:[^@\s/]+@/gi, "$1[REDACTED]@")
    .replace(/\b(password|passwd|secret|token|authorization)\s*[:=]\s*\S+/gi, "$1=[REDACTED]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]");
}

function extractErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const record = err as { code?: unknown; errorCode?: unknown };
  if (typeof record.code === "string" && record.code) return record.code;
  if (typeof record.errorCode === "string" && record.errorCode) return record.errorCode;
  return undefined;
}

export function logServerError(context: string, err: unknown): void {
  // Never log secrets, session tokens, passwords, or precise user coordinates.
  const name = err instanceof Error && err.name ? err.name : "Error";
  const code = extractErrorCode(err);
  const rawMessage = err instanceof Error ? err.message : "Unknown server error";
  const safeMessage = sanitizeErrorMessage(rawMessage).replace(/\s+/g, " ").trim();
  const codeSuffix = code ? ` (${code})` : "";
  console.error(`[SafeRoute:${context}] ${name}${codeSuffix}: ${safeMessage}`);
}
