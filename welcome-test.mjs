import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { day } from "./domain.js";
const base = process.env.BASE || "http://localhost:14100";
assert(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  for (const width of [1366, 390]) {
    const p = await browser.newPage({ viewport: { width, height: 870 } });
    p.setDefaultTimeout(5500);
    await p.goto(base);
    await p.locator(".clinicCard .soft").first().waitFor();
    if (process.env.CAPTURE)
      await p.screenshot({
        path: process.env.CAPTURE + width + ".jpg",
        fullPage: true,
      });
    for (let i = 0; i < 2; i++) {
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await p.locator(".switch-lang").click();
    }
    await p.locator(".dateRow button").nth(3).click();
    const first = p.locator(".clinicCard").first();
    await first.locator(".moreTimes").click();
    assert((await first.locator(".soft").count()) > 4);
    const slot = first.locator(".soft").nth(4),
      time = await slot.innerText();
    await slot.click();
    await p.getByText("Patient", { exact: true }).first().click();
    await p.locator(".slots button:not(.soft)").waitFor();
    assert.equal(await p.locator(".slots button:not(.soft)").innerText(), time);
    assert.equal(
      await p.locator("input[type=date]:visible").last().inputValue(),
      day(3),
    );
    console.log(width, "direct booking passed");
  }
} finally {
  await browser.close();
}
