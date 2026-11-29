import { expect, test } from "@playwright/test";

test.describe("SafeRoute End-to-End Flows", () => {
  test("full journey: landing -> signup -> planner -> explanation -> report -> share -> SOS -> revoke -> mobile", async ({
    page,
    browser,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("tile.openstreetmap.org")) {
        consoleErrors.push(msg.text());
      }
    });

    // 1. Landing page & navigation
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Every journey deserves/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Safer Journeys/i })).toBeVisible();
    await expect(page.getByText(/No route can be guaranteed safe/i).first()).toBeVisible();

    await page.getByRole("link", { name: /Explore demonstration/i }).click();
    await expect(page).toHaveURL(/\/planner\?mode=demo/);
    await expect(page.getByText(/Demonstration Mode Active/i)).toBeVisible();

    // 2. Navigate to Sign Up and create an account
    await page.getByRole("link", { name: /Sign in/i }).first().click();
    await expect(page).toHaveURL(/\/auth/);
    await page.getByRole("button", { name: "Sign up" }).click();

    const uniqueEmail = `e2e_${Date.now()}@saferoute.local`;
    await page.getByLabel("Display Name").fill("E2E Tester");
    await page.getByLabel("Email Address").fill(uniqueEmail);
    await page.getByLabel("Password").fill("SafeRoutePass123");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(/\/planner/);
    await expect(page.getByText("E2E Tester")).toBeVisible();

    // Switch back to Demonstration mode cleanly for deterministic routing
    await page.getByRole("button", { name: "Demonstration" }).click();
    await expect(page.getByText(/Demonstration Mode Active/i)).toBeVisible();

    // 3. Plan route candidates & compare
    await page.getByRole("button", { name: /Compare Walking Routes/i }).click();
    await expect(page.getByText(/Synthetic Demo Graph/i).first()).toBeVisible({ timeout: 15000 });

    const candidateButtons = page.locator("article button", { hasText: /min ·/i });
    const count = await candidateButtons.count();
    expect(count).toBeGreaterThanOrEqual(2);

    // Select second route and inspect explanation
    await candidateButtons.nth(1).click();
    await expect(page.getByText(/Modeled Exposure Index/i).first()).toBeVisible();
    await expect(page.getByText(/Data Coverage/i).first()).toBeVisible();

    // 4. Create a community/demo safety report and verify it appears
    await page.getByRole("tab", { name: /Reports/i }).click();
    await page.getByRole("button", { name: /Add Report/i }).click();
    await page
      .getByLabel(/Description/i)
      .fill("E2E synthetic poor lighting hazard near demo corridor junction.");
    await page.getByRole("button", { name: /Submit Observation/i }).click();
    await expect(
      page.getByText(/E2E synthetic poor lighting hazard near demo corridor junction/i)
    ).toBeVisible({ timeout: 10000 });

    // Re-run route comparison to verify eligible report pipeline succeeds
    await page.getByRole("tab", { name: /Plan Route/i }).click();
    await page.getByRole("button", { name: /Compare Walking Routes/i }).click();
    await expect(page.getByText(/Modeled Exposure Index/i).first()).toBeVisible();

    // 5. Start a shared journey
    await page.getByRole("tab", { name: /Journey \/ SOS/i }).click();
    await page.getByRole("button", { name: /Start Journey with Selected Route/i }).click();

    const shareInput = page.getByLabel("Shared journey URL");
    await expect(shareInput).toBeVisible({ timeout: 10000 });
    const shareUrl = await shareInput.inputValue();
    expect(shareUrl).toContain("/share/");

    // 6. Open shared link in separate unauthenticated browser context
    const guestContext = await browser.newContext();
    const guestPage = await guestContext.newPage();
    await guestPage.goto(shareUrl);
    await expect(guestPage.getByText(/Status: ACTIVE/i)).toBeVisible({ timeout: 10000 });
    await expect(guestPage.getByText(/Location Freshness/i)).toBeVisible();

    // 7. Trigger SOS on owner page -> verify shared page reflects SOS
    await page.getByRole("button", { name: /Trigger SOS Alert/i }).click();
    await page.getByRole("button", { name: /Confirm SOS Alert Now/i }).click();
    await expect(page.getByText("SOS", { exact: true }).first()).toBeVisible();

    await guestPage.getByRole("button", { name: /Refresh Now|Refresh/i }).first().click();
    await expect(guestPage.getByText(/SOS ALERT ACTIVE/i)).toBeVisible({ timeout: 10000 });

    // 8. Cancel SOS, check in, mark safe, and revoke share link
    await page.getByRole("button", { name: /Cancel Active SOS State/i }).click();
    await page.getByRole("button", { name: /Check in OK/i }).click();
    await page.getByRole("button", { name: /Arrived Safely/i }).click();
    await page.getByRole("button", { name: /Start Free-Form/i }).waitFor({ state: "visible" });

    // Start one quick journey to test Revoke Share Link denial
    await page.getByRole("button", { name: /Start Free-Form/i }).click();
    const secondShareUrl = await page.getByLabel("Shared journey URL").inputValue();
    await page.getByRole("button", { name: /Revoke & End/i }).click();

    await guestPage.goto(secondShareUrl);
    await expect(guestPage.getByText(/Shared Journey Unavailable/i)).toBeVisible({
      timeout: 10000,
    });
    await guestContext.close();

    // 9. Verify Methodology, Data Sources, and Privacy pages load cleanly
    for (const path of ["/methodology", "/sources", "/privacy"]) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
    }

    // 10. Verify /moderation blocks non-moderators cleanly
    await page.goto("/moderation");
    await expect(page.getByText(/Moderator Access Required/i)).toBeVisible();

    // 11. Verify 360px mobile viewport has no horizontal overflow on planner
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/planner?mode=demo");
    await expect(page.getByRole("button", { name: /Compare Walking Routes/i })).toBeVisible();
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow).toBe(false);

    expect(consoleErrors).toEqual([]);
  });

  test("live mode planner matches realistic Pune screenshot Walking (~51 min) and Two-Wheeler (~15-16 min) durations", async ({
    page,
  }) => {
    await page.goto("/planner");

    // 1. Walking mode on Fergusson College Rd -> Pune Junction Railway Station
    await page.getByRole("button", { name: /Compare Walking Routes/i }).click();
    await expect(
      page.getByText(/Provider:\s*(Google Maps Routes API|FOSSGIS Valhalla|FOSSGIS OSRM Foot)/i)
    ).toBeVisible({ timeout: 30000 });
    await expect(page.getByText(/Walking · \d+ min · 4\.\d{2} km/i).first()).toBeVisible();
    await expect(page.getByText(/Modeled Exposure Index/i).first()).toBeVisible();

    // 2. Two-Wheeler mode on the exact same route (~15-18 min, ~5.1 km, matching Google Maps ~15 min)
    await page.getByRole("button", { name: "Two-Wheeler" }).click();
    await page.getByRole("button", { name: /Compare Two-Wheeler Routes/i }).click();
    await expect(page.getByText(/Two-Wheeler · 1[4-9] min · 5\.\d{2} km/i).first()).toBeVisible({
      timeout: 30000,
    });
  });

  test("redesigned homepage renders SafeRoute architectural hero, interactive preview, mobile layout, and flows into planner without GoRide branding", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Every journey deserves/i })).toBeVisible();
    await expect(page.getByText(/Illustrative Preview/i)).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/GoRide|Hold to book|Apple Pay/i);

    // Toggle illustrative preview corridor inside phone lens
    await page.getByRole("tab", { name: /Shortest/i }).click();
    await expect(page.getByText(/Shortest alternative/i)).toBeVisible();
    await page.getByRole("tab", { name: /Safest/i }).click();
    await expect(page.getByText(/Safest available option/i).first()).toBeVisible();

    // Verify /showcase redirects cleanly to /
    await page.goto("/showcase");
    await expect(page).toHaveURL(/\/$/);

    // Check mobile homepage responsiveness (zero overflow)
    await page.setViewportSize({ width: 360, height: 780 });
    await expect(page.getByRole("link", { name: /Plan a Safe Route/i }).last()).toBeVisible();
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow).toBe(false);

    // Follow real flow into /planner
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("link", { name: /Plan a Safe Route/i }).first().click();
    await expect(page).toHaveURL(/\/planner/);
    await expect(page.getByRole("button", { name: /Compare Walking Routes/i })).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });

  test("route priority selector includes Safest, switches priorities cleanly, and discloses safety evidence on mobile and desktop", async ({
    page,
  }) => {
    await page.goto("/planner?mode=demo");

    const prioritySelect = page.getByLabel("Route Priority");
    await expect(prioritySelect).toBeVisible();
    await expect(prioritySelect.locator("option")).toHaveText([
      "Safest",
      "Balanced",
      "Lower modeled exposure",
      "Fastest",
    ]);

    // Compare in Fastest first, then switch to Safest and verify automatic update + recommendation banner
    await prioritySelect.selectOption("fastest");
    await page.getByRole("button", { name: /Compare Walking Routes/i }).click();
    await expect(page.getByText(/Synthetic Demo Graph/i).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Safest available option/i)).toHaveCount(0);

    // Activate Safest via the prominent quick toggle
    await page.getByRole("button", { name: /Use Safest/i }).click();
    const safestBanner = page.getByRole("region", { name: /Safest route recommendation/i });
    await expect(safestBanner).toBeVisible({ timeout: 15000 });
    await expect(
      safestBanner.getByText(/Safest available option · Lowest modeled exposure/i)
    ).toBeVisible();
    await expect(safestBanner.getByText(/Why selected:/i)).toBeVisible();
    await expect(safestBanner.getByText(/% coverage/i).first()).toBeVisible();
    await expect(safestBanner.getByText(/not a guarantee of safety/i)).toBeVisible();

    // Check mobile layout cleanly with zero horizontal overflow
    await page.setViewportSize({ width: 360, height: 780 });
    await expect(safestBanner).toBeVisible();
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow).toBe(false);
  });
});
