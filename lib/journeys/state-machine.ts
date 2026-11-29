import { JourneyStatus } from "@prisma/client";
import { generateOpaqueToken, hashToken } from "@/lib/auth/session";

export interface JourneyShareTokenPair {
  rawToken: string;
  tokenHash: string;
}

export function createJourneyShareToken(): JourneyShareTokenPair {
  const rawToken = generateOpaqueToken(32);
  return {
    rawToken,
    tokenHash: hashToken(rawToken),
  };
}

export function hashJourneyShareToken(rawToken: string): string {
  return hashToken(rawToken);
}

const TERMINAL_JOURNEY_STATUSES = new Set<JourneyStatus>([
  JourneyStatus.COMPLETED_SAFE,
  JourneyStatus.EXPIRED,
  JourneyStatus.CANCELLED,
  JourneyStatus.REVOKED,
]);

export function isTerminalJourneyStatus(status: JourneyStatus): boolean {
  return TERMINAL_JOURNEY_STATUSES.has(status);
}

/**
 * Computes effective journey status considering expiration & overdue deadlines without mutating DB.
 */
export function resolveEffectiveJourneyStatus(
  status: JourneyStatus,
  expectedArrivalAt: Date,
  shareExpiresAt: Date | null,
  shareRevokedAt: Date | null,
  now = new Date()
): JourneyStatus {
  if (shareRevokedAt !== null && status === JourneyStatus.ACTIVE) {
    return JourneyStatus.REVOKED;
  }
  if (isTerminalJourneyStatus(status)) {
    return status;
  }
  if (shareExpiresAt && shareExpiresAt.getTime() <= now.getTime()) {
    return JourneyStatus.EXPIRED;
  }
  if (status === JourneyStatus.SOS) {
    return JourneyStatus.SOS;
  }
  if (expectedArrivalAt.getTime() < now.getTime()) {
    return JourneyStatus.OVERDUE;
  }
  return JourneyStatus.ACTIVE;
}

export type JourneyAction =
  | "CHECK_IN"
  | "EXTEND"
  | "MARK_SAFE"
  | "TRIGGER_SOS"
  | "CANCEL_SOS"
  | "END_CANCEL"
  | "REVOKE_SHARE";

export function canTransitionJourney(
  currentStatus: JourneyStatus,
  action: JourneyAction
): { allowed: boolean; nextStatus: JourneyStatus; reason?: string } {
  if (isTerminalJourneyStatus(currentStatus)) {
    return {
      allowed: false,
      nextStatus: currentStatus,
      reason: `Journey is already ${currentStatus.toLowerCase().replace("_", " ")}.`,
    };
  }

  switch (action) {
    case "CHECK_IN":
    case "EXTEND":
      if (currentStatus === JourneyStatus.SOS) {
        return {
          allowed: false,
          nextStatus: currentStatus,
          reason: "Cancel active SOS before normal check-in or extension.",
        };
      }
      return { allowed: true, nextStatus: JourneyStatus.ACTIVE };

    case "TRIGGER_SOS":
      return { allowed: true, nextStatus: JourneyStatus.SOS };

    case "CANCEL_SOS":
      if (currentStatus !== JourneyStatus.SOS) {
        return {
          allowed: false,
          nextStatus: currentStatus,
          reason: "SOS is not currently active.",
        };
      }
      return { allowed: true, nextStatus: JourneyStatus.ACTIVE };

    case "MARK_SAFE":
      return { allowed: true, nextStatus: JourneyStatus.COMPLETED_SAFE };

    case "END_CANCEL":
      return { allowed: true, nextStatus: JourneyStatus.CANCELLED };

    case "REVOKE_SHARE":
      return { allowed: true, nextStatus: JourneyStatus.REVOKED };
  }
}

export const STALE_LOCATION_THRESHOLD_MINUTES = 5;

export function evaluateLocationFreshness(
  capturedAt: Date | null,
  now = new Date()
): { isStale: boolean; ageMinutes: number | null; label: string } {
  if (!capturedAt) {
    return {
      isStale: true,
      ageMinutes: null,
      label: "No location ping shared yet",
    };
  }
  const ageMinutes = Math.max(0, Math.round((now.getTime() - capturedAt.getTime()) / 60000));
  const isStale = ageMinutes >= STALE_LOCATION_THRESHOLD_MINUTES;
  const label =
    ageMinutes < 1
      ? "Updated just now"
      : isStale
        ? `Stale (${ageMinutes} min ago — connectivity or background throttling may delay updates)`
        : `Updated ${ageMinutes} min ago`;
  return { isStale, ageMinutes, label };
}
