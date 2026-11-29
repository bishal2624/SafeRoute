import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

export function buildCacheKey(prefix: string, payload: unknown): string {
  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex");
  return `${prefix}:${hash}`;
}

export async function getCachedResponse<T>(cacheKey: string): Promise<T | null> {
  try {
    const row = await prisma.cachedProviderResponse.findUnique({
      where: { cacheKey },
    });
    if (!row) return null;
    if (row.expiresAt.getTime() <= Date.now()) {
      await prisma.cachedProviderResponse
        .delete({ where: { cacheKey } })
        .catch(() => undefined);
      return null;
    }
    return row.payloadJson as unknown as T;
  } catch {
    return null;
  }
}

export async function setCachedResponse(
  cacheKey: string,
  provider: string,
  payload: unknown,
  ttlMinutes: number
): Promise<void> {
  try {
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
    await prisma.cachedProviderResponse.upsert({
      where: { cacheKey },
      update: {
        provider,
        payloadJson: payload as Prisma.InputJsonValue,
        expiresAt,
      },
      create: {
        cacheKey,
        provider,
        payloadJson: payload as Prisma.InputJsonValue,
        expiresAt,
      },
    });
  } catch {
    // Non-fatal: cache write failure should not block route or geocode responses
  }
}
