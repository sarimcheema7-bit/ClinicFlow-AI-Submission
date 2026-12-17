import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const base = process.env.BASE || "http://localhost:14100";
  async function open(role, width) {
    const p = await browser.newPage({ viewport: { width, height: 860 } });
    p.setDefaultTimeout(12000);
    p.on("pageerror", (e) => console.log(e.message));
    await p.goto(base);
    await p.getByRole("button", { name: "Sign in", exact: true }).click();
    await p.getByText(role, { exact: true }).first().click();
    await p.getByText(/^(Live|Polling)$/).waitFor();
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    return p;
  }
  const p = await open("Patient", 390),
    r = await open("Reception", 1366),
    d = await open("Doctor", 1280),
    a = await open("Admin", 1280);
  const saved = tab=>tab.evaluate(()=>JSON.parse(sessionStorage.getItem("clinicflow-desk")));
  assert.equal(await saved(p),null);
  const snapshot=await saved(r);
  assert.deepEqual(snapshot.patients,[]);
  assert(snapshot.visits.every(v=>!v.patient && v.name===v.ref && !v.history.length));
  const click = (p, name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click(p, "Assistant");
  await p.locator("input[name=question]").fill("Dr Sara tomorrow");
  await click(p, "Ask the desk");
  await p.locator("article .actions button").first().click();
  await p.locator(".slots button:not(.soft)").waitFor();
  await click(p, "Review");
  const response = p.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/visits") && r.request().method() === "POST",
  );
  await click(p, "Confirm request");
  const { ref: created } = await (await response).json();
  assert(created);
  await p.locator(".detail label").filter({ hasText: created }).waitFor();
  await p.locator(".detail .step").first().waitFor();
  const ref = (await p.locator(".detail label").innerText()).split("/ ")[1];
  console.log(ref);
  for (const tab of [r, d, a]) await tab.locator(".tools input").fill(ref);
  for (const [tab, label, status] of [
    [r, "Approve", "Confirmed"],
    [r, "Check in", "Waiting"],
    [d, "Start consultation", "Consulting"],
    [d, "Complete visit", "Completed"],
    [a, "Record cash", "Paid"],
  ]) {
    if (label === "Check in") {
      await p.locator(".pass summary").click();
      const image = await p.locator(".pass img").getAttribute("src");
      const png = await (await p.request.get(new URL(image, base).href)).body();
      const upload = {
        name: "checkin.png",
        mimeType: "image/png",
        buffer: png,
      };
      await click(r, "Scanner");
      await r.locator("input[type=file]").setInputFiles(upload);
      await click(r, "Confirm check-in");
      await r.getByRole("heading",{name:"Scan a check-in pass"}).waitFor({state:"hidden"});
      await p
        .locator(".step b")
        .getByText("Waiting", { exact: true })
        .waitFor();
      await click(r, "Scanner");
      await r.locator("input[type=file]").setInputFiles(upload);
      await r.getByText(/already used pass/).waitFor();
      await click(r, "Board");
      const { visits } = await (
        await p.request.get(base + "/api/v1/desk")
      ).json();
      const assigned = visits.find((v) => v.ref === ref).token;
      assert.match(assigned, /^T-[0-9]+$/);
      await r
        .getByRole("heading", { name: assigned, exact: true })
        .first()
        .waitFor();
      assert(
        !(await r.locator("main section").first().innerText()).includes(
          "Maya Khan",
        ),
      );
      console.log("QR, replay denial and token board OK");
      continue;
    }
    await click(tab, label);
    await click(tab, "Confirm");
    await p.locator(".step b").getByText(status, { exact: true }).waitFor();
    console.log(status);
  }
  const download = p.waitForEvent("download");
  await p.getByText("Download invoice").click();
  assert.equal((await download).suggestedFilename(), ref + ".pdf");
  console.log("PDF OK");
  await click(p, "Passport");
  await p
    .locator(".record")
    .filter({ hasText: ref })
    .getByText("Details")
    .click();
  await p.locator(".detail label").filter({ hasText: ref }).waitFor();
  await a.keyboard.press("Control+k");
  await a.locator(".lookup input").fill(ref);
  await a.locator(".lookup input").press("Enter");
  await a.locator(".detail label").filter({ hasText: ref }).waitFor();
  await click(a, "Queue planning");
  await a.getByText("Clinic flow simulator").waitFor();
  await a.getByLabel("New arrivals").fill("6");
  await a.getByLabel("Minutes between arrivals").fill("0");
  await a.getByLabel("Doctors", { exact: true }).fill("1");
  const mean = () => a.getByTestId("mean").innerText().then(parseFloat);
  const before = await mean();
  await a.getByLabel("Doctors", { exact: true }).fill("3");
  assert((await mean()) < before);
  const csv = a.waitForEvent("download");
  await click(a, "Export CSV");
  assert.equal((await csv).suggestedFilename(), "clinicflow-queue-plan.csv");
  console.log("Family passport, search, staffing and CSV OK");
  await click(r, "Tasks");
  await r.locator("input[name=title]").fill("Review " + ref);
  await click(r, "Add task");
  await click(r, "Assign to me");
  await click(r, "Resolve");
  await r
    .getByText(/Resolved by/)
    .first()
    .waitFor();
  console.log("Lab and task board OK");
} finally {
  await browser.close();
}
