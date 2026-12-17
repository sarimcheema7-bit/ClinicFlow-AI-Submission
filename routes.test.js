// Route tests for the hosted (Vercel) entry with database calls replaced by
// in-memory fakes. They need no MongoDB binary or network, so they also run
// where mongodb-memory-server cannot download. They do not prove persistence.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import request from "supertest";
import {
  User,
  Visit,
  Doctor,
  Support,
  Feedback,
  Prescription,
} from "./db.js";
import { day } from "./domain.js";

const secret = randomUUID() + randomUUID();
Object.assign(process.env, {
  VERCEL: "1",
  DEMO: "false",
  SMTP: "mail.invalid",
  MAIL_FROM: "desk@fiction.example",
  SECRET: secret,
  HOOK_SECRET: randomUUID() + randomUUID(),
  CRON_SECRET: randomUUID() + randomUUID(),
  MONGO: "mongodb+srv://example.invalid/clinicflow_university",
  ADMIN_EMAIL: "admin@fiction.example",
  N8N: "",
  AI_KEY: "",
});
const sha = (s) => createHash("sha256").update(s).digest("hex");
const lean = (rows) => ({
  lean: async () => rows,
  sort: () => ({ lean: async () => rows }),
});
const doctors = [
  {
    id: 1,
    name: "Dr. Sara Noor",
    department: "Dermatology",
    fee: 1500,
    off: [],
  },
  { id: 2, name: "Dr. Zain Ali", department: "Cardiology", fee: 2000, off: [] },
];

let app, patient, admin, current;
const cookie = (u) =>
  "clinic=" + jwt.sign({ id: u.id, version: u.version }, secret);

test("cold start failure is retried on the next request", async (t) => {
  for (const m of [User, Visit, Doctor, Support, Feedback, Prescription])
    t.mock.method(m, "init", async () => {});
  t.mock.method(User, "exists", async () => true);
  let attempts = 0;
  t.mock.method(mongoose, "connect", async () => {
    if (++attempts === 1)
      throw Object.assign(Error("unreachable"), {
        name: "MongooseServerSelectionError",
      });
    return mongoose;
  });
  t.mock.method(mongoose, "disconnect", async () => {});
  const { default: handler } = await import("./api/index.js");
  const first = await request(handler).get("/health").expect(503);
  assert.deepEqual(first.body.issues, ["database_connection"]);
  const second = await request(handler).get("/health").expect(200);
  assert.equal(second.body.demo, false);
  assert.equal(attempts, 2);
  app = handler;
});

test("protected endpoints reject anonymous callers", async () => {
  await request(app).get("/api/v1/desk").expect(401);
  await request(app).get("/api/v1/profile").expect(401);
  await request(app).get("/api/v1/reports").expect(401);
  await request(app).post("/internal/jobs").expect(401);
  await request(app)
    .post("/internal/jobs")
    .set("Authorization", "Bearer wrong")
    .expect(401);
  await request(app).post("/internal/inbox/wrong").send({}).expect(403);
});

test("profile shows patient counts and updates the name", async (t) => {
  patient = new User({
    email: "ayesha@fiction.example",
    name: "Ayesha Test",
    role: "patient",
    hash: (await import("./db.js")).hash("old-password-1"),
  });
  current = patient;
  t.mock.method(User, "findOne", async () => current);
  t.mock.method(Visit, "find", () =>
    lean([
      { date: day(2), state: "Confirmed" },
      { date: day(-3), state: "Paid" },
      { date: day(-5), state: "Cancelled" },
    ]),
  );
  const got = await request(app)
    .get("/api/v1/profile")
    .set("Cookie", cookie(patient))
    .expect(200);
  assert.equal(got.body.email, "ayesha@fiction.example");
  assert.deepEqual(
    [got.body.visits, got.body.upcoming, got.body.completed],
    [3, 1, 1],
  );
  assert.equal(got.body.hash, undefined);

  let update;
  t.mock.method(User, "findOneAndUpdate", async (q, u) => {
    update = u;
    return new User({
      ...patient.toObject(),
      ...u.$set,
      version: patient.version + (u.$inc?.version || 0),
    });
  });
  let renamed;
  t.mock.method(Visit, "updateMany", async (q, u) => (renamed = [q, u]));
  await request(app)
    .post("/api/v1/profile")
    .set("Cookie", cookie(patient))
    .send({ name: "A" })
    .expect(400);
  const saved = await request(app)
    .post("/api/v1/profile")
    .set("Cookie", cookie(patient))
    .send({ name: "Ayesha Noor" })
    .expect(200);
  assert.equal(saved.body.name, "Ayesha Noor");
  assert.equal(update.$set.hash, undefined);
  assert.equal(update.$inc, undefined);
  assert.equal(renamed[1].$set.name, "Ayesha Noor");
});

