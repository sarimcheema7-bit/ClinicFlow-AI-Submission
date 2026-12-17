import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { day } from "./domain.js";
test("Vercel entry, isolated bootstrap, secure sessions, staff setup and booking", async (t) => {
  const db = await MongoMemoryServer.create();
  t.after(async () => {
    await mongoose.disconnect();
    await db.stop();
  });
  const password = randomUUID(),
    email = "admin@fiction.example";
  Object.assign(process.env, {
    VERCEL: "1",
    SMTP: "mail.invalid",
    MAIL_FROM: "desk@fiction.example",
    DEMO: "false",
    SECRET: randomUUID(),
    HOOK_SECRET: randomUUID(),
    CRON_SECRET: randomUUID(),
    MONGO: "mongodb+srv://example.invalid/clinicflow_university",
    ADMIN_EMAIL: email,
    BOOTSTRAP_PASSWORD: password,
    N8N: "",
    AI_KEY: "",
  });
  const connect = mongoose.connect.bind(mongoose);
  t.mock.method(mongoose, "connect", (_, opts) =>
    connect(db.getUri("clinicflow_university_test"), opts),
  );
  const { default: app } = await import("./api/index.js");
  const client = request(app);
  const health = (await client.get("/health").expect(200)).body;
  assert.equal(health.polling, true);
  assert.equal(health.demo, false);
  await client.post("/internal/jobs").expect(401);
  const { mail } = await import("./automation.js");
  const sent = [];
  t.mock.method(mail, "sendMail", async (data) => sent.push(data.subject));
  const session = "/api/v1/session",
    dir = "/api/v1/directory";
  await client
    .post(session)
    .send({ mode: "demo", email: "admin@demo.test" })
    .expect(403);
  const admin = await client
    .post(session)
    .send({ email, password, mode: "login" })
    .expect(200);
  const cookie = admin.headers["set-cookie"][0];
  assert.match(cookie, /Secure/);
  assert.match(cookie, /HttpOnly/);
  const auth = cookie.split(";")[0];
  await Promise.all(
    [1, 2].map((i) =>
      client
        .post(dir)
        .set("Cookie", auth)
        .send({
          name: "Doctor " + i,
          role: "doctor",
          password,
          email: "d" + i + "@fiction.example",
          department: "General care",
          fee: 1200,
          disabled: false,
        })
        .expect(200),
    ),
  );
  const doctors = (await client.get("/api/v1/doctors")).body;
  assert.deepEqual(
    doctors.map((x) => x.id),
    [0, 1],
  );
  const patient = await client
    .post(session)
    .send({
      mode: "register",
      name: "Test Patient",
      email: "patient@fiction.example",
      password,
    })
    .expect(200);
  const pc = patient.headers["set-cookie"][0].split(";")[0];
  await client.get(dir).set("Cookie", pc).expect(403);
  const result = await client
    .post("/api/v1/visits")
    .set("Cookie", pc)
    .send({ doctor: 0, date: day(6), time: "10:30" })
    .expect(200);
  const second = await client.post("/api/v1/visits").set("Cookie", pc)
    .send({ doctor: 0, date: day(5), time: "11:00" }).expect(200);
  process.env.DELIVERY_BATCH_SIZE = "2";
  await client
    .post("/internal/jobs")
    .set("Authorization", "Bearer " + process.env.CRON_SECRET)
    .expect(200);
  delete process.env.DELIVERY_BATCH_SIZE;
  for (const booking of [result, second])
    assert.equal(sent.filter((s) => s.includes(booking.body.ref)).length, 1);
  const count = sent.length;
  await client.post("/internal/jobs").set("Authorization", "Bearer " + process.env.CRON_SECRET).expect(200);
  assert.equal(sent.length, count);

  const endpoint = "/api/v1/visits/" + result.body.ref;
  await client.post(endpoint).set("Cookie",auth).send({state:"Confirmed",revision:0}).expect(200);
  const desk = await client.get("/api/v1/desk").set("Cookie",auth).expect(200);
  assert.match(desk.headers["cache-control"],/no-store/);
  assert(!desk.body.visits.find(v=>v.ref===result.body.ref).actions.includes("Waiting"));
  await client.post(endpoint).set("Cookie",auth).send({state:"Waiting",revision:1}).expect(409);
  Object.assign(process.env, {
    N8N: "https://workflow.invalid",
    CHAT_TOKEN: randomUUID(),
    CHAT_URL: "https://chat.invalid",
    CHAT_WEBHOOK_SECRET: randomUUID(),
    CHAT_ACCOUNT: "1",
  });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(url);
    if (url.startsWith("https://workflow.invalid/webhook/clinic-")) {
      const callback = await client
        .post("/internal/dispatch")
        .send(JSON.parse(options.body))
        .expect(200);
      return Response.json(callback.body);
    }
    assert(
      url.startsWith(
        "https://chat.invalid/api/v1/accounts/1/conversations/17/",
      ),
    );
    return Response.json({ ok: true });
  });
  const hook = "/internal/inbox/" + process.env.CHAT_WEBHOOK_SECRET;
  const incoming = {
    event: "message_created",
    message_type: "incoming",
    account: { id: 1 },
    conversation: { id: 17 },
    id: 42,
    content: "human",
  };
  await client
    .post("/internal/inbox/" + process.env.HOOK_SECRET)
    .send(incoming)
    .expect(403);
  await client.post(hook).send(incoming).expect(200);
  await client.post(hook).send(incoming).expect(200);
  assert.deepEqual(
    calls.map((x) => x.split("/").at(-1)),
    ["clinic-handoff", "toggle_status", "messages"],
  );
});

test("Missing database blocks personal data and shows only safe readiness information", async (t) => {
  const original = process.env.MONGO,
    alias = process.env.MONGODB_URI;
  delete process.env.MONGO;
  delete process.env.MONGODB_URI;
  t.after(() => {
    if (original) process.env.MONGO = original;
    if (alias) process.env.MONGODB_URI = alias;
  });
  const { default: app } = await import("./api/index.js");
  const health = await request(app).get("/health").expect(503);
  assert(health.body.issues.includes("database"));
  const desk = await request(app).get("/api/v1/desk").expect(503);
  assert.deepEqual(Object.keys(desk.body), ["error"]);
});
test("Local front desk avoids invented appointment slots", async () => {
  const { guidance } = await import("./guidance.js");
  assert.match((await guidance("Opening hours")).answer, /9 am/);
  assert((await guidance("اوقات")).ur);
  assert.equal((await guidance("Dermatology")).choices, undefined);
});
