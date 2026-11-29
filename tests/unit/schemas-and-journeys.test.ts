import { describe, expect, it, vi } from "vitest";
import { JourneyStatus, UserRole } from "@prisma/client";
import { logServerError } from "@/lib/api/http";
import { canEditOrDeleteReport, isModeratorRole } from "@/lib/auth/session";
import {
  canTransitionJourney,
  createJourneyShareToken,
  evaluateLocationFreshness,
  hashJourneyShareToken,
  resolveEffectiveJourneyStatus,
} from "@/lib/journeys/state-machine";
import { createReportSchema, signUpSchema } from "@/lib/validation/schemas";

describe("Input validation schemas", () => {
  it("rejects personal contact details in safety report descriptions", () => {
    const withPhone = createReportSchema.safeParse({
      category: "OTHER",
      severity: 3,
      description: "Call +91 9876543210 about the dark corner near gate.",
      lat: 18.52,
      lng: 73.85,
      occurredAt: new Date(Date.now() - 10000).toISOString(),
    });
    expect(withPhone.success).toBe(false);

    const withEmail = createReportSchema.safeParse({
      category: "OTHER",
      severity: 3,
      description: "Contact person@example.com who stood near the gate.",
      lat: 18.52,
      lng: 73.85,
      occurredAt: new Date(Date.now() - 10000).toISOString(),
    });
    expect(withEmail.success).toBe(false);
  });

  it("validates signup passwords and normalizes email", () => {
    const weak = signUpSchema.safeParse({
      displayName: "Bishal",
      email: "BISHAL@EXAMPLE.COM",
      password: "short",
    });
    expect(weak.success).toBe(false);

    const valid = signUpSchema.safeParse({
      displayName: "Bishal",
      email: "BISHAL@EXAMPLE.COM",
      password: "Password123",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe("bishal@example.com");
    }
  });
});

describe("Journey state machine & share tokens", () => {
  it("generates high-entropy share tokens and deterministic SHA-256 hashes", () => {
    const pair = createJourneyShareToken();
    expect(pair.rawToken.length).toBeGreaterThanOrEqual(32);
    expect(pair.tokenHash).toHaveLength(64);
    expect(hashJourneyShareToken(pair.rawToken)).toBe(pair.tokenHash);
    expect(pair.tokenHash).not.toBe(pair.rawToken);
  });

  it("handles SOS, check-in, safe completion, and terminal blocks properly", () => {
    expect(canTransitionJourney(JourneyStatus.ACTIVE, "TRIGGER_SOS")).toEqual({
      allowed: true,
      nextStatus: JourneyStatus.SOS,
    });
    expect(canTransitionJourney(JourneyStatus.SOS, "CHECK_IN").allowed).toBe(false);
    expect(canTransitionJourney(JourneyStatus.SOS, "CANCEL_SOS")).toEqual({
      allowed: true,
      nextStatus: JourneyStatus.ACTIVE,
    });
    expect(canTransitionJourney(JourneyStatus.COMPLETED_SAFE, "TRIGGER_SOS").allowed).toBe(false);
  });

  it("resolves overdue and expired states accurately", () => {
    const now = new Date("2026-11-29T12:00:00Z");
    const past = new Date("2026-11-29T11:30:00Z");
    const future = new Date("2026-11-29T14:00:00Z");

    expect(
      resolveEffectiveJourneyStatus(JourneyStatus.ACTIVE, past, future, null, now)
    ).toBe(JourneyStatus.OVERDUE);
    expect(
      resolveEffectiveJourneyStatus(JourneyStatus.ACTIVE, future, past, null, now)
    ).toBe(JourneyStatus.EXPIRED);
    expect(
      resolveEffectiveJourneyStatus(JourneyStatus.SOS, past, future, null, now)
    ).toBe(JourneyStatus.SOS);
  });

  it("flags stale location updates at 5+ minutes", () => {
    const now = new Date("2026-11-29T12:00:00Z");
    const fresh = evaluateLocationFreshness(new Date("2026-11-29T11:58:00Z"), now);
    const stale = evaluateLocationFreshness(new Date("2026-11-29T11:52:00Z"), now);
    const missing = evaluateLocationFreshness(null, now);

    expect(fresh.isStale).toBe(false);
    expect(stale.isStale).toBe(true);
    expect(missing.isStale).toBe(true);
  });
});

describe("Permission helpers", () => {
  it("enforces owner and moderator boundaries", () => {
    const normalUser = {
      id: "u1",
      displayName: "U1",
      email: "u1@test.local",
      role: UserRole.USER,
    };
    const modUser = {
      id: "m1",
      displayName: "M1",
      email: "m1@test.local",
      role: UserRole.MODERATOR,
    };

    expect(isModeratorRole(normalUser.role)).toBe(false);
    expect(isModeratorRole(modUser.role)).toBe(true);
    expect(canEditOrDeleteReport(normalUser, "u1")).toBe(true);
    expect(canEditOrDeleteReport(normalUser, "u2")).toBe(false);
    expect(canEditOrDeleteReport(modUser, "u2")).toBe(true);
  });
});

describe("Safe server error logging", () => {
  it("logs error name and Prisma code while redacting embedded credentials and tokens", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = Object.assign(
      new Error(
        "Failed connecting postgresql://dbuser:SuperSecretPass!@db.example.com:5432/saferoute Bearer tok_abc123"
      ),
      { name: "PrismaClientInitializationError", code: "P1001" }
    );

    logServerError("signup", err);

    expect(spy).toHaveBeenCalledTimes(1);
    const logged = String(spy.mock.calls[0]?.[0] ?? "");
    expect(logged).toContain("[SafeRoute:signup]");
    expect(logged).toContain("PrismaClientInitializationError (P1001)");
    expect(logged).not.toContain("SuperSecretPass!");
    expect(logged).not.toContain("tok_abc123");
    expect(logged).toContain("postgresql://[REDACTED]@db.example.com:5432/saferoute");

    spy.mockRestore();
  });
});