test("password change needs the current password and rotates sessions", async (t) => {
  current = patient;
  t.mock.method(User, "findOne", async () => current);
  let update;
  t.mock.method(User, "findOneAndUpdate", async (q, u) => {
    update = u;
    return new User({ ...patient.toObject(), ...u.$set, version: 1 });
  });
  t.mock.method(Visit, "updateMany", async () => {});
  await request(app)
    .post("/api/v1/profile")
    .set("Cookie", cookie(patient))
    .send({
      name: "Ayesha Test",
      current: "wrong-password",
      password: "new-password-2",
    })
    .expect(401);
  await request(app)
    .post("/api/v1/profile")
    .set("Cookie", cookie(patient))
    .send({ name: "Ayesha Test", current: "old-password-1", password: "short" })
    .expect(400);
  const ok = await request(app)
    .post("/api/v1/profile")
    .set("Cookie", cookie(patient))
    .send({
      name: "Ayesha Test",
      current: "old-password-1",
      password: "new-password-2",
    })
    .expect(200);
  assert.deepEqual(update.$inc, { version: 1 });
  assert.match(update.$set.hash, /^[^:]+:[0-9a-f]{128}$/);
  assert.match(
    ok.headers["set-cookie"][0],
    /HttpOnly.*Secure|Secure.*HttpOnly/,
  );
});

test("reports are admin-only, validated and aggregated", async (t) => {
  admin = new User({
    email: "admin@fiction.example",
    name: "Admin",
    role: "admin",
  });
  t.mock.method(User, "findOne", async () => current);
  current = patient;
  await request(app)
    .get("/api/v1/reports")
    .set("Cookie", cookie(patient))
    .expect(403);
  current = admin;
  let query;
  t.mock.method(Visit, "find", (q) => {
    query = q;
    return lean([
      {
        date: day(-1),
        state: "Paid",
        fee: 1500,
        department: "Dermatology",
        provider: "Dr. Sara Noor",
      },
      {
        date: day(-1),
        state: "Completed",
        fee: 2000,
        department: "Cardiology",
        provider: "Dr. Zain Ali",
      },
      {
        date: day(-2),
        state: "Absent",
        fee: 2000,
        department: "Cardiology",
        provider: "Dr. Zain Ali",
      },
      {
        date: day(-2),
        state: "Cancelled",
        fee: 1500,
        department: "Dermatology",
        provider: "Dr. Sara Noor",
      },
    ]);
  });
  t.mock.method(Feedback, "find", () => ({
    sort: () => ({
      lean: async () => [
        {
          ref: "CF-1",
          provider: "Dr. Sara Noor",
          rating: 5,
          text: "Doctor bohat acha tha",
          sentiment: "positive",
          complaint: false,
          topics: ["doctor"],
        },
        {
          ref: "CF-2",
          provider: "Dr. Zain Ali",
          rating: 1,
          text: "2 ghante intezar",
          sentiment: "negative",
          complaint: true,
          topics: ["wait"],
        },
      ],
    }),
  }));
  await request(app)
    .get("/api/v1/reports?from=2026-12-10&to=2026-12-01")
    .set("Cookie", cookie(admin))
    .expect(400);
  await request(app)
    .get("/api/v1/reports?from=2024-01-01&to=2026-01-01")
    .set("Cookie", cookie(admin))
    .expect(400);
  const r = (
    await request(app)
      .get("/api/v1/reports?from=" + day(-7) + "&to=" + day())
      .set("Cookie", cookie(admin))
      .expect(200)
  ).body;
  assert.deepEqual(query.date, { $gte: day(-7), $lte: day() });
  assert.equal(r.total, 4);
  assert.equal(r.collections, 1500);
  assert.equal(r.outstanding, 2000);
  assert.equal(r.noShows, 1);
  assert.equal(r.attendance, 67);
  assert.equal(r.departments.length, 2);
  // Peak-hours grid: 7 weekdays × 18 slots; cancelled visits are left out.
  assert.equal(r.heatmap.length, 7);
  assert.equal(r.heatmap[0].length, r.slots.length);
  // Feedback summary and per-doctor ratings.
  assert.equal(r.feedback.count, 2);
  assert.equal(r.feedback.average, 3);
  assert.equal(r.feedback.complaints, 1);
  assert.equal(r.feedback.topics.wait, 1);
  assert.deepEqual(
    r.feedback.doctors.map((d) => [d.name, d.average]),
    [
      ["Dr. Sara Noor", 5],
      ["Dr. Zain Ali", 1],
    ],
  );
});

