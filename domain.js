export const day = (offset = 0) =>
  new Date(Date.now() + 18000000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
export const clinicians = [
  "Sara Noor",
  "Zain Ali",
  "Ayesha Shah",
  "Bilal Aziz",
  "Sana Malik",
  "Omar Khan",
  "Amna Riaz",
  "Ahmed Tariq",
].map((name, id) => ({
  id,
  name: "Dr. " + name,
  department: [
    "Dermatology",
    "Cardiology",
    "Dentistry",
    "General care",
    "Pediatrics",
    "Eye care",
    "General care",
    "Dermatology",
  ][id],
  fee: 1200 + id * 200,
}));
export const times = Array.from({ length: 18 }, (_, i) =>
  new Date(Date.UTC(2020, 0, 1, 9, i * 30 + (i >= 8 ? 60 : 0)))
    .toISOString()
    .slice(11, 16),
);
export const valid = (date, time) =>
  date >= day() &&
  date <= day(30) &&
  times.includes(time) &&
  Date.parse(date + "T" + time + ":00+05:00") > Date.now() &&
  new Date(date + "T00:00Z").toISOString().slice(0, 10) === date;
// Signed passes are accepted only on the visit date in Pakistan time.
export const checkInOpen = (date, today = day()) => date === today;
export const flow = {
  Pending: ["Confirmed", "Rejected", "Cancelled", "Rescheduled"],
  Confirmed: ["Waiting", "Cancelled", "Rescheduled", "Absent"],
  Waiting: ["Consulting", "Cancelled"],
  Consulting: ["Completed"],
  Completed: ["Paid"],
};
export function options(role, state) {
  const allowed = {
    patient: ["Cancelled", "Rescheduled"],
    doctor: ["Consulting", "Completed"],
    reception: [
      "Confirmed",
      "Rejected",
      "Waiting",
      "Cancelled",
      "Rescheduled",
      "Absent",
      "Paid",
    ],
    admin: Object.values(flow).flat(),
  };
  return (flow[state] || []).filter(
    (x) =>
      allowed[role]?.includes(x) &&
      !(role === "patient" && state === "Waiting"),
  );
}
// Average consultation length per doctor, learned from finished visits
// (time from "Consulting" to "Completed" in the audit history). Doctors with
// fewer than 3 usable samples keep the 30-minute slot length.
export function consultMinutes(visits) {
  const samples = {};
  for (const v of visits) {
    const start = v.history?.find((h) => h.state === "Consulting")?.at,
      end = v.history?.find((h) => h.state === "Completed")?.at;
    if (!start || !end) continue;
    const minutes = (new Date(end) - new Date(start)) / 60000;
    // Ignore records that were clicked through or left open by mistake.
    if (minutes >= 2 && minutes <= 120)
      (samples[v.doctor] ??= []).push(minutes);
  }
  const result = {};
  for (const [doctor, list] of Object.entries(samples))
    if (list.length >= 3)
      result[doctor] = Math.min(
        60,
        Math.max(5, Math.round(list.reduce((a, b) => a + b, 0) / list.length)),
      );
  return result;
}
export function projectQueue(visits, at = Date.now(), duration = 30) {
  let remaining = 0;
  return visits.map((v, index) => {
    const minutes = remaining;
    remaining +=
      v.state === "Consulting"
        ? Math.max(
            Math.min(5, duration),
            duration -
              Math.floor((at - new Date(v.history.at(-1).at)) / 60000),
          )
        : duration;
    return { id: String(v._id), position: index + 1, minutes, duration };
  });
}
// Waiting patients with this many or fewer people ahead get the "turn is near"
// alert once.
export const NEAR_AHEAD = 2;
export const nearTurn = (queue) =>
  queue.filter((q) => q.position - 1 <= NEAR_AHEAD);
// First-come-first-served discrete event model. All arrivals are ready at t=0.
export function simulate(count, duration, capacity, delay) {
  const free = Array(capacity).fill(0);
  free[0] = delay;
  const waits = Array.from({ length: count }, () => {
    const t = Math.min(...free);
    free[free.indexOf(t)] += duration;
    return t;
  });
  return {
    waits,
    mean: waits.reduce((a, b) => a + b, 0) / Math.max(count, 1),
    end: Math.max(...free),
  };
}

// Admin report aggregation. Collections count only visits marked Paid;
// outstanding is completed but unpaid.
export function summarize(visits) {
  const add = (map, key, v) => {
    const row = (map[key] ??= {
      name: key,
      visits: 0,
      completed: 0,
      noShows: 0,
      cancelled: 0,
      collections: 0,
    });
    row.visits++;
    if (["Completed", "Paid"].includes(v.state)) row.completed++;
    if (v.state === "Absent") row.noShows++;
    if (["Cancelled", "Rejected"].includes(v.state)) row.cancelled++;
    if (v.state === "Paid") row.collections += v.fee || 0;
  };
  const byState = {},
    departments = {},
    doctors = {},
    days = {};
  for (const v of visits) {
    byState[v.state] = (byState[v.state] || 0) + 1;
    add(departments, v.department || "Unassigned", v);
    add(doctors, v.provider || "Unassigned", v);
    add(days, v.date, v);
  }
  // Peak hours: weekday (0 = Monday) × booked start time, cancelled and
  // rejected bookings excluded because they never used clinic capacity.
  const heatmap = Array.from({ length: 7 }, () => times.map(() => 0));
  for (const v of visits) {
    if (["Cancelled", "Rejected"].includes(v.state)) continue;
    const slot = times.indexOf(v.time);
    if (slot < 0 || !/^\d{4}-\d\d-\d\d$/.test(v.date || "")) continue;
    const weekday = (new Date(v.date + "T12:00Z").getUTCDay() + 6) % 7;
    heatmap[weekday][slot]++;
  }
  const sum = (s) => byState[s] || 0;
  const completed = sum("Completed") + sum("Paid");
  const closed = completed + sum("Absent");
  const sort = (m) => Object.values(m).sort((a, b) => b.visits - a.visits);
  return {
    total: visits.length,
    byState,
    completed,
    noShows: sum("Absent"),
    cancelled: sum("Cancelled") + sum("Rejected"),
    collections: visits
      .filter((v) => v.state === "Paid")
      .reduce((n, v) => n + (v.fee || 0), 0),
    outstanding: visits
      .filter((v) => v.state === "Completed")
      .reduce((n, v) => n + (v.fee || 0), 0),
    attendance: closed ? Math.round((completed / closed) * 100) : null,
    departments: sort(departments),
    doctors: sort(doctors),
    days: Object.values(days).sort((a, b) => a.name.localeCompare(b.name)),
    heatmap,
    slots: times,
  };
}
