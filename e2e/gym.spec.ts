import { expect, test, type Page } from "@playwright/test";
import { bookDirect, closeDb, createSession, deleteSession, q } from "./db";

// Demo workflow: owner creates a member and enrols them in a demo plan, the member books and cancels a class,
// a full class cannot be booked, and the trainer records attendance once a class has started.
const stamp = Date.now();
const memberEmail = `e2e-member-${stamp}@example.com`;
const password = "demo12345";

async function login(page: Page, email: string, pw = "demo1234") {
  await page.goto("/en/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(pw);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/en\/(admin|account)/);
}

test.afterAll(async () => {
  const like = `e2e-%${stamp}%`;
  await q('DELETE FROM "Booking" WHERE "userId" IN (SELECT id FROM "User" WHERE email LIKE $1)', [like]);
  await q('DELETE FROM "Subscription" WHERE "userId" IN (SELECT id FROM "User" WHERE email LIKE $1)', [like]);
  await q('DELETE FROM "User" WHERE email LIKE $1', [like]);
  await q('DELETE FROM "Enquiry" WHERE email LIKE $1', [like]);
  await closeDb();
});

test("owner creates a member; the member books and cancels a class; full classes cannot be booked", async ({ page, browser }) => {
  // Owner creates the member with the Basic plan.
  const ownerCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  await login(owner, "owner@fitmanager.demo");
  await expect(owner.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await owner.goto("/en/admin/members");
  await owner.getByLabel("Name").fill(`E2E Member ${stamp}`);
  await owner.getByLabel("Email").fill(memberEmail);
  await owner.getByLabel(/^Initial password/).fill(password);
  await owner.getByLabel("Plan").selectOption({ label: "Basic" });
  await owner.getByRole("button", { name: "Create member" }).click();
  await expect(owner.getByTestId("member-row").filter({ hasText: memberEmail })).toContainText("Basic · Active");

  // Member logs in, lands on the account page and sees the membership.
  await login(page, memberEmail, password);
  await expect(page).toHaveURL(/\/en\/account/);
  await expect(page.getByText("Basic")).toBeVisible();
  await expect(page.getByText("2 classes left this week")).toBeVisible();
  await page.goto("/en/admin/members");
  await expect(page).toHaveURL(/\/en\/account/); // members cannot open staff pages

  // Book the last class on the timetable (farthest away, so cancelling is still allowed).
  await page.goto("/en/classes");
  const bookButtons = page.getByRole("button", { name: "Book", exact: true });
  await expect(bookButtons.first()).toBeVisible();
  await bookButtons.last().click();
  await expect(page).toHaveURL(/booked=1/);
  await expect(page.getByTestId("my-booking")).toHaveCount(1);
  await page.getByRole("button", { name: "Cancel booking" }).click();
  await expect(page).toHaveURL(/cancelled=1/);
  await expect(page.getByTestId("my-booking")).toHaveCount(0);

  // A full class: the Book button is gone and the timetable says "Full".
  const startsAt = new Date(Date.now() + 26 * 3_600_000);
  startsAt.setUTCMinutes(7, 0, 0);
  const fullClass = await createSession({ type: "pilates", trainer: "aya", startsAt, durationMin: 55, capacity: 1 });
  await bookDirect(fullClass, "member1@fitmanager.demo");
  await page.goto("/en/classes");
  const fullCard = page.getByTestId("class-card").filter({ hasText: "Full" });
  await expect(fullCard.first()).toBeVisible();
  await expect(fullCard.first().getByRole("button", { name: "Book" })).toHaveCount(0);
  await deleteSession(fullClass);
  await ownerCtx.close();
});

test("trainer records attendance only for own classes that have started", async ({ browser }) => {
  const startedAt = new Date(Date.now() - 20 * 60_000);
  startedAt.setUTCSeconds(0, Math.floor(Math.random() * 1000)); // unique even if a previous run was interrupted
  const started = await createSession({ type: "hiit", trainer: "nora", startsAt: startedAt, durationMin: 45, capacity: 5 });
  const member = await bookDirect(started, "member2@fitmanager.demo");

  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, "trainer@fitmanager.demo");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.goto(`/en/admin/sessions?date=${startedAt.toISOString().slice(0, 10)}`);
  const card = page.getByTestId("session-card").filter({ hasText: "HIIT" }).filter({ hasText: member.name });
  const row = card.getByTestId("booking-row").filter({ hasText: member.name });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Attended" }).click();
  await expect(row.getByTestId("booking-status")).toHaveText("Attended");
  await expect(page.getByRole("button", { name: "Cancel class" })).toHaveCount(0); // owner-only
  await page.goto("/en/admin/members");
  await expect(page).toHaveURL(/forbidden=1/);
  await ctx.close();
  await deleteSession(started);
});

test("a visitor can send a trial enquiry and the owner sees it", async ({ page, browser }) => {
  await page.goto("/en/join");
  await page.getByLabel("Your name").fill(`E2E Visitor ${stamp}`);
  await page.getByLabel("Email").fill(`e2e-visitor-${stamp}@example.com`);
  await page.getByLabel("Message (optional)").fill("Can I try a class?");
  await page.getByRole("button", { name: "Send enquiry" }).click();
  await expect(page.getByTestId("enquiry-done")).toBeVisible();
  const ctx = await browser.newContext();
  const owner = await ctx.newPage();
  await login(owner, "owner@fitmanager.demo");
  await owner.goto("/en/admin/enquiries");
  const row = owner.getByTestId("enquiry-row").filter({ hasText: `E2E Visitor ${stamp}` });
  await expect(row).toContainText("Trial");
  await row.getByRole("button", { name: "Mark handled" }).click();
  await expect(row).toContainText("Handled");
  await ctx.close();
});

test("signed-out visitors are sent to login and robots hide private pages", async ({ page }) => {
  await page.goto("/en/account");
  await expect(page).toHaveURL(/\/en\/login/);
  await page.goto("/en/admin/sessions");
  await expect(page).toHaveURL(/\/en\/login/);
  const robots = await page.request.get("/robots.txt");
  const text = await robots.text();
  expect(text).toContain("Disallow: /*/admin");
  expect(text).toContain("Disallow: /*/account");
});

test("pages exist in all three languages", async ({ page }) => {
  for (const [lang, h1] of [["en", "Train your way. Book in seconds."], ["nl", "Train op jouw manier. Boek in seconden."], ["fr", "Entraînez-vous à votre façon. Réservez en quelques secondes."]]) {
    await page.goto(`/${lang}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
  }
});
