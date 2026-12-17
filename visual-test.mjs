import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const base = process.env.BASE || "http://localhost:14100";
if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname))
  throw Error("Local test only");
try {
  for (const width of [390, 1366]) {
    const p = await browser.newPage({ viewport: { width, height: 940 } });
    const failures = [];
    p.on("pageerror", (e) => failures.push(e.message));
    p.setDefaultTimeout(5500);
    const check = async () => {
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        await p.evaluate(() =>
          [document.documentElement.scrollWidth, innerWidth].join(" > "),
        ),
      );
    };
    await p.goto(base);
    await p.getByRole("button", { name: "Cardiology", exact: true }).waitFor();
    await p.locator(".switch-lang").click();
    await p.locator("html[dir=rtl]").waitFor();
    await check();
    await p.getByRole("button", { name: "دل", exact: true }).click();
    await p.locator(".provider").first().waitFor();
    await p.keyboard.press("Escape");
    await p.locator(".switch-lang").click();
    await p.getByRole("button", { name: "View all doctors" }).click();
    await p.getByLabel("Max fee (PKR)").fill("1");
    await p.getByText("No matches.", { exact: false }).waitFor();
    await p.getByText("Show all doctors").click();
    await p.getByLabel("Sort by").selectOption("fee");
    await p.locator(".provider").first().waitFor();
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Sign in", exact: true }).click();
    await p.getByText("Admin", { exact: true }).first().click();
    await p.locator(".forecast button").last().click();
    await check();
    assert.equal(await p.locator(".forecast button").last().getAttribute("aria-pressed"),"true");
    await p.getByRole("button",{name:"Compare staffing"}).click();
    await p.locator(".teams button").nth(3).click();
    assert.equal(await p.getByLabel("Doctors",{exact:true}).inputValue(),"4");
    await p.getByTestId("mean").waitFor();
    await check();
    if (process.env.CAPTURE)
      await p.screenshot({ path: process.env.CAPTURE + width + ".jpg" });
    await p.getByTitle("اردو / English").click();
    await check();
    assert.deepEqual(failures, []);
    console.log(
      width,
      "Urdu search, fees, planner and direction checks passed",
    );
  }
} finally {
  await browser.close();
}
