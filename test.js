import test from "node:test";
import assert from "node:assert/strict";
import { day, options, valid, projectQueue } from "./domain.js";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { io } from "socket.io-client";
test("patient cannot confirm or collect money", () => {
  assert.deepEqual(options("patient", "Completed"), []);
  assert(!options("patient", "Pending").includes("Confirmed"));
});
test("break and past dates excluded", () => {
  assert(!valid(day(1), "13:00"));
  assert(!valid(day(-1), "09:00"));
});
test("queue includes remaining consultation time", () => {
  assert.equal(
    projectQueue([{ state: "Consulting", history: [{ at: 0 }] }, {}], 600000)[1]
      .minutes,
    20,
  );
});
test("isolated four-role rehearsal", async (t) => {
  const db = await MongoMemoryServer.create();
  const url = "http://127.0.0.1:14781";
  const server = spawn(process.execPath, ["server.js"], {
    env: {
      ...process.env,
      DEMO: "true",
      MONGO: db.getUri("clinicflow_university_test"),
      PORT: "14781",
      SECRET: randomUUID(),
      HOOK_SECRET: randomUUID(),
      SMTP_PORT: "1",
      N8N: "",
    },
    stdio: "inherit",
  });
  t.after(async () => {
    server.kill();
    await db.stop();
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(url + "/health").catch(() => null)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const spec = await request(url).get("/openapi.json").expect(200);
  assert(spec.body.paths["/scan"].post);
  assert.equal((await request(url).get("/postman.json")).body.item.length, 17);
  await request(url).get("/api-docs/").expect(200);
  const login = async (email) => {
    const a = request.agent(url),
      res = await a
        .post("/api/v1/session")
        .send({ email: email + "@demo.test", mode: "demo" })
        .expect(200);
    a.cookie = res.headers["set-cookie"][0].split(";")[0];
    return a;
  };
  const [p, b, r, d, admin] = await Promise.all(
    ["patient0", "patient1", "reception", "doctor0", "admin"].map(login),
  );
  const socket = io(url, { extraHeaders: { Cookie: p.cookie } });
  t.after(() => socket.close());
  await new Promise((resolve, reject) =>
    socket.once("connect", resolve).once("connect_error", reject),
  );
  const path = "/api/v1/visits",
    slot = { date: day(11), time: "11:30", doctor: 0 };
  const signal = new Promise((resolve) => socket.once("refresh", resolve));
  const results = await Promise.all([p, b].map((a) => a.post(path).send(slot)));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  await signal;
  const ref = results.find((r) => r.status === 200).body.ref;
  const change = (a, state, revision) =>
    a.post(path + "/" + ref).send({ state, revision });
  await change(p, "Confirmed", 0).expect(results[0].status === 200 ? 409 : 403);
  await request(url).get("/api/v1/desk").expect(401);
  await request(url)
    .post("/internal/dispatch")
    .send({ token: "bogus" })
    .expect(403);
  const account = request.agent(url);
  await account
    .post("/api/v1/session")
    .send({
      mode: "register",
      email: "test@fiction.example",
      name: "Test Student",
      password: "academic-demo",
      role: "admin",
    })
    .expect(200);
  assert.equal((await account.get("/api/v1/desk")).body.user.role, "patient");
  const extra = await account
    .post(path)
    .send({ ...slot, date: day(12) })
    .expect(200);
  const url2 = path + "/" + extra.body.ref;
  await account
    .post(url2)
    .send({ state: "Rescheduled", time: "12:00", date: day(13), revision: 0 })
    .expect(200);
  await account
    .post(url2)
    .send({ state: "Cancelled", revision: 0 })
    .expect(409);
  await account
    .post(url2)
    .send({ state: "Cancelled", revision: 1 })
    .expect(200);
  await account.post("/api/v1/logout").send({}).expect(200);
  await account.get("/api/v1/desk").expect(401);
  await change(r, "Confirmed", 0).expect(200);
  await change(r, "Waiting", 1).expect(200);
  await change(d, "Consulting", 2).expect(200);
  await change(d, "Completed", 3).expect(200);
  await change(d, "Completed", 3).expect(409);
  const invoice = "/api/v1/invoice/" + ref;
  const win = results[0].status === 200 ? p : b;
  const rx = "/api/v1/prescriptions";
  const issued = await d.post(rx).send({ref,items:[{medicine:"Fictional",days:2}]}).expect(200);
  const docPath = rx + "/" + issued.body.code;
  for(const client of [r,admin,win===p?b:p,await login("doctor1")]){
    await client.get(rx+"?ref="+ref).expect(403);
    await client.get(docPath+"/pdf").expect(403);
    await client.post(docPath+"/revoke").send({}).expect(403);
  }
  for(const client of [win,d]){
    const rows=await client.get(rx+"?ref="+ref).expect(200);
    assert.equal(rows.body[0].revoked,false);
    await client.get(docPath+"/pdf").expect(200);
  }
  await d.post(docPath+"/revoke").send({}).expect(200);
  await (win === p ? b : p).get(invoice).expect(403);
  const pdf = await win.get(invoice).expect(200);
  assert.equal(pdf.body.slice(0, 4).toString(), "%PDF");
  await change(admin, "Paid", 4).expect(200);
  assert.equal(
    (await win.get("/api/v1/desk")).body.visits.find((v) => v.ref === ref)
      .state,
    "Paid",
  );
});
import { simulate } from "./domain.js";
test("queue model handles simultaneous arrivals and a delayed clinician", () => {
  assert.deepEqual(simulate(4, 30, 2, 0).waits, [0, 0, 30, 30]);
  assert.equal(simulate(4, 30, 1, 0).mean, 45);
  assert.deepEqual(simulate(3, 30, 2, 10).waits, [0, 10, 30]);
});
