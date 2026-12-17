// First-come, first-served. The lead clinician is busy for "delay" minutes.
// Every additional clinician is available immediately. Ties use the lowest ID.
export function plan({
  waiting,
  arrivals,
  interval,
  duration,
  delay,
  doctors,
}) {
  for (const [name, value, max, min] of [
    ["waiting", waiting, 100000, 0],
    ["arrivals", arrivals, 200, 0],
    ["interval", interval, 120, 0],
    ["duration", duration, 120, 1],
    ["delay", delay, 240, 0],
    ["doctors", doctors, 12, 1],
  ])
    if (!Number.isSafeInteger(value) || value < min || value > max)
      throw new RangeError(name);
  const free = Array(doctors).fill(0);
  free[0] = delay;
  const rows = Array.from({ length: waiting + arrivals }, (_, i) => {
    const arrival = i < waiting ? 0 : (i - waiting + 1) * interval;
    const start = Math.max(arrival, Math.min(...free));
    const doctor = free.findIndex((t) => t <= start);
    const end = start + duration;
    free[doctor] = end;
    return {
      id: i + 1,
      doctor: doctor + 1,
      arrival,
      start,
      end,
      wait: start - arrival,
    };
  });
  const sorted = rows.map((r) => r.wait).sort((a, b) => a - b);
  const total = rows.reduce((n, r) => n + r.wait, 0);
  const end = rows.at(-1)?.end ?? 0;
  // All visits have equal length, so the last start also finishes last.
  return {
    rows,
    total,
    mean: total / (rows.length || 1),
    p90: sorted[Math.ceil(0.9 * rows.length) - 1] ?? 0,
    end,
    utilization: end ? (100 * rows.length * duration) / (end * doctors) : 0,
    within: rows.filter((r) => r.wait <= 15).length,
  };
}
export function compare(input) {
  const runs = Array.from({ length: 6 }, (_, i) =>
    plan({ ...input, doctors: i + 1 }),
  );
  const recommended = runs.findIndex((r) => r.p90 <= 15);
  return {
    baseline: runs[0],
    scenario: runs[input.doctors - 1],
    recommended:
      input.waiting + input.arrivals && recommended !== -1
        ? recommended + 1
        : null,
  };
}
export function exportPlan({ baseline, scenario }) {
  return [
    "Patient,Arrival_min,Doctor,Start_min,End_min,Wait_min,Single_doctor_wait_min",
    ...scenario.rows.map((r, i) =>
      [
        r.id,
        r.arrival,
        r.doctor,
        r.start,
        r.end,
        r.wait,
        baseline.rows[i].wait,
      ].join(","),
    ),
  ].join("\r\n");
}

// Keep only scheduled visits. A tie selects the earliest slot.
export function demand(visits, dates, now) {
  return dates.map((date) => {
    const counts = new Map();
    for (const v of visits) {
      if (
        v.date !== date ||
        !v.active ||
        !["Pending", "Confirmed"].includes(v.state) ||
        date + "T" + v.time < now
      )
        continue;
      counts.set(v.time, (counts.get(v.time) || 0) + 1);
    }
    const slots = [...counts].sort(([a], [b]) => a.localeCompare(b));
    const peak = slots.reduce(
      (best, s) => (s[1] > best[1] ? s : best),
      [null, 0],
    );
    return {
      date,
      total: slots.reduce((n, s) => n + s[1], 0),
      time: peak[0],
      peak: peak[1],
    };
  });
}

export function capacity(input) {
  return Array.from({ length: 6 }, (_, i) => {
    const doctors = i + 1;
    const normal = plan({ ...input, doctors });
    const slow = plan({
      ...input,
      doctors,
      duration: Math.ceil(input.duration * 1.2),
    });
    return { doctors, normal: normal.p90, slow: slow.p90 };
  });
}
