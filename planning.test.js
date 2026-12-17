import test from "node:test";
import assert from "node:assert/strict";
import { compare, plan, exportPlan } from "./planning.js";
const model = {
  waiting: 0,
  arrivals: 4,
  interval: 0,
  duration: 30,
  delay: 0,
  doctors: 2,
};
const run = (changes) => plan({ ...model, ...changes });
test("four simultaneous arrivals share two doctors", () =>
  assert.deepEqual(
    run().rows.map((r) => r.wait),
    [0, 0, 30, 30],
  ));
test("staggered arrivals preserve current patients", () =>
  assert.deepEqual(
    run({ waiting: 2, interval: 10 }).rows.map((r) => r.arrival),
    [0, 0, 10, 20, 30, 40],
  ));
test("idle clinician can finish before lead arrives", () =>
  assert.equal(run({ delay: 100, arrivals: 1 }).end, 30));
test("initial delay only applies to the lead", () =>
  assert.deepEqual(
    run({ delay: 10 }).rows.map((r) => r.start),
    [0, 10, 30, 40],
  ));
test("sparse arrivals do not wait", () =>
  assert.equal(run({ interval: 60, doctors: 1 }).mean, 0));
test("workload accounts for idle time", () =>
  assert.equal(
    run({ interval: 60, doctors: 1, arrivals: 1 }).utilization,
    100 / 3,
  ));
test("empty clinic never divides by zero", () =>
  assert.equal(run({ arrivals: 0 }).utilization, 0));
test("empty clinic needs no recommendation", () =>
  assert.equal(compare({ ...model, arrivals: 0 }).recommended, null));
test("target includes exactly 15 minutes", () =>
  assert.equal(run({ duration: 15 }).within, 4));
test("90th percentile uses nearest rank", () =>
  assert.equal(run({ arrivals: 10, doctors: 1 }).p90, 240));
test("minimum feasible team selected", () =>
  assert.equal(compare(model).recommended, 4));
test("unachievable target is explicit", () =>
  assert.equal(compare({ ...model, arrivals: 7 }).recommended, null));
test("export contains only anonymous numeric rows", () => {
  const rows = exportPlan(compare(model)).split("\r\n");
  assert.equal(rows.length, 5);
  assert(rows.slice(1).every((x) => /^\d+(,\d+){6}$/.test(x)));
});
for (const [key, value] of [
  ["duration", 0],
  ["waiting", -1],
  ["arrivals", 3.4],
  ["delay", -20],
  ["interval", NaN],
  ["doctors", 0],
  ["doctors", Infinity],
])
  test("reject invalid " + key + " " + value, () =>
    assert.throws(() => run({ [key]: value }), RangeError),
  );
for (const interval of [0, 5, 20, 45])
  for (const delay of [0, 25, 90])
    test(
      "capacity and clock invariants for arrival interval " +
        interval +
        " and delay " +
        delay,
      () => {
        let previous = Infinity;
        for (let doctors = 1; doctors <= 6; doctors++) {
          const s = run({ arrivals: 40, waiting: 2, interval, delay, doctors });
          assert(s.mean <= previous);
          previous = s.mean;
          const free = Array(doctors).fill(0);
          free[0] = delay;
          for (const r of s.rows) {
            assert(r.start >= free[r.doctor - 1]);
            assert(r.start >= r.arrival);
            free[r.doctor - 1] = r.end;
          }
          assert(s.utilization <= 100);
          assert(s.total >= 0);
        }
      },
    );
import { requestedDate } from "./dates.js";
import { classify } from "./guidance.js";
for (const [phrase, expected] of [
  ["Next Monday", "2027-01-04"],
  ["tomorrow", "2027-01-01"],
  ["day after tomorrow", "2027-01-02"],
  ["جمعہ", "2027-01-01"],
  ["aaj", "2026-12-31"],
  ["kal", "2027-01-01"],
  ["jumeraat", "2027-01-07"],
  ["پرسوں", "2027-01-02"],
  ["2027-02-30", null],
  ["12/01/2027", null],
  ["next week", null],
  ["2028-02-29", "2028-02-29"],
])
  test("calendar " + phrase, () =>
    assert.equal(requestedDate(phrase, "2026-12-31"), expected),
  );
