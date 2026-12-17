import { apiDocs } from "./api-docs.js";
import { operations } from "./operations.js";
import {
  features,
  publicFeatures,
  queueFor,
  tokenLabel,
  assignNumber,
  alertNear,
} from "./features.js";
import { feedbackSummary } from "./feedback.js";
import express from "express";
import { createServer } from "node:http";
import mongoose from "mongoose";
import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import { timingSafeEqual, randomUUID, createHash } from "node:crypto";
import cookies from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import {
  Visit,
  User,
  Support,
  Doctor,
  Feedback,
  seed,
  hash,
  reference,
} from "./db.js";
import { day, times, valid, checkInOpen, options, summarize } from "./domain.js";
import {
  bill,
  answer,
  mail,
  tick,
  dispatch,
  routeJob,
  scheduled,
} from "./automation.js";
const env = process.env,
  secret = env.SECRET,
  demo = env.DEMO === "true";
const hosted = env.VERCEL === "1";
const functionsMode = hosted || env.FUNCTION_TEST === "true";
const local =
  /^mongodb:\/\/(mongo|127\.0\.0\.1|localhost)(:\d+)?\/clinicflow_university(_test)?$/.test(
    env.MONGO,
  );
if (
  !secret ||
  secret.length < 32 ||
  !env.HOOK_SECRET ||
  env.HOOK_SECRET.length < 32
)
  throw Error("Configure independent application and webhook secrets");
if (hosted) {
  const uri = new URL(env.MONGO);
  if (
    demo ||
    uri.protocol !== "mongodb+srv:" ||
    uri.pathname !== "/clinicflow_university" ||
    uri.searchParams.has("tls") ||
    uri.searchParams.has("ssl")
  )
    throw Error(
      "Use the dedicated Atlas database with TLS and disable demo access",
    );
  if (
    !env.CRON_SECRET ||
    env.CRON_SECRET.length < 32 ||
    new Set([secret, env.HOOK_SECRET, env.CRON_SECRET]).size !== 3
  )
    throw Error("Set three independent secrets");
  for (const key of ["N8N", "CHAT_URL"])
    if (env[key] && new URL(env[key]).protocol !== "https:")
      throw Error("Use HTTPS integrations");
} else if (!local) throw Error("Use dedicated local MongoDB");
// Connect and seed once per process. A failed attempt is forgotten so the next
// request on a warm serverless instance retries instead of failing forever.
let ready;
export function init() {
  ready ??= mongoose
    .connect(env.MONGO, { maxPoolSize: 5, serverSelectionTimeoutMS: 8000 })
    .then(() => seed())
    .catch(async (e) => {
      ready = undefined;
      await mongoose.disconnect().catch(() => {});
      throw e;
    });
  return ready;
}
if (!hosted) await init();
const digest = (code) => createHash("sha256").update(code).digest("hex");
const verify = (u, password) =>
  Boolean(
    u?.hash &&
    typeof password === "string" &&
    timingSafeEqual(
      Buffer.from(u.hash),
      Buffer.from(hash(password, u.hash.split(":")[0])),
    ),
  );
const app = express(),
  server = hosted ? null : createServer(app),
  io = !functionsMode ? new Server(server) : null;
if (hosted) app.set("trust proxy", 1);
app.disable("x-powered-by");
export default app;
const check = (ok, message = "Permission denied", code = 403) => {
  if (!ok) throw Object.assign(Error(message), { status: code });
};
const offlineKey = (user) => createHash("sha256").update("offline:"+user.id).digest("hex");
const safe = (u) => ({
  offlineKey:offlineKey(u),
  name: u.name,
  role: u.role,
  doctor: u.doctor,
  email: u.email,
});
async function auth(token) {
  try {
    const { id, version } = jwt.verify(token, secret);
    return await User.findOne({ _id: id, version, disabled: { $ne: true } });
  } catch {
    return null;
  }
}
// Constant-time comparison for shared webhook and scheduler secrets.
const sameSecret = (given, expected) => {
  if (typeof given !== "string" || !expected) return false;
  const a = Buffer.from(given),
    b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};
