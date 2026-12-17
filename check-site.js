import assert from "node:assert/strict";
const origin = new URL(process.argv[2]);
assert(
  origin.href === origin.origin + "/" &&
    (origin.protocol === "https:" ||
      ["127.0.0.1", "localhost"].includes(origin.hostname)),
  "Expected an HTTPS deployment origin",
);
async function check(path, status, type) {
  const res = await fetch(new URL(path, origin), {
    redirect: "manual",
    signal: AbortSignal.timeout(30000),
  });
  assert.equal(res.status, status, path + " returned " + res.status);
  assert(
    res.headers.get("content-type")?.includes(type),
    path + " returned the wrong content type",
  );
  console.log("Passed", path, status);
  return res;
}
const page = await (await check("/", 200, "text/html")).text();
const script = page.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
assert(script, "Missing built client");
await check(script, 200, "javascript");
const health = await (await check("/health", 200, "application/json")).json();
assert(
  health.database && health.polling && !health.demo,
  "Check database, polling and demo configuration",
);
await check("/api/v1/desk", 401, "application/json");
const doctors = await (
  await check("/api/v1/doctors", 200, "application/json")
).json();
assert(Array.isArray(doctors));
console.log("Public provider count", doctors.length);
if (!doctors.length)
  console.warn("Add a provider in the admin directory before testing booking.");