test("explicit time tracking is distinct from booking", () => {
  assert.equal(classify("When is my appointment?"), "track");
  assert.equal(classify("book an appointment"), "book");
  assert.equal(classify("میری بکنگ کب ہے"), "track");
});
import { replay } from "./offline.js";
for (const status of [401, 429, 500, 502, 503])
  test("offline changes survive HTTP " + status, async () => {
    const result = await replay(
      [{ path: "visits/CF-1", owner: "a" }],
      async () => ({ status }),
      () => assert.fail("must retain offline data"),
    );
    assert.equal(result.sent, 0);
  });
test("sync sends owner and retires only settled changes", async () => {
  const ids = [];
  const items = [1, 2, 3].map((id) => ({
    id,
    owner: "a",
    path: "visits/CF-" + id,
    data: { revision: id },
  }));
  const result = await replay(
    items,
    async (path, data) => {
      assert.equal(data.offlineOwner, "a");
      if (data.revision === 3) throw Error("connection lost");
      return data.revision === 1
        ? { ok: true }
        : { status: 409, json: async () => ({ error: "Conflict" }) };
    },
    (item) => ids.push(item.id),
  );
  assert.deepEqual(ids, [1, 2]);
  assert.equal(result.sent, 1);
  assert.match(result.conflicts[0], /CF-2/);
});

import { demand, capacity } from "./planning.js";
test("booking pressure ignores expired, cancelled and completed visits", () => {
  const date = "2030-03-05";
  const v = { date, time: "14:00", state: "Confirmed", active: true };
  assert.deepEqual(
    demand(
      [
        v,
        { ...v, state: "Pending" },
        { ...v, time: "09:30" },
        { ...v, state: "Paid" },
        { ...v, active: false },
      ],
      [date],
      date + "T10:00",
    ),
    [{ date, time: "14:00", peak: 2, total: 2 }],
  );
});
test("equal peaks prefer the earlier time regardless of insert order", () => {
  const date = "2030-03-05";
  const v = { date, state: "Confirmed", active: true };
  assert.equal(
    demand(
      ["17:00", "10:00"].map((time) => ({ ...v, time })),
      [date],
      date + "T09:00",
    )[0].time,
    "10:00",
  );
});
test("longer visits expose risk even when ordinary visits meet the goal", () => {
  const rows = capacity({
    ...model,
    arrivals: 8,
    interval: 10,
    waiting: 2,
    delay: 10,
  });
  assert.equal(rows[2].normal, 10);
  assert.ok(rows[2].slow > 15);
  assert.equal(rows.find((r) => r.slow <= 15).doctors, 4);
});
test("stress case preserves the original inputs", () => {
  const input = Object.freeze({ ...model, duration: 21 });
  assert.equal(capacity(input)[1].slow, 26);
});

import {snapshot,currentSnapshot} from "./offline.js";
const sample={user:{role:"reception",name:"Private",email:"Private",offlineKey:"key"},
  patients:["Private"],tasks:["Private"],visits:[{date:"2030-01-01",active:true,ref:"CF-A",patient:"Private",name:"Private",history:["Private"],actions:["Waiting","Rejected"]},{date:"2030-01-02",active:true}]};
test("offline view excludes identifiers, notes and other dates",()=>{
 const view=snapshot(sample,"2030-01-01",100);
 assert.equal(view.visits.length,1);
 assert.deepEqual(view.visits[0].actions,["Waiting"]);
 assert(!JSON.stringify(view).includes("Private"));
 assert.equal(snapshot({...sample,user:{role:"patient"}},"2030-01-01"),null);
});
test("offline view expires after 15 minutes or at local midnight",()=>{
 const view=snapshot(sample,"2030-01-01",100);
 assert(currentSnapshot(view,"2030-01-01",101));
 assert(!currentSnapshot(view,"2030-01-01",900100));
 assert(!currentSnapshot(view,"2030-01-02",101));
 assert(!currentSnapshot(sample,"2030-01-01",101));
});
