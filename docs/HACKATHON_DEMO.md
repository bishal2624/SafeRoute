# SafeRoute Hackathon Demonstration Script

**Project:** SafeRoute — Safer Journeys, Stronger Communities (PS 01)  
**Team:** Derek.exe · Bishal Saha

## Mode Note
Choose **Live OSM Mode** (when internet connectivity to Nominatim/FOSSGIS is active) or **Demonstration Mode** (`/planner?mode=demo`) for a 100% deterministic offline walkthrough using synthetic corridors and explicitly marked synthetic reports. State clearly to judges which mode is being shown.

## 3-Minute Walkthrough
1. **The Problem (`/`):**
   - Point out why fastest-route navigation leaves pedestrians blind to poor lighting, unmapped sidewalks, and recent local hazards.
   - Highlight the honest disclaimer: SafeRoute provides decision-support estimates, never crime predictions or safety guarantees.
2. **Route Comparison & Trade-Offs (`/planner?mode=demo` or `/planner`):**
   - Select **Nighttime** departure context and **Balanced** or **Lower modeled exposure**.
   - Click **Compare Pedestrian Routes**.
   - Show the fastest path vs. the lower-exposure path side-by-side (`X min longer; fewer nearby unverified reports`).
3. **Explainable Scoring & Data Coverage:**
   - Expand **"Explain estimate & steps"** on both routes.
   - Point out how **Modeled Exposure Index** and **Data Coverage %** are kept separate—missing lighting data lowers coverage instead of inflating a fake 100% score.
   - Click segments on the map to inspect per-segment evidence popups.
4. **Community Reporting (`Reports` tab):**
   - Sign in, switch to **Reports**, click **Add Report**, drop a pin on the map, and submit a lighting/obstruction observation.
   - Show that it is immediately labeled **`Community-reported · Unverified`** and affects subsequent route comparisons.
   - Demonstrate **"Still present"** peer confirmation and (optionally) the `/moderation` audit log queue.
5. **Privacy-Conscious Journey Sharing & SOS (`Journey / SOS` tab):**
   - Click **Start Journey with Selected Route**.
   - Copy the generated `/share/<token>` link and open it in a separate incognito/guest browser window.
   - Trigger **SOS Alert** (two-step confirmation) and show the guest view update immediately with the prominent non-dispatch disclaimer.
   - Cancel SOS, click **Arrived Safely**, and click **Revoke & End** to show the shared link returns unavailable (`410`).
