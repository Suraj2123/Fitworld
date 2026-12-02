const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const base = "http://127.0.0.1:5057";
  async function write(path, data, method = "POST") {
    const session = await (await context.request.get(base + "/api/session")).json();
    const r = await context.request.fetch(base + "/api/" + path, {
      method,
      data,
      headers: { "X-CSRF-Token": session.csrf_token },
    });
    assert(r.ok(), await r.text());
  }
  await write("register", {
    display_name: "Home Demo",
    email: `demo${Date.now()}@example.com`,
    password: "test-only-long-password",
  });
  await write(
    "onboarding/profile",
    {
      age: 25,
      weight: 70,
      unit_system: "metric",
      experience_level: "beginner",
      current_workouts_per_week: 0,
    },
    "PUT",
  );
  await write(
    "onboarding/preferences",
    {
      primary_goal: "build_strength",
      training_location: "home",
      target_days_per_week: 3,
      session_minutes: 30,
    },
    "PUT",
  );
  await write("onboarding/complete", {});
  await page.goto(base + "/workouts");
  await page.waitForSelector("#log-workout option", { state: "attached" });
  await page.locator("#open-create-exercise").click();
  await page.locator("#exercise-name").fill("Integration exercise");
  await page.locator("#exercise-description").fill("Controlled test movement");
  await page.locator("#exercise-muscle-group").fill("Legs");
  await page.locator("#exercise-equipment").fill("Bodyweight");
  await page.locator('#create-exercise-form [type="submit"]').click();
  await page.waitForSelector("#create-exercise-dialog", { state: "hidden" });
  await page.waitForFunction(
    () => !document.querySelector("#create-exercise-form").getAttribute("aria-busy"),
  );
  for (const name of ["Integration workout one", "Integration workout two"]) {
    await page.locator("#open-create-workout").click();
    await page.locator("#workout-name").fill(name);
    await page.locator("#workout-description").fill("Integration regression workout");
    await page.locator("#workout-intensity").fill("4");
    await page.locator("#workout-minutes").fill("30");
    await page.locator("#add-exercise-row").click();
    await page
      .getByLabel("Exercise", { exact: true })
      .selectOption({ label: "Integration exercise" });
    assert.equal(await page.getByLabel("Sets", { exact: true }).inputValue(), "1");
    await page.getByLabel("Reps", { exact: true }).fill("10");
    if (name.endsWith("one")) {
      await page.route("**/api/workouts/custom", (route) =>
        route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "Temporary failure" }),
        }),
      );
      await page.locator('#create-workout-form [type="submit"]').click();
      await page.locator("#create-workout-form .form-error:not([hidden])").waitFor();
      assert.equal(await page.locator("#workout-name").inputValue(), name);
      assert.equal(await page.getByLabel("Reps", { exact: true }).inputValue(), "10");
      await page.unroute("**/api/workouts/custom");
    }
    await page.locator('#create-workout-form [type="submit"]').click();
    await page.waitForSelector("#create-workout-dialog", { state: "hidden" });
    await page.waitForFunction(
      (name) =>
        [...document.querySelectorAll("#log-workout option")].some((o) => o.textContent === name),
      name,
    );
  }
  let writes = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/activity/workouts")) writes++;
  });
  await page.evaluate(() => {
    window.logResets = 0;
    document.querySelector("#workout-log-form").addEventListener("reset", () => window.logResets++);
  });
  await page.locator("#open-workout-log").focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => window.logResets), 1);
  await page.locator("#log-workout").selectOption({ label: "Integration workout two" });
  await page.locator("#performed-on").fill("2026-01-05");
  await page.locator("#log-minutes").fill("30");
  await page.locator(".exercise-details summary").click();
  await page.locator('#exercise-fields [data-field="reps"]').fill("8");
  await page.locator('#workout-log-form [type="submit"]').click();
  await page.waitForSelector("#workout-log-dialog", { state: "hidden" });
  assert.equal(writes, 1);
  await page.goto(base + "/home?date=2026-01-05");
  await page.waitForSelector("#today-stats:not([aria-busy])");
  assert.match(await page.locator("#today-workouts").innerText(), /Integration workout two/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/workouts");
  await page.waitForSelector("#log-workout option", { state: "attached" });
  await page.locator("#open-create-workout").click();
  await page.locator("#add-exercise-row").click();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert(
    await page
      .locator("#create-workout-dialog")
      .evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth),
  );
  assert.deepEqual(errors, []);
  await browser.close();
  console.log(
    "PASS custom workout creation, repeated refresh, failed-save recovery, logging, Home visibility, and mobile layout",
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
