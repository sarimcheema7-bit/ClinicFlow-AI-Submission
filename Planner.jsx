import React, { useState } from "react";
import {
  Download,
  RotateCcw,
  Clock,
  Users,
  Activity,
  TrendingDown,
} from "lucide-react";
import { consultMinutes, day } from "./domain";
import { compare, exportPlan, capacity } from "./planning";
import { getLang } from "./i18n";
import "./planning.css";
function save(data) {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(
    new Blob([exportPlan(data)], { type: "text/csv;charset=utf-8" }),
  );
  anchor.download = "clinicflow-queue-plan.csv";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}
const presets = { arrivals: 8, interval: 10, doctors: 2 };
export function Planner({ visits, docs }) {
  const [id, select] = useState(null),
    [settings, change] = useState({});
  const w = (a, b) => (getLang() === "ur" ? b : a);
  const doc = docs.find((d) => d.id === id) || docs[0];
  if (!doc)
    return (
      <section>
        {w("Add a doctor to start planning.", "پہلے ڈاکٹر شامل کریں۔")}
      </section>
    );
  const records = visits.filter((v) => v.doctor === doc.id);
  const waiting = records.filter((v) => v.state === "Waiting").length;
  const learned = consultMinutes(
    records.filter(
      (v) =>
        ["Completed", "Paid"].includes(v.state) &&
        v.date >= day(-30) &&
        v.date <= day(),
    ),
  )[doc.id];
  const active = records.find((v) => v.state === "Consulting");
  const duration = settings.duration ?? learned ?? 30;
  const start = active?.history.find((h) => h.state === "Consulting")?.at;
  const delay = start
    ? Math.min(
        60,
        Math.max(
          5,
          duration - Math.floor((Date.now() - Date.parse(start)) / 60000),
        ),
      )
    : 0;
  const input = { ...presets, waiting, duration, delay, ...settings };
  const data = compare(input),
    { baseline: b, scenario: s, recommended } = data;
  const count = s.rows.length,
    minute = w("min", "منٹ");
  const scale = Math.max(
    1,
    b.p90,
    ...(count ? [b.rows.reduce((n, r) => Math.max(n, r.wait), 0)] : []),
  );
  const [one, many] = [
    w("One doctor", "ایک ڈاکٹر"),
    w("Selected team", "منتخب ٹیم"),
  ];
  return (
    <div className="planner">
      <div className="plan-title">
        <div>
          <h1>{w("Clinic flow simulator", "کلینک کی منصوبہ بندی")}</h1>
          <p>
            {w(
              "Test staffing changes without changing live appointments.",
              "ملاقاتیں بدلے بغیر عملے کے مختلف انتظامات آزمائیں۔",
            )}
          </p>
        </div>
        <button onClick={() => save(data)} disabled={!count}>
          <Download />
          {w("Export CSV", "سی ایس وی")}
        </button>
      </div>
      <div className="plan-layout">
        <section className="plan-controls">
          <div className="plan-title">
            <h3>{w("Scenario", "منصوبہ")}</h3>
            <button className="soft" onClick={() => change({})}>
              <RotateCcw />
              {w("Reset", "دوبارہ")}
            </button>
          </div>
          <select
            aria-label={w("Doctor", "ڈاکٹر")}
            value={doc.id}
            onChange={(e) => {
              select(+e.target.value);
              change({});
            }}
          >
            {docs.map((d) => (
              <option value={d.id} key={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <p>
            {waiting} {w("waiting now", "منتظر")} · {learned ?? 30} {minute}{" "}
            {learned
              ? w("recent average", "حالیہ اوسط")
              : w("default", "طے شدہ")}
          </p>
          {[
            ["arrivals", w("New arrivals", "نئے مریض"), 0, 40, 1],
            [
              "interval",
              w("Minutes between arrivals", "آمد کا وقفہ"),
              0,
              30,
              1,
            ],
            ["doctors", w("Doctors", "ڈاکٹر"), 1, 6, 1],
            ["duration", w("Minutes per visit", "فی ملاقات منٹ"), 5, 60, 1],
            [
              "delay",
              w("First doctor delay (min)", "پہلے ڈاکٹر کی تاخیر"),
              0,
              60,
              1,
            ],
          ].map(([key, label, min, max, step]) => (
            <label key={key}>
              <span>
                {label}
                <strong>{input[key]}</strong>
              </span>
              <input
                aria-label={label}
                type="range"
                min={min}
                max={max}
                step={step}
                value={input[key]}
                onChange={(e) =>
                  change({ ...settings, [key]: +e.target.value })
                }
              />
            </label>
          ))}
        </section>
        <div className="plan-results">
          <div className="plan-summary" aria-live="polite">
            <small>
              {w("Average wait per patient", "فی مریض اوسط انتظار")}
            </small>
            <strong data-testid="mean">
              {s.mean.toFixed(1)} {minute}
            </strong>
            <div>
              <TrendingDown /> {(b.mean - s.mean).toFixed(1)}{" "}
              {w(
                "minutes saved per patient vs. one doctor",
                "ایک ڈاکٹر کے مقابلے میں فی مریض منٹ کی بچت",
              )}
            </div>
            <p>
              {!count
                ? w("Add arrivals to see a recommendation.", "مریض شامل کریں۔")
                : recommended
                  ? w(
                      "Minimum doctors for 90% to start within 15 minutes",
                      "۹۰ فیصد مریضوں کو ۱۵ منٹ میں دیکھنے کے لیے ڈاکٹر",
                    ) +
                    " · " +
                    recommended
                  : w(
                      "Even six doctors miss the 15-minute target.",
                      "چھ ڈاکٹر بھی ہدف پورا نہیں کر سکتے۔",
                    )}
            </p>
          </div>
          <div className="plan-metrics">
            {[
              [
                Users,
                w("Seen within 15 min", "۱۵ منٹ میں باری"),
                s.within + " / " + count,
              ],
              [Clock, w("Last finish", "آخری اختتام"), s.end + " " + minute],
              [
                Activity,
                w("Time treating patients", "علاج کا وقت"),
                Math.round(s.utilization) + "%",
              ],
            ].map(([Icon, title, value]) => (
              <section key={title}>
                <Icon />
                <small>{title}</small>
                <strong>{value}</strong>
              </section>
            ))}
          </div>
          {count > 0 && (
            <section className="sensitivity">
              <h3>{w("If visits run longer", "اگر ملاقاتیں طویل ہوں")}</h3>
              <p>
                {w(
                  "Wait for 90% of patients to start care, in minutes. Select a team to simulate it.",
                  "۹۰ فیصد مریضوں کے لیے انتظار کے منٹ۔ ٹیم منتخب کریں۔",
                )}
              </p>
              <div className="teams">
                {capacity(input).map((r) => (
                  <button
                    key={r.doctors}
                    aria-pressed={input.doctors === r.doctors}
                    onClick={() => change({ ...settings, doctors: r.doctors })}
                  >
                    <b>
                      {r.doctors} <Users size={13} />
                    </b>
                    <span>
                      {r.normal} → {r.slow}
                    </span>
                    <small>
                      {r.slow <= 15
                        ? w("✓ Meets goal", "✓ ہدف پورا")
                        : w("Over 15", "۱۵ سے زائد")}
                    </small>
                  </button>
                ))}
              </div>
              <small>
                {w("Visit duration", "ملاقات کا دورانیہ")}{" "}
                <b dir="ltr">
                  {duration} → {Math.ceil(duration * 1.2)}
                </b>{" "}
                {minute} ·{" "}
                {w("20% longer, rounded up", "۲۰ فیصد اضافہ، اگلے پورے منٹ تک")}
              </small>
            </section>
          )}
          <section>
            <h3>{w("Wait by arrival order", "آمد کے لحاظ سے انتظار")}</h3>
            <div className="plan-key">
              <span>{one}</span>
              <span>{many}</span>
            </div>
            {count > 0 && (
              <div
                className="plan-chart"
                dir="ltr"
                role="img"
                aria-label={w(
                  "Waiting minutes per patient. Values in the table below.",
                  "ہر مریض کا انتظار۔ تفصیل نیچے ہے۔",
                )}
              >
                {s.rows.map((r, i) => (
                  <div
                    key={r.id}
                    title={
                      "#" +
                      r.id +
                      " · " +
                      b.rows[i].wait +
                      " → " +
                      r.wait +
                      " " +
                      minute
                    }
                  >
                    <i
                      style={{ height: (b.rows[i].wait / scale) * 100 + "%" }}
                    />
                    <i style={{ height: (r.wait / scale) * 100 + "%" }} />
                  </div>
                ))}
              </div>
            )}
            <p>
              {w("90th percentile wait", "۹۰ فیصد کی حد")} · {b.p90} → {s.p90}{" "}
              {minute}
            </p>
            <details>
              <summary>{w("View patient schedule", "مریضوں کا شیڈول")}</summary>
              <div className="plan-table">
                <table>
                  <thead>
                    <tr>
                      {[
                        "#",
                        w("Arrival", "آمد"),
                        w("Doctor", "ڈاکٹر"),
                        w("Start", "شروع"),
                        w("End", "ختم"),
                        one,
                        many,
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {s.rows.map((r, i) => (
                      <tr key={i}>
                        {[
                          r.id,
                          r.arrival,
                          r.doctor,
                          r.start,
                          r.end,
                          b.rows[i].wait,
                          r.wait,
                        ].map((x, j) => (
                          <td key={j}>{x}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </section>
        </div>
      </div>
      <section className="plan-notes">
        <details>
          <summary>
            {w("How this projection works", "تخمینہ کیسے لگایا جاتا ہے")}
          </summary>
          <p>
            {w(
              "Patients already waiting arrive at minute zero. New arrivals start after one interval. Zero means everyone arrives together. Each patient sees the next free doctor in arrival order. Extra doctors can start immediately. Times are minutes from now, without breaks or shift limits.",
              "موجودہ مریض ابتدا میں اور نئے مریض مقررہ وقفوں سے آتے ہیں۔ پہلے آنے والے کو پہلے دستیاب ڈاکٹر دیکھتا ہے۔ وقفے اور شفٹ کی حد شامل نہیں۔",
            )}
          </p>
          <p>
            {w(
              "The initial visit length uses at least three usable consultations from the past 30 days, otherwise 30 minutes. The initial delay estimates remaining consultation time. Sliders override these estimates. Utilization is time treating these patients divided by team size and elapsed time. Results are estimates for planning only.",
              "گزشتہ تیس دن کی کم از کم تین ملاقاتوں کی اوسط استعمال ہوتی ہے، ورنہ تیس منٹ۔ یہ اندازے منصوبہ بندی کے لیے ہیں۔",
            )}
          </p>
        </details>
      </section>
    </div>
  );
}