const sameOrigin = (req) =>
  !req.headers.origin || new URL(req.headers.origin).host === req.headers.host;
io?.use(async (s, next) => {
  const token = s.request.headers.cookie?.match(/(?:^|; )clinic=([^;]+)/)?.[1];
  if (!sameOrigin(s.request) || !(await auth(token)))
    return next(Error("Sign in"));
  next();
});
app.use(express.json({ limit: "64kb" }), cookies(), express.static("dist"));
// Pharmacy verification links open the single-page app (Vercel rewrites this).
if (!hosted)
  app.get(/^\/verify\/[A-Za-z0-9_.-]+$/, (q, r) =>
    r.sendFile("index.html", { root: "dist" }),
  );
if (!hosted) apiDocs(app);
if (!hosted) app.use("/evaluation", express.static("docs"));
app.get("/health", (q, r) =>
  r.json({
    database: mongoose.connection.readyState === 1,
    automation: env.N8N ? "n8n" : "local",
    ai: env.AI_KEY ? "AI configured" : "Local classifier",
    widget: env.CHAT_WIDGET,
    chatUrl: env.CHAT_URL,
    polling: functionsMode,
    demo,
  }),
);
app.post("/internal/dispatch", async (q, r) => {
  check(env.HOOK_SECRET);
  try {
    await dispatch(q.body.token);
  } catch {
    check(false, "Invalid or incomplete job", 403);
  }
  r.json({ ok: true });
});
app.post("/internal/inbox/:key", async (q, r) => {
  const inboxKey = hosted ? env.CHAT_WEBHOOK_SECRET : env.HOOK_SECRET;
  check(sameSecret(q.params.key, inboxKey));
  const b = q.body;
  if (
    b.event === "message_created" &&
    b.message_type === "incoming" &&
    !b.private &&
    Number.isSafeInteger(b.id)
  ) {
    await routeJob(
      /human|agent|receptionist/i.test(b.content) ? "handoff" : "assistant",
      "chat-" + b.id,
      { body: b },
    );
  }
  if (
    // Account webhooks send conversation_status_changed; Agent Bot webhooks
    // (available on Chatwoot's free plan) send conversation_resolved.
    ((b.event === "conversation_status_changed" && b.status === "resolved") ||
      b.event === "conversation_resolved") &&
    Number.isSafeInteger(b.id)
  )
    await Support.updateOne({ conversation: b.id }, { human: false });
  r.json({ ok: true });
});
const Task = mongoose.model(
  "Task",
  new mongoose.Schema(
    {
      title: String,
      priority: String,
      state: String,
      owner: String,
      log: [String],
    },
    { timestamps: true },
  ),
);
const api = express.Router();
app.use("/api/v1", api);
api.use((q, r, next) => {
  check(sameOrigin(q) && (q.method === "GET" || q.is("application/json")));
  r.set("Cache-Control", "no-store");
  next();
});
const throttle = rateLimit({
  limit: 40,
  windowMs: 60000,
  message: { error: "Try again in a minute" },
});
api.post("/assistant", throttle, async (q, r) => {
  const c = q.body.context || {};
  const context = {
    department:
      typeof c.department === "string" ? c.department.slice(0, 50) : undefined,
    doctor: Number.isSafeInteger(c.doctor) ? c.doctor : undefined,
  };
  r.json(await answer(String(q.body.message).slice(0, 400), context));
});
api.get("/doctors", async (q, r) =>
  r.json(await Doctor.find({ disabled: { $ne: true } }).sort({ id: 1 })),
);
api.get("/slots", async (q, r) => {
  const date = String(q.query.date),
    doctor = Number(q.query.doctor),
    d = await Doctor.findOne({ id: doctor, disabled: { $ne: true } });
  check(d && /^\d{4}-\d\d-\d\d$/.test(date), "Invalid selection", 400);
  const used = await Visit.distinct("time", { doctor, date, active: true });
  r.json(
    times.filter(
      (t) => !d.off.includes(date) && !used.includes(t) && valid(date, t),
    ),
  );
});
publicFeatures(api, { check, throttle });
api.post("/session", throttle, async (q, r) => {
  const { mode, password, name } = q.body,
    email = String(q.body.email).trim().toLowerCase();
  check(
    /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]+$/.test(email) && email.length < 100,
    "Invalid email",
    400,
  );
  let u = await User.findOne({ email });
  if (mode === "forgot") {
    check(
      !hosted || (env.SMTP && env.MAIL_FROM),
      "Recovery email is not configured",
      503,
    );
    if (u) {
      const reset = randomUUID();
      await User.updateOne(
        { _id: u.id },
        { reset: digest(reset), until: new Date(Date.now() + 900000) },
      );
      await mail.sendMail({
        from: env.MAIL_FROM || "desk@clinic.test",
        to: email,
        subject: "ClinicFlow recovery",
        text: "Your 15 minute reset code: " + reset,
      });
    }
    return r.json({ ok: true });
  }
  if (mode === "demo") {
    check(demo && u && email.endsWith("@demo.test") && !u.hash);
  } else {
    check(
      typeof password === "string" &&
        password.length >= 8 &&
        password.length <= 100,
      "Use 8–100 characters",
      400,
    );
    if (mode === "register") {
      check(!hosted || email !== env.ADMIN_EMAIL?.toLowerCase());
      check(
        typeof name === "string" &&
          name.trim() &&
          name.length < 60 &&
          !email.endsWith("@demo.test"),
        "Enter a name and a non-reserved email address",
        400,
      );
      u = await User.create({
        email,
        name: name.trim(),
        hash: hash(password),
        role: "patient",
      });
    } else if (mode === "reset") {
      check(typeof q.body.code === "string" && q.body.code.length === 36);
      u = await User.findOneAndUpdate(
        { email, reset: digest(q.body.code), until: { $gt: new Date() } },
        {
          $set: { hash: hash(password) },
          $unset: { reset: 1 },
          $inc: { version: 1 },
        },
        { new: true },
      );
      check(u);
    } else check(verify(u, password), "Incorrect login", 401);
  }
  check(!u.disabled, "Archived account");
  issue(q, r, u).json(safe(u));
});
function issue(q, r, u) {
  return r.cookie(
    "clinic",
    jwt.sign({ id: u.id, version: u.version }, secret, { expiresIn: "4h" }),
    {
      httpOnly: true,
      sameSite: "strict",
      secure: hosted || q.secure,
      maxAge: 14400000,
    },
  );
}
api.use(async (q, r, next) => {
  r.set("Cache-Control","private, no-store");
  q.user = await auth(q.cookies.clinic);
  check(q.user, "Please sign in", 401);
  next();
});
api.get("/profile", async (q, r) => {
  const u = q.user;
  const visits =
    u.role === "patient"
      ? await Visit.find({ patient: u.email }, "date state").lean()
      : [];
  r.json({
    ...safe(u),
    family: u.role === "patient" ? u.family || [] : undefined,
    visits: visits.length,
    upcoming: visits.filter(
      (v) => v.date >= day() && ["Pending", "Confirmed"].includes(v.state),
    ).length,
    completed: visits.filter((v) => ["Completed", "Paid"].includes(v.state))
      .length,
  });
});
api.post("/profile", throttle, async (q, r) => {
  const u = q.user,
    name = typeof q.body.name === "string" ? q.body.name.trim() : "",
    { current, password } = q.body;
  check(
    name.length > 1 && name.length < 60,
    "Enter a name of 2–59 characters",
    400,
  );
  const change = { name };
  if (password !== undefined && password !== "") {
    check(
      typeof password === "string" &&
        password.length >= 8 &&
        password.length <= 100,
      "Use 8–100 characters",
      400,
    );
    check(verify(u, current), "Current password is incorrect", 401);
    change.hash = hash(password);
  }
  const updated = await User.findOneAndUpdate(
    { _id: u.id, version: u.version },
    { $set: change, ...(change.hash ? { $inc: { version: 1 } } : {}) },
    { new: true },
  );
  check(updated, "Account changed. Sign in again.", 409);
  if (u.role === "patient" && name !== u.name)
    await Visit.updateMany(
      { patient: u.email, state: { $in: ["Pending", "Confirmed"] } },
      { $set: { name } },
    );
  // A password change signs out other sessions; this one gets a fresh cookie.
  issue(q, r, updated).json(safe(updated));
});
api.get("/reports", async (q, r) => {
  check(q.user.role === "admin");
  const from = String(q.query.from || day(-29)),
    to = String(q.query.to || day());
  const iso = /^\d{4}-\d\d-\d\d$/;
  check(
    iso.test(from) &&
      iso.test(to) &&
      from <= to &&
      Date.parse(to) - Date.parse(from) <= 366 * 86400000,
    "Choose a range of up to one year",
    400,
  );
  const visits = await Visit.find(
    { date: { $gte: from, $lte: to } },
    "date time state fee department provider doctor",
  ).lean();
  const reviews = await Feedback.find({ date: { $gte: from, $lte: to } })
    .sort({ createdAt: -1 })
    .lean();
  const ratings = {};
  for (const f of reviews) (ratings[f.provider] ??= []).push(f.rating);
  r.json({
    from,
    to,
    ...summarize(visits),
    feedback: {
      ...feedbackSummary(reviews),
      doctors: Object.entries(ratings)
        .map(([name, list]) => ({
          name,
          count: list.length,
          average:
            Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) /
            10,
        }))
        .sort((a, b) => b.average - a.average),
      recent: reviews.slice(0, 8).map((f) => ({
        ref: f.ref,
        provider: f.provider,
        rating: f.rating,
        text: f.text,
        sentiment: f.sentiment,
        complaint: f.complaint,
        topics: f.topics,
      })),
    },
  });
});
api.post("/logout", async (q, r) => {
  await User.updateOne({ _id: q.user.id }, { $inc: { version: 1 } });
  r.clearCookie("clinic").json({ ok: true });
});
const scope = (u) =>
  u.role === "patient"
    ? { patient: u.email }
    : u.role === "doctor"
      ? { doctor: u.doctor }
      : {};
