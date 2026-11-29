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

export function logServerError(context: string, err: unknown): void {
  // Never log secrets, session tokens, passwords, or precise user coordinates.
  const message = err instanceof Error ? err.message : "Unknown server error";
  console.error(`[SafeRoute:${context}] ${message}`);
}
