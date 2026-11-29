import crypto from "crypto";
import { cookies } from "next/headers";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

export const SESSION_COOKIE_NAME = "saferoute_session";
const SESSION_TTL_DAYS = 7;

export interface SessionUser {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
}

export function generateOpaqueToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function createSession(
  userId: string,
  db: Pick<typeof prisma, "session"> = prisma
): Promise<{
  token: string;
  expiresAt: Date;
}> {
  const token = generateOpaqueToken(32);
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await db.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
  });

  return { token, expiresAt };
}

export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(0),
  });
}

export async function revokeSessionByToken(token: string): Promise<void> {
  if (!token) return;
  const tokenHash = hashToken(token);
  await prisma.session.updateMany({
    where: {
      tokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}

export async function getSessionUserFromToken(token: string | undefined): Promise<SessionUser | null> {
  if (!token || token.length < 16) return null;
  const tokenHash = hashToken(token);
  const now = new Date();

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          displayName: true,
          email: true,
          role: true,
          deletedAt: true,
        },
      },
    },
  });

  if (!session || session.revokedAt !== null || session.expiresAt <= now) {
    return null;
  }
  if (!session.user || session.user.deletedAt !== null) {
    return null;
  }

  return {
    id: session.user.id,
    displayName: session.user.displayName,
    email: session.user.email,
    role: session.user.role,
  };
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionUserFromToken(token);
}

export function isModeratorRole(role: UserRole): boolean {
  return role === UserRole.MODERATOR || role === UserRole.ADMIN;
}

export function canEditOrDeleteReport(user: SessionUser, authorId: string): boolean {
  return user.id === authorId || isModeratorRole(user.role);
}