const desk = (u) => ["admin", "reception"].includes(u.role);
api.get("/desk", async (q, r) => {
  const u = q.user,
    visits = await Visit.find(scope(u)).sort({ date: 1, time: 1 }).lean();
  const active = await Visit.distinct("doctor", {
    state: { $in: ["Waiting", "Consulting"] },
  });
  const { queue } = await queueFor(active);
  const reviews = await Feedback.find(
    { ref: { $in: visits.map((v) => v.ref) } },
    "ref rating sentiment",
  ).lean();
  for (const v of visits) {
    v.queue = queue.find((a) => a.id === String(v._id));
    v.token = tokenLabel(v);
    v.feedback = reviews.find((f) => f.ref === v.ref);
    v.actions = options(u.role, v.state).filter(action =>
      action !== "Waiting" || demo || checkInOpen(v.date));
    if (!desk(u))
      v.history = v.history.map(({ state, at, note }) => ({ state, at, note }));
  }
  r.json({
    user: safe(u),
    family: u.role === "patient" ? u.family || [] : [],
    visits,
    patients: desk(u)
      ? await User.find(
          { role: "patient", disabled: { $ne: true } },
          "name email family",
        )
      : [],
    tasks: desk(u) ? await Task.find().sort({ createdAt: -1 }) : [],
    support: desk(u) ? await Support.find({ human: true }) : [],
  });
});
const audit = (state, u, note = "") => ({
  state,
  actor: u.name,
  note,
  at: new Date(),
  delivery: "Queued",
  retry: new Date(),
});
async function slot(b) {
  const d = await Doctor.findOne({
    id: Number(b.doctor),
    disabled: { $ne: true },
  });
  check(
    d &&
      typeof b.date === "string" &&
      /^\d{4}-\d\d-\d\d$/.test(b.date) &&
      valid(b.date, b.time) &&
      !d.off.includes(b.date),
    "Choose a valid future slot",
    400,
  );
  return {
    doctor: d.id,
    provider: d.name,
    fee: d.fee,
    department: d.department,
    date: b.date,
    time: b.time,
  };
}
function notify(r, v) {
  io?.emit("refresh");
  r.json(v);
}
const scanLimit = rateLimit({
  limit: 60,
  windowMs: 60000,
  message: { error: "Too many scans. Try again in a minute" },
});
operations(api, {
  check,
  desk,
  notify,
  audit,
  scope,
  demo,
  throttle: scanLimit,
  checkedIn: async (v) => {
    await assignNumber(v._id);
    await alertNear(v.doctor, routeJob);
  },
});
features(api, { check, desk, notify, scope, Task, throttle });
api.post("/visits", async (q, r) => {
  const u = q.user;
  check(u.role === "patient" || desk(u));
  const p = desk(u)
    ? await User.findOne({
        role: "patient",
        disabled: { $ne: true },
        email: String(q.body.patient),
      })
    : u;
  check(p, "Choose a patient", 400);
  const member = q.body.member
    ? p.family?.find((f) => String(f._id) === String(q.body.member))
    : null;
  check(!q.body.member || member, "Choose a family member on this account", 400);
  const info = await slot(q.body);
  const v = await Visit.create({
    ...info,
    ref: reference(),
    patient: p.email,
    name: member ? member.name : p.name,
    ...(member
      ? { member: String(member._id), relation: member.relation }
      : {}),
    state: "Pending",
    active: true,
    history: [audit("Pending", u, info.date + " " + info.time)],
  });
  notify(r, { ref: v.ref });
});
api.post("/visits/:ref", async (q, r) => {
  const { state, revision, note } = q.body,
    u = q.user;
  if(q.body.offlineOwner!==undefined)check(q.body.offlineOwner===offlineKey(u),"Sign in with the original account",401);
  const v = await Visit.findOne({ ref: q.params.ref, ...scope(u) });
  check(v);
  check(options(u.role, v.state).includes(state), "Action unavailable", 409);
  if (state === "Waiting")
    check(demo || checkInOpen(v.date), "Check in on the visit date in Pakistan time", 409);
  if (state === "Rejected")
    check(typeof note === "string" && note.trim(), "Reason required", 400);
  const change =
    state === "Rescheduled" ? await slot({ ...q.body, doctor: v.doctor }) : {};
  const patch = {
    ...change,
    state: state === "Rescheduled" ? "Pending" : state,
    active: !["Cancelled", "Rejected", "Absent"].includes(state),
  };
  if (state === "Waiting") patch.queued = new Date();
  const updated = await Visit.findOneAndUpdate(
    { _id: v.id, state: v.state, revision: Number(revision) },
    {
      $set: patch,
      $inc: { revision: 1 },
      $push: {
        history: audit(
          state,
          u,
          change.date
            ? change.date + " " + change.time
            : String(note || "").slice(0, 200),
        ),
      },
    },
  );
  check(updated, "Visit changed. Refresh and retry.", 409);
  if (state === "Waiting") await assignNumber(v._id);
  if (["Waiting", "Consulting", "Completed", "Cancelled"].includes(state))
    await alertNear(v.doctor, routeJob);
  notify(r, { ok: true });
});
api.get("/invoice/:ref", async (q, r) => {
  const v = await Visit.findOne({
    ...scope(q.user),
    ref: q.params.ref,
    state: { $in: ["Completed", "Paid"] },
  });
  check(v && q.user.role !== "doctor");
  r.attachment(v.ref + ".pdf");
  bill(v).pipe(r);
});
api.post("/tasks", async (q, r) => {
  check(desk(q.user));
  const { title, priority } = q.body;
  check(
    typeof title === "string" &&
      title.trim() &&
      title.length <= 120 &&
      ["Routine", "Urgent"].includes(priority),
    "Invalid task",
    400,
  );
  await Task.create({
    title,
    priority,
    state: "Open",
    log: ["Opened by " + q.user.name + " " + new Date().toISOString()],
  });
  notify(r, { ok: true });
});
api.post("/tasks/:id", async (q, r) => {
  check(desk(q.user));
  const { state } = q.body;
  check(["Assigned", "Resolved"].includes(state));
  const task = await Task.findOneAndUpdate(
    {
      _id: q.params.id,
      state: state === "Assigned" ? "Open" : "Assigned",
      ...(state === "Resolved" && q.user.role !== "admin"
        ? { owner: q.user.email }
        : {}),
    },
    {
      $set: { state, ...(state === "Assigned" ? { owner: q.user.email } : {}) },
      $push: {
        log: state + " by " + q.user.name + " " + new Date().toISOString(),
      },
    },
  );
  check(task, "Task has changed or belongs to another staff member", 409);
  notify(r, { ok: true });
});
api.post("/schedule", async (q, r) => {
  const id = Number(q.body.id),
    date = String(q.body.date);
  check(q.user.role === "admin" || q.user.doctor === id);
  check(
    /^\d{4}-\d\d-\d\d$/.test(date) && date >= day() && date <= day(30),
    "Choose next 30 days",
    400,
  );
  check(
    !(await Visit.exists({ doctor: id, date, active: true })),
    "Move existing visits first",
    409,
  );
  await Doctor.updateOne(
    { id },
    q.body.open ? { $pull: { off: date } } : { $addToSet: { off: date } },
  );
  notify(r, { ok: true });
});
api.post("/retry", async (q, r) => {
  check(q.user.role === "admin");
  await Visit.updateOne(
    { history: { $elemMatch: { _id: String(q.body.id), delivery: "Failed" } } },
    {
      $set: {
        "history.$.delivery": "Queued",
        "history.$.attempts": 0,
        "history.$.retry": new Date(),
      },
    },
  );
  notify(r, { ok: true });
});
api.use((q, r) => r.status(404).json({ error: "Not found" }));
app.post("/internal/jobs", async (q, r) => {
  if (
    !env.CRON_SECRET ||
    !sameSecret(q.headers.authorization, "Bearer " + env.CRON_SECRET)
  )
    return r.status(401).json({ error: "Unauthorized" });
  if (hosted && (!env.SMTP || !env.MAIL_FROM))
    return r.status(503).json({ error: "Configure mail delivery" });
  await processQueue();
  await scheduled();
  r.json({ ok: true });
});
app.use((err, q, r, next) => {
  // Log unexpected failures (message only, never request bodies or secrets).
  if (!err.status && err.code !== 11000)
    console.error(
      q.method +
        " " +
        q.path.split("/").slice(0, 3).join("/") +
        ": " +
        err.message,
    );
  r.status(err.code === 11000 ? 409 : err.status || 500).json({
    error:
      err.code === 11000
        ? "Already reserved or registered. Choose another option."
        : err.status
          ? err.message
          : "Service unavailable",
  });
});
if (!functionsMode)
  setInterval(
    () => scheduled().catch(() => console.warn("Scheduled job deferred")),
    60000,
  );
let busy = false;
async function processQueue() {
  if (busy) return;
  busy = true;
  try {
    await Visit.updateMany(
      {
        history: {
          $elemMatch: { delivery: "Sending", retry: { $lt: new Date() } },
        },
      },
      { $set: { "history.$[h].delivery": "Queued" } },
      {
        arrayFilters: [
          { "h.delivery": "Sending", "h.retry": { $lt: new Date() } },
        ],
      },
    );
    // Bound both batch size and time spent starting new webhook requests.
    const cap = Number(env.DELIVERY_BATCH_SIZE || 1);
    const limit = Number.isInteger(cap) && cap > 0 ? Math.min(cap, 10) : 1;
    const deadline = Date.now() + 20000;
    for (let i = 0; i < limit && Date.now() < deadline; i++) {
      if (!(await tick())) break;
    }
  } catch (e) {
    throw Error("Delivery deferred: " + e.message);
  } finally {
    busy = false;
  }
}
if (!functionsMode)
  setInterval(
    () => processQueue().catch(() => console.warn("Delivery deferred")),
    1000,
  );
server?.listen(env.PORT || 4100, env.HOST || "0.0.0.0", () =>
  console.log("ClinicFlow ready"),
);
