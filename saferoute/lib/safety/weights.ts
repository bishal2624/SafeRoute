import { ReportCategory } from "@prisma/client";

export type DepartureContext = "daytime" | "nighttime";

export interface SafetyModelConfig {
  /** Maximum distance (meters) from a route segment for a report to influence it. */
  reportInfluenceRadiusMeters: number;
  /** Maximum report age in hours before it decays out of active scoring. */
  maxReportAgeHours: number;
  /** Minimum overall coverage percent required before showing a confident tier. */
  minCoverageThresholdPercent: number;
  /** Baseline neutral exposure when infrastructure is known and no hazards exist. */
  baselineKnownSegmentExposure: number;
  /** Baseline uncertainty exposure added when segment attributes are missing. */
  unknownDataSegmentExposure: number;
  /** Maximum confirmation boost multiplier applied to a community report. */
  maxConfirmationCount: number;
  confirmationStepBoost: number;
  /** Half-life in hours per report category for freshness decay. */
  categoryHalfLifeHours: Record<ReportCategory, number>;
  /** Base relative weight per report category. */
  categoryWeight: Record<ReportCategory, number>;
  /** Nighttime multiplier per report category. */
  nightMultiplierByCategory: Record<ReportCategory, number>;
}

export const DEFAULT_SAFETY_MODEL_CONFIG: SafetyModelConfig = {
  reportInfluenceRadiusMeters: 150,
  maxReportAgeHours: 24 * 60, // 60 days
  minCoverageThresholdPercent: 25,
  baselineKnownSegmentExposure: 14,
  unknownDataSegmentExposure: 34,
  maxConfirmationCount: 5,
  confirmationStepBoost: 0.12,
  categoryHalfLifeHours: {
    POOR_LIGHTING: 168, // 7 days
    UNSAFE_CROSSING: 336, // 14 days
    ROAD_HAZARD: 72, // 3 days
    HARASSMENT: 168, // 7 days
    SUSPICIOUS_ACTIVITY: 48, // 2 days
    OBSTRUCTION: 48, // 2 days
    OTHER: 120, // 5 days
  },
  categoryWeight: {
    POOR_LIGHTING: 1.0,
    UNSAFE_CROSSING: 0.95,
    ROAD_HAZARD: 0.85,
    HARASSMENT: 1.35,
    SUSPICIOUS_ACTIVITY: 1.05,
    OBSTRUCTION: 0.8,
    OTHER: 0.75,
  },
  nightMultiplierByCategory: {
    POOR_LIGHTING: 1.7,
    UNSAFE_CROSSING: 1.25,
    ROAD_HAZARD: 1.2,
    HARASSMENT: 1.35,
    SUSPICIOUS_ACTIVITY: 1.3,
    OBSTRUCTION: 1.15,
    OTHER: 1.1,
  },
};

export const REPORT_CATEGORY_LABELS: Record<ReportCategory, string> = {
  POOR_LIGHTING: "Poor or broken lighting",
  UNSAFE_CROSSING: "Unsafe crossing",
  ROAD_HAZARD: "Road or sidewalk hazard",
  HARASSMENT: "Harassment or threatening behavior",
  SUSPICIOUS_ACTIVITY: "Suspicious activity",
  OBSTRUCTION: "Obstruction or inaccessible path",
  OTHER: "Other safety concern",
};