test("assistant follows up on the previous department using real records only", async (t) => {
  t.mock.method(Doctor, "find", () => lean(doctors));
  t.mock.method(Visit, "find", () => lean([]));
  const date = day(3);
  const first = (
    await request(app)
      .post("/api/v1/assistant")
      .send({ message: "dermatology" })
      .expect(200)
  ).body;
  assert.equal(first.context.department, "Dermatology");
  assert.deepEqual(
    first.choices.map((c) => c.provider),
    ["Dr. Sara Noor"],
  );
  const follow = (
    await request(app)
      .post("/api/v1/assistant")
      .send({ message: "what about " + date, context: first.context })
      .expect(200)
  ).body;
  assert.equal(follow.choices[0].provider, "Dr. Sara Noor");
  assert.equal(follow.choices[0].date, date);
  const fresh = (
    await request(app)
      .post("/api/v1/assistant")
      .send({ message: "what about " + date })
      .expect(200)
  ).body;
  assert(fresh.departments && !fresh.choices);
  const forged = (
    await request(app)
      .post("/api/v1/assistant")
      .send({
        message: "what about " + date,
        context: { department: "Neurosurgery", doctor: 99 },
      })
      .expect(200)
  ).body;
  assert(!forged.choices, "unknown context must not produce slots");
  t.mock.method(Doctor, "find", () => lean([]));
  const empty = (
    await request(app)
      .post("/api/v1/assistant")
      .send({ message: "dermatology" })
      .expect(200)
  ).body;
  assert(!empty.choices, "no doctors on file means no invented slots");
});

test("password reset codes are stored and matched only as hashes", async (t) => {
  const { mail } = await import("./automation.js");
  let sent, stored, lookup;
  t.mock.method(mail, "sendMail", async (m) => (sent = m.text));
  t.mock.method(User, "findOne", async () => patient);
  t.mock.method(User, "updateOne", async (q, u) => (stored = u.reset));
  await request(app)
    .post("/api/v1/session")
    .send({ mode: "forgot", email: patient.email })
    .expect(200);
  const code = sent.match(/[0-9a-f-]{36}/)[0];
  assert.notEqual(stored, code);
  assert.equal(stored, sha(code));
  t.mock.method(User, "findOneAndUpdate", async (q) => {
    lookup = q;
    return patient;
  });
  await request(app)
    .post("/api/v1/session")
    .send({
      mode: "reset",
      email: patient.email,
      code,
      password: "fresh-password-3",
    })
    .expect(200);
  assert.equal(lookup.reset, sha(code));
});

test("Chatwoot conversations keep follow-up context and never invent slots", async (t) => {
  const { chat } = await import("./automation.js");
  Object.assign(process.env, {
    CHAT_TOKEN: "token-for-test",
    CHAT_ACCOUNT: "7",
    CHAT_URL: "https://chat.fiction.example",
  });
  t.after(() => {
    for (const k of ["CHAT_TOKEN", "CHAT_ACCOUNT", "CHAT_URL"])
      delete process.env[k];
  });
  const store = { human: false, seen: [], context: undefined };
  t.mock.method(Support, "updateOne", async (q, u) => {
    if (u.$set?.context) store.context = u.$set.context;
    if (u.human) store.human = true;
  });
  t.mock.method(Support, "findOneAndUpdate", async (q, u) => {
    if (store.human || store.seen.includes(q.seen.$ne)) return null;
    store.seen.push(u.$addToSet.seen);
    return { ...store };
  });
  t.mock.method(Doctor, "find", () => lean(doctors));
  t.mock.method(Visit, "find", () => lean([]));
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, o) => {
    sent.push({ url, body: JSON.parse(o.body) });
    return { ok: true };
  });
  const message = (id, content) => ({
    event: "message_created",
    message_type: "incoming",
    id,
    content,
    conversation: { id: 42 },
    account: { id: 7 },
  });
  await chat(message(1, "mujhe dil ka doctor chahiye"));
  assert.equal(store.context.department, "Cardiology");
  assert.match(sent.at(-1).body.content, /Dr\. Zain Ali/);
  await chat(message(2, "what about " + day(4)));
  assert.match(sent.at(-1).body.content, /Dr\. Zain Ali/);
  assert.match(sent.at(-1).body.content, new RegExp(day(4)));
  await chat(message(2, "what about " + day(4)));
  assert.equal(sent.length, 2, "a repeated webhook is not answered twice");
  assert(sent.every((s) => s.url.includes("/accounts/7/conversations/42/")));
});

