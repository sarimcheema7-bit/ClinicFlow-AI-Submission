// Database-free regression tests. They run without MongoDB or network access.
import test from "node:test";
import assert from "node:assert/strict";
import { classify, guidance, isRoman } from "./guidance.js";
import { checkInOpen, day } from "./domain.js";
import { readFileSync } from "node:fs";

test("Roman Urdu is detected without affecting English or Urdu script", () => {
  assert(isRoman("mujhe dil ka doctor chahiye"));
  assert(!isRoman("I need a heart doctor"));
  assert(!isRoman("مجھے دل کا ڈاکٹر چاہیے"));
});

test("Roman Urdu specialty requests route to departments", () => {
  assert.equal(classify("mujhe dil ka doctor chahiye"), "Cardiology");
  assert.equal(classify("bachon ka doctor kab milega"), "Pediatrics");
  assert.equal(classify("daant mein masla hai"), "Dentistry");
  assert.equal(classify("aankh ka doctor"), "Eye care");
  assert.equal(classify("skin specialist"), "Dermatology");
});

test("opening hours answer in the user's language", async () => {
  assert.match((await guidance("What are your opening hours?")).answer, /9 am/);
  assert.match((await guidance("clinic kab khulta hai")).answer, /subah 9/);
  assert((await guidance("کلینک کب کھلتا ہے اوقات")).ur);
});

test("medical safety boundaries hold in all three languages", async () => {
  for (const m of [
    "I have chest pain",
    "saans lene mein mushkil hai",
    "سینے میں درد",
  ])
    assert((await guidance(m)).emergency, m);
  for (const m of ["what medicine should I take", "mujhe dawai batao"]) {
    const r = await guidance(m);
    assert(!r.emergency && /scheduling|appointment/i.test(r.answer), m);
  }
});

test("human handoff is requested in English and Roman Urdu", async () => {
  assert((await guidance("I want to talk to a human agent")).handoff);
  assert((await guidance("mujhe staff se baat karni hai")).handoff);
});

test("external classifier output outside the known labels is ignored", async () => {
  const r = await guidance("xyzzy", async () => "Neurosurgery");
  assert.equal(r.intent, undefined);
  assert.equal(r.source, "Local");
});

test("signed passes are accepted only on the visit date", () => {
  assert(checkInOpen(day()));
  assert(!checkInOpen(day(1)));
  assert(!checkInOpen(day(-1)));
});

test("hosted n8n workflows retry and keep failed executions", () => {
  for (const name of ["approval", "invoice", "reminder", "handoff"]) {
    const w = JSON.parse(readFileSync("workflows/" + name + ".json", "utf8"));
    const http = w.nodes.find((n) => n.type === "n8n-nodes-base.httpRequest");
    assert.equal(http.retryOnFail, true);
    assert(http.maxTries >= 2);
    assert.equal(w.settings.saveDataErrorExecution, "all");
    assert(!JSON.stringify(w).match(/secret|password|Bearer /i));
  }
});

// ---------- New features (Dec 2026) ----------
import { consultMinutes, projectQueue, nearTurn } from "./domain.js";
import { classify as rate, feedbackSummary } from "./feedback.js";

const visitWith = (doctor, minutes, start = Date.UTC(2026, 11, 1, 5)) => ({
  doctor,
  history: [
    { state: "Consulting", at: new Date(start) },
    { state: "Completed", at: new Date(start + minutes * 60000) },
  ],
});

test("learned consultation time needs 3 samples and ignores outliers", () => {
  const learned = consultMinutes([
    visitWith(0, 10),
    visitWith(0, 14),
    visitWith(0, 12),
    visitWith(0, 300), // left open by mistake: ignored
    visitWith(1, 8),
    visitWith(1, 9), // only 2 samples: doctor 1 keeps the default
  ]);
  assert.equal(learned[0], 12);
  assert.equal(learned[1], undefined);
});

test("queue estimate uses the learned duration and flags the near turn", () => {
  const now = Date.UTC(2026, 11, 1, 6);
  const q = projectQueue(
    [
      { _id: "a", state: "Consulting", history: [{ at: new Date(now - 4 * 60000) }] },
      { _id: "b", state: "Waiting", history: [{ at: new Date(now) }] },
      { _id: "c", state: "Waiting", history: [{ at: new Date(now) }] },
      { _id: "d", state: "Waiting", history: [{ at: new Date(now) }] },
    ],
    now,
    12,
  );
  // 12-minute consultations, the current one started 4 minutes ago.
  assert.deepEqual(
    q.map((x) => x.minutes),
    [0, 8, 20, 32],
  );
  // Patients with 2 or fewer people ahead are "near": positions 1–3.
  assert.deepEqual(
    nearTurn(q).map((x) => x.id),
    ["a", "b", "c"],
  );
});

test("feedback classifier understands English, Urdu and Roman Urdu", () => {
  assert.equal(rate("Doctor bohat acha tha, shukriya", 5).sentiment, "positive");
  assert.equal(rate("ڈاکٹر بہت اچھے تھے", 5).sentiment, "positive");
  const bad = rate("2 ghante intezar karna para, staff badtameez tha", 1);
  assert.equal(bad.sentiment, "negative");
  assert.equal(bad.complaint, true);
  assert.deepEqual(bad.topics, ["wait", "staff"]);
  // Negation flips the meaning ("acha nahi" = not good).
  assert.equal(rate("acha nahi tha", 3).sentiment, "negative");
  // An explicit complaint is flagged even with a middling rating.
  assert.equal(rate("I want to file a shikayat", 3).complaint, true);
  const s = feedbackSummary([
    { rating: 5, ...rate("great", 5) },
    { rating: 1, ...bad },
  ]);
  assert.equal(s.average, 3);
  assert.equal(s.complaints, 1);
  assert.equal(s.topics.staff, 1);
});
