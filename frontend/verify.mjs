// Run against isolated services and a disposable SQLite file.
import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = fileURLToPath(new URL("../", import.meta.url));
const python = join(root, ".venv/bin/python");
const temp = await mkdtemp(join(tmpdir(), "house-ui-"));
const env = {
  ...process.env,
  DATABASE_URL: "sqlite:///" + join(temp, "verify.db"),
  JWT_SECRET: randomBytes(32).toString("hex"),
  API_ORIGIN: "http://127.0.0.1:18741",
};
const processes = [];
const password = randomBytes(20).toString("hex");
const base = "http://127.0.0.1:18742";
let browser;
function service(command, args, cwd) {
  const process = spawn(command, args, { cwd, env, stdio: "ignore" });
  processes.push(process);
  return process;
}
async function ready(url, process) {
  for (let i = 0; i < 100; i++) {
    if (process.exitCode !== null)
      throw new Error("Service exited. Check ports 18741 and 18742.");
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Service unavailable at " + url);
}
try {
  await ready(
    env.API_ORIGIN + "/openapi.json",
    service(
      python,
      ["-m", "uvicorn", "backend.server:app", "--port", "18741"],
      root,
    ),
  );
  await ready(
    base,
    service(
      join(root, "frontend/node_modules/.bin/vite"),
      ["--port", "18742", "--strictPort", "--host", "127.0.0.1"],
      join(root, "frontend"),
    ),
  );
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  );
  const page = await browser.newPage({
    viewport: { width: 1200, height: 900 },
  });
  const issues = [];
  page.on("pageerror", (e) => issues.push(e.message));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const fill = (name, value) =>
    page.getByLabel(name, { exact: true }).fill(String(value));
  const click = (name) => button(name).click();
  const see = (text) => page.getByText(text, { exact: true }).first().waitFor();
  const signOut = () => click("Sign out");
  const auth = async (email, register = false) => {
    if (register) await click("Create an account");
    await fill("Email", email);
    await fill("Password", password);
    await click(register ? "Register" : "Sign in");
    await button("Sign out").waitFor();
  };
  const capture = async (name) => {
    if (process.env.SCREENSHOTS) {
      const dir = resolve(process.env.SCREENSHOTS);
      await mkdir(dir, { recursive: true });
      await page.screenshot({ path: join(dir, name + ".png"), fullPage: true });
    }
  };
  await page.goto(base);
  await capture("login");
  await auth("director@example.org", true);
  await signOut();
  execFileSync(python, ["-m", "backend.admin", "director@example.org"], {
    cwd: root,
    env,
  });
  await auth("director@example.org");
  const date = new Date();
  date.setDate(date.getDate() + 10);
  const starts = date.toISOString().slice(0, 16);
  async function create(code, name, seats) {
    await click("New event");
    for (const [field, value] of Object.entries({
      "Event code": code,
      "Event name": name,
      "Event venue": "Meridian Hall",
      "Event category": "Live music",
      "Starts at": starts,
      "Ticket price": "325.50",
      "Available seats": seats,
    }))
      await fill(field, value);
    await click("Save event");
  }
  await create("MH-01", "The Evening Quartet", 1);
  await see("The Evening Quartet");
  await create("MH-01", "Duplicate", 0);
  await see("Event code already in use");
  await click("Close");
  await create("MH-02", "Matinee rehearsal", 0);
  await see("Matinee rehearsal");
  const rehearsal = page
    .getByRole("article")
    .filter({ hasText: "Matinee rehearsal" });
  assert(
    await rehearsal.getByRole("button", { name: "Sold out" }).isDisabled(),
  );
  await rehearsal.getByRole("button", { name: "Edit", exact: true }).click();
  await fill("Event name", "Afternoon rehearsal");
  await click("Save event");
  await see("Afternoon rehearsal");
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("article")
    .filter({ hasText: "Afternoon rehearsal" })
    .getByRole("button", { name: "Delete" })
    .click();
  await see("Event deleted");
  await fill("Seats", 1);
  await click("Add seats");
  await see("₹325.50 · 2 seats available");
  await capture("admin");
  await signOut();
  await auth("guest@example.org", true);
  assert.equal(await button("New event").count(), 0);
  await fill("Name", "nothing matches");
  await click("Search");
  await see("No upcoming events match.");
  await fill("Name", "quartet");
  await click("Search");
  await see("The Evening Quartet");
  await fill("Tickets", 0);
  await click("Book");
  assert.equal(
    await page
      .getByLabel("Tickets", { exact: true })
      .evaluate((e) => e.validity.valid),
    false,
  );
  await fill("Tickets", 2);
  await capture("events");
  await click("Book");
  await see("Booking confirmed");
  await button("Sold out").waitFor();
  assert(await button("Sold out").isDisabled());
  await click("My Bookings");
  await see("2 ticket(s) · ₹651.00 total");
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await capture("bookings-mobile");
  await click("Cancel booking");
  await see("Booking #1 · cancelled");
  assert.equal(await button("Cancel booking").count(), 0);
  await click("Upcoming events");
  await see("₹325.50 · 2 seats available");
  // Keep the loaded event on screen while advancing the browser past its start.
  await page.clock.setFixedTime(new Date(date.getTime() + 86400000));
  await button("Started").waitFor();
  assert(await button("Started").isDisabled());
  assert.deepEqual(issues, []);
  console.log(
    "PASS registration, sign-in, admin CRUD, duplicate code, add seats, search, invalid quantity, sellout, booking, mobile cancellation, restored inventory",
  );
} finally {
  await browser?.close();
  for (const process of processes) process.kill();
  await rm(temp, { recursive: true, force: true });
}
