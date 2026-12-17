// Keep readiness observable even when the application module cannot start.
let startup;
function configuration() {
  const env = process.env;
  const issues = [];
  if (!env.MONGO && env.MONGODB_URI) env.MONGO = env.MONGODB_URI;
  if (!env.MONGO) issues.push("database");
  if (!env.SECRET || env.SECRET.length < 32) issues.push("session");
  if (!env.HOOK_SECRET || env.HOOK_SECRET.length < 32) issues.push("webhook");
  if (!env.CRON_SECRET || env.CRON_SECRET.length < 32) issues.push("scheduler");
  if (!env.ADMIN_EMAIL) issues.push("administrator");
  if (env.DEMO === "true") issues.push("unsafe_mode");
  return issues;
}
function unavailable(req, res, issues) {
  const health = req.url.split("?")[0] === "/health";
  res.writeHead(503, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Retry-After": "30",
  });
  res.end(
    JSON.stringify({
      error:
        "Online appointments are temporarily unavailable. Please try again later.",
      ...(health ? { database: false, issues } : {}),
    }),
  );
}
export default async function handler(req, res) {
  const issues = configuration();
  if (issues.length) return unavailable(req, res, issues);
  let app;
  try {
    startup ??= import("../server.js");
    const mod = await startup;
    await mod.init();
    app = mod.default;
  } catch (e) {
    const category =
      e.name?.startsWith("Mongo") || e.name?.startsWith("Mongoose")
        ? "database_connection"
        : e.message?.includes("Atlas") || e.code === "ERR_INVALID_URL"
          ? "database_address"
          : e.message?.includes("admin") || e.message?.includes("ADMIN_EMAIL")
            ? "administrator_setup"
            : e.message?.includes("secret")
              ? "signing_configuration"
              : "startup";
    console.error("ClinicFlow initialization failed", category);
    return unavailable(req, res, [category]);
  }
  return app(req, res);
}