test("a failing n8n webhook defers scheduled jobs instead of failing the run", async (t) => {
  const { scheduled } = await import("./automation.js");
  const Job = mongoose.model("Job");
  process.env.N8N = "https://n8n.fiction.example";
  t.after(() => delete process.env.N8N);
  t.mock.method(Visit, "find", async () => [
    {
      ref: "CF-TEST",
      time: "09:00",
      patient: "p@fiction.example",
      provider: "Dr. Sara Noor",
    },
  ]);
  t.mock.method(Job, "findOneAndUpdate", async () => ({ done: false }));
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    return { ok: false, status: 500, json: async () => ({}) };
  });
  const warned = [];
  t.mock.method(console, "warn", (m) => warned.push(m));
  await scheduled();
  assert.deepEqual(
    calls.map((u) => u.split("/").pop()),
    ["clinic-reminder", "clinic-report"],
  );
  assert.equal(warned.length, 2);
  assert(
    warned.every((m) => /deferred: Workflow \w+ returned HTTP 500/.test(m)),
  );
});

test("Agent Bot resolution hands the conversation back to the assistant", async (t) => {
  process.env.CHAT_WEBHOOK_SECRET = randomUUID() + randomUUID();
  const calls = [];
  t.mock.method(Support, "updateOne", async (...a) => calls.push(a));
  const hook = "/internal/inbox/" + process.env.CHAT_WEBHOOK_SECRET;
  await request(app)
    .post(hook)
    .send({ event: "conversation_resolved", id: 41, status: "resolved" })
    .expect(200);
  await request(app)
    .post(hook)
    .send({ event: "conversation_status_changed", id: 42, status: "resolved" })
    .expect(200);
  await request(app)
    .post(hook)
    .send({ event: "conversation_status_changed", id: 43, status: "open" })
    .expect(200);
  assert.deepEqual(
    calls.map(([q, u]) => [q.conversation, u.human]),
    [
      [41, false],
      [42, false],
    ],
  );
  delete process.env.CHAT_WEBHOOK_SECRET;
});

// ---------- New features (Dec 2026) ----------
import { rxToken } from "./features.js";

test("pharmacy verification accepts only signed, uncancelled prescriptions", async (t) => {
  const rx = {
    _id: "p1",
    code: "AbCdEfGhIjKl",
    ref: "CF-RX01",
    name: "Maya Khan",
    provider: "Dr. Sara Noor",
    department: "Dermatology",
    createdAt: new Date(),
    items: [{ medicine: "Cetirizine 10mg", dose: "1 tablet", frequency: "Night", days: 5 }],
    advice: "Drink water",
    revoked: false,
    checks: 0,
  };
  t.mock.method(Prescription, "findOne", async () => rx);
  t.mock.method(Prescription, "updateOne", async () => {});
  // No sign-in: pharmacies use this page.
  const ok = (await request(app).get("/api/v1/verify/" + rxToken(rx)).expect(200)).body;
  assert.equal(ok.valid, true);
  assert.equal(ok.patient, "M. K.");
  assert.equal(ok.items[0].medicine, "Cetirizine 10mg");
  // Any change to the code or signature is rejected.
  const forged = rxToken(rx).slice(0, -2) + "xx";
  assert.equal((await request(app).get("/api/v1/verify/" + forged)).body.valid, false);
  rx.revoked = true;
  const cancelled = (await request(app).get("/api/v1/verify/" + rxToken(rx))).body;
  assert.equal(cancelled.valid, false);
  assert.equal(cancelled.revoked, true);
});

