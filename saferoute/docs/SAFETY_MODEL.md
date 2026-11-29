# SafeRoute Explainable Safety Model

## 1. Purpose & Ethical Boundaries
SafeRoute's scoring engine (`lib/safety/scoring.ts`) computes a **deterministic, inspectable heuristic estimate** of modeled pedestrian exposure alongside an explicit **data coverage percentage**.

- It does **not** predict crime.
- It does **not** guarantee safety (`"100% safe"` is never produced or claimed).
- It does **not** use demographic profiling, protected attributes, or predictive policing.
- Absence of community reports never implies absence of risk; missing infrastructure/lighting data lowers coverage rather than yielding an optimistic score.

## 2. Inputs & Configuration (`lib/safety/weights.ts`)
- **Route Geometry:** Decoded polyline split into deterministic segments of `<= 80m`.
- **Active Reports:** `SafetyReport` rows where `status == UNVERIFIED`, `expiresAt` is null or in the future, and age `<= 60 days`.
- **Distance Threshold:** `150 meters` point-to-segment distance.
- **Confirmations:** Bounded multiplier `1 + min(confirmations, 5) * 0.12`. Peer confirmations do not mark a report as officially verified.
- **OSM Attributes (when retrieved):** `road_class`, `use` (`footway`, `sidewalk`, `pedestrian_crossing`, `alley`), `sidewalk` (`both`, `left`, `right`, `none`), and optional `lit` (`yes`, `no`, `unknown`).
- **Departure Context:** `daytime` or `nighttime`.

| Category | Base Weight | Night Multiplier | Half-Life (Hours) |
| --- | ---: | ---: | ---: |
| `POOR_LIGHTING` | 1.00 | 1.70× | 168 (7 days) |
| `UNSAFE_CROSSING` | 0.95 | 1.25× | 336 (14 days) |
| `ROAD_HAZARD` | 0.85 | 1.20× | 72 (3 days) |
| `HARASSMENT` | 1.35 | 1.35× | 168 (7 days) |
| `SUSPICIOUS_ACTIVITY` | 1.05 | 1.30× | 48 (2 days) |
| `OBSTRUCTION` | 0.80 | 1.15× | 48 (2 days) |
| `OTHER` | 0.75 | 1.10× | 120 (5 days) |

## 3. Scoring & Coverage Pseudocode
```text
for each segment s (length L_s <= 80m):
  if s has OSM edge attributes:
    base = 14
    if use in {footway, sidewalk, pedestrian, pedestrian_crossing}: base -= 4
    if sidewalk in {both, left, right}: base -= 3
    if sidewalk == none and road_class in {primary, secondary, trunk}:
      base += (nighttime ? 14 : 9)
    if use in {alley, track}:
      base += (nighttime ? 12 : 5)
  else:
    base = 34  // unknown infrastructure uncertainty baseline

  if lighting == "yes": base -= (nighttime ? 4 : 1)
  else if lighting == "no": base += (nighttime ? 18 : 4)
  else if nighttime: base += 7  // honest unknown nighttime lighting penalty

  rawPenalty = 0
  for each eligible report r with distance(r, s) <= 150m:
    freshness = 0.5 ^ (ageHours / halfLifeHours[r.category])
    distFactor = 1 - (distance / 150) * 0.7
    sevFactor = r.severity / 3
    confFactor = 1 + min(r.confirmationsCount, 5) * 0.12
    nightFactor = nighttime ? nightMultiplier[r.category] : 1.0
    rawPenalty += 18 * freshness * distFactor * sevFactor * categoryWeight[r.category] * nightFactor * confFactor

  boundedPenalty = 58 * (1 - exp(-rawPenalty / 32))
  exposure_s = clamp(0, 100, base + boundedPenalty)

routeExposureIndex = round(sum(exposure_s * L_s) / sum(L_s))
infraCoveragePct = round(100 * lengthWithOsmEdgeData / totalLength)
lightingCoveragePct = round(100 * lengthWithKnownLitTag / totalLength)
coveragePercent = round(0.65 * infraCoveragePct + 0.35 * lightingCoveragePct)
```

## 4. Tier Assignment & Coverage Gate
- If `coveragePercent < 25` and `nearbyActiveReportCount == 0` → `LIMITED_INFORMATION` (`"Limited information"`, `relativeEstimate = null`).
- Else if `exposureIndex <= 28` → `LOWER_EXPOSURE` (`"Lower modeled exposure"`).
- Else if `exposureIndex <= 52` → `MODERATE_EXPOSURE` (`"Moderate modeled exposure"`).
- Else → `ELEVATED_EXPOSURE` (`"Elevated modeled exposure"`).

## 5. Worked Synthetic Example
Consider two synthetic 200m nighttime segments:
1. **Synthetic Segment A** (`footway`, `sidewalk=both`, `lit=unknown`, 0 nearby reports):
   `base = 14 - 4 - 3 + 7 (unknown night lighting) = 14`.
   `exposureIndex = 14` (`Lower modeled exposure`), `infraCoverage = 100%`, `lightingCoverage = 0%`, `coveragePercent = 65%`.
2. **Synthetic Segment B** (`alley`, `sidewalk=none`, `lit=no`, plus 1 fresh severity-4 `POOR_LIGHTING` report 30m away with 1 confirmation):
   `base = 14 + 12 + 18 = 44`.
   `rawPenalty = 18 * 1.0 * (1 - 0.2*0.7) * (4/3) * 1.0 * 1.7 * 1.12 ≈ 39.3`.
   `boundedPenalty = 58 * (1 - exp(-39.3 / 32)) ≈ 41.0`.
   `exposureIndex = min(100, 44 + 41) = 85` (`Elevated modeled exposure`).

## 6. Automated Unit Coverage
Verified by `tests/unit/safety-model.test.ts`:
- Missing data yields `"Limited information"` and `0%` coverage.
- Reports beyond `150m` have zero influence.
- `RESOLVED`, `HIDDEN`, `REJECTED`, and expired reports are excluded.
- Time-decay reduces older reports' impact monotonically.
- Identical inputs produce identical outputs.