test("only the treating doctor can prescribe, with validated medicines", async (t) => {
  const doctor = new User({ email: "sara@fiction.example", name: "Dr. Sara Noor", role: "doctor", doctor: 1 });
  t.mock.method(User, "findOne", async () => current);
  t.mock.method(Visit, "findOne", async () => ({
    ref: "CF-RX02",
    state: "Consulting",
    doctor: 1,
    provider: "Dr. Sara Noor",
    department: "Dermatology",
    patient: "maya@fiction.example",
    name: "Maya Khan",
  }));
  let saved;
  t.mock.method(Prescription, "create", async (p) => (saved = { ...p, createdAt: new Date() }));
  current = patient;
  await request(app)
    .post("/api/v1/prescriptions")
    .set("Cookie", cookie(patient))
    .send({ ref: "CF-RX02", items: [{ medicine: "Panadol", days: 3 }] })
    .expect(403);
  current = doctor;
  await request(app)
    .post("/api/v1/prescriptions")
    .set("Cookie", cookie(doctor))
    .send({ ref: "CF-RX02", items: [{ medicine: "P", days: 0 }] })
    .expect(400);
  const r = await request(app)
    .post("/api/v1/prescriptions")
    .set("Cookie", cookie(doctor))
    .send({ ref: "CF-RX02", items: [{ medicine: "Panadol 500mg", dose: "1 tab", frequency: "3 times a day", days: 3 }], advice: "Rest" })
    .expect(200);
  assert.equal(saved.items[0].medicine, "Panadol 500mg");
  assert.equal(saved.name, "Maya Khan");
  assert.equal(r.body.token, rxToken(saved));
});

test("feedback opens after the visit and complaints create an urgent task", async (t) => {
  current = patient;
  t.mock.method(User, "findOne", async () => current);
  const visit = { ref: "CF-FB01", state: "Pending", patient: patient.email, doctor: 2, provider: "Dr. Zain Ali", department: "Cardiology", date: day(-1) };
  t.mock.method(Visit, "findOne", async () => visit);
  t.mock.method(Feedback, "exists", async () => null);
  let stored, task;
  t.mock.method(Feedback, "create", async (f) => (stored = f));
  t.mock.method(mongoose.model("Task"), "create", async (x) => (task = x));
  const send = (body) =>
    request(app).post("/api/v1/feedback/CF-FB01").set("Cookie", cookie(patient)).send(body);
  await send({ rating: 1, text: "bad" }).expect(409);
  visit.state = "Paid";
  await send({ rating: 9, text: "x" }).expect(400);
  const r = (await send({ rating: 1, text: "2 ghante intezar, staff badtameez tha" }).expect(200)).body;
  assert.equal(r.sentiment, "negative");
  assert.equal(stored.complaint, true);
  assert.equal(task.priority, "Urgent");
  assert.match(task.title, /CF-FB01/);
});

test("patients add family members and book for them", async (t) => {
  current = patient;
  t.mock.method(User, "findOne", async () => current);
  await request(app)
    .post("/api/v1/family")
    .set("Cookie", cookie(patient))
    .send({ name: "A", relation: "Cousin", born: 1990 })
    .expect(400);
  t.mock.method(User, "findOneAndUpdate", async (q, u) => {
    patient.family.push(u.$push.family);
    return patient;
  });
  await request(app)
    .post("/api/v1/family")
    .set("Cookie", cookie(patient))
    .send({ name: "Ali Test", relation: "Child", born: 2018 })
    .expect(200);
  const child = patient.family.at(-1);
  t.mock.method(Doctor, "findOne", async () => ({ id: 1, name: "Dr. Zain Ali", fee: 2000, department: "Cardiology", off: [] }));
  let booked;
  t.mock.method(Visit, "create", async (v) => (booked = { ...v }));
  const book = (member) =>
    request(app)
      .post("/api/v1/visits")
      .set("Cookie", cookie(patient))
      .send({ doctor: 1, date: day(1), time: "10:00", member });
  await book("000000000000000000000000").expect(400);
  await book(String(child._id)).expect(200);
  assert.equal(booked.name, "Ali Test");
  assert.equal(booked.patient, patient.email);
  assert.equal(booked.relation, "Child");
});
