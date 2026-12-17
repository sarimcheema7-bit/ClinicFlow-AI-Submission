import React, { useState } from "react";
import {
  CalendarDays,
  CalendarPlus,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Activity,
} from "lucide-react";
import { day } from "./domain";
const fmt = (d, opts) =>
  new Date(d + "T12:00Z").toLocaleDateString("en-GB", {
    ...opts,
    timeZone: "Asia/Karachi",
  });
const done = (v) => ["Paid", "Completed"].includes(v.state);
function Week({ visits, open, patient }) {
  const [offset, set] = useState(0);
  const date = day(offset);
  const first = offset - ((new Date(date).getUTCDay() + 6) % 7);
  const upcoming = visits
    .filter((v) => v.date === date && v.active)
    .sort((a, b) => a.time.localeCompare(b.time));
  return (
    <section className="week">
      <div className="row">
        <strong>{date.slice(-2)}</strong>
        <div>
          <b>{fmt(date, { weekday: "long" })}</b>
          <small>{fmt(date, { month: "long", year: "numeric" })}</small>
        </div>
        <button aria-label="Previous week" onClick={() => set(offset - 7)}>
          <ChevronLeft />
        </button>
        <button aria-label="Return to today" onClick={() => set(0)}>
          <CalendarDays />
        </button>
        <button aria-label="Next week" onClick={() => set(offset + 7)}>
          <ChevronRight />
        </button>
      </div>
      <div className="strip">
        {Array.from({ length: 7 }, (_, i) => {
          const d = day(first + i);
          return (
            <button
              key={d}
              aria-label={d}
              aria-pressed={d === date}
              onClick={() => set(first + i)}
            >
              <small>{fmt(d, { weekday: "short" }).slice(0, 2)}</small>
              {d.slice(-2)}
              <i
                className={
                  visits.some((v) => v.date === d && v.active) ? "dot" : ""
                }
              />
            </button>
          );
        })}
      </div>
      <div className="agenda">
        {upcoming.map((v) => (
          <button key={v.ref} onClick={() => open(v.ref)}>
            <time>{v.time}</time>
            <div>
              <b>{patient ? v.provider : v.name}</b>
              <small>
                {v.department} · {v.state}
              </small>
            </div>
            <ArrowUpRight />
          </button>
        ))}
        {!upcoming.length && <p>No visits scheduled.</p>}
      </div>
    </section>
  );
}
function Trend({ data }) {
  const max = Math.max(...data, 1);
  const points = data.map((n, i) => [i * 16, 33 - (n / max) * 29]);
  return (
    <svg
      viewBox="-2 0 102 40"
      className="spark"
      role="img"
      aria-label={"Last seven days, oldest first: " + data.join(", ")}
    >
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        d={"M" + points.map((p) => p.join(" ")).join(" L")}
      />
      <circle cx="96" cy={points.at(-1)[1]} r="3" fill="currentColor" />
    </svg>
  );
}
export default function Overview({ visits, role, stats, book, nav, open }) {
  const patient = role === "patient";
  const week = visits.filter(
    (v) => v.date >= day(-6) && v.date <= day() && v.active,
  );
  const complete = week.filter(done).length;
  const percentage = week.length
    ? Math.round((100 * complete) / week.length)
    : 0;
  const trends = stats.map((_, i) =>
    Array.from({ length: 7 }, (_, j) =>
      visits
        .filter((v) => v.date === day(j - 6))
        .reduce(
          (n, v) =>
            n +
            [
              1,
              Number(v.state === "Pending"),
              Number(v.state === "Waiting"),
              ["admin", "reception"].includes(role)
                ? v.state === "Paid"
                  ? v.fee
                  : 0
                : Number(done(v)),
            ][i],
          0,
        ),
    ),
  );
  return (
    <>
      <div className="feature">
        <div className="hero">
          <div className="story">
            <label>
              <Activity /> {patient ? "My care" : "Clinic overview"}
            </label>
            <h1>
              {patient ? (
                <>
                  Your week
                  <br />
                  <i>in care.</i>
                </>
              ) : (
                <>
                  This week
                  <br />
                  at the <i>clinic.</i>
                </>
              )}
            </h1>
            <p>
              {complete} of {week.length} visits completed in the last 7 days.
            </p>
            <div className="heroActions">
              <button onClick={book || (() => nav("Visits"))}>
                <CalendarPlus />
                {book ? "Book visit" : "Open visits"}
              </button>
              <button onClick={() => nav("Activity")}>
                Activity <ArrowUpRight />
              </button>
            </div>
          </div>
          <div className="radial">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="51" pathLength="100" />
              <circle
                cx="60"
                cy="60"
                r="51"
                pathLength="100"
                strokeDasharray={percentage + " 100"}
              />
            </svg>
            <strong>{week.length ? percentage + "%" : "—"}</strong>
            <small>Complete</small>
          </div>
        </div>
        <Week visits={visits} patient={patient} open={open} />
      </div>
      {["admin", "reception"].includes(role) && (
        <Outlook visits={visits} nav={nav} />
      )}
      <div className="stats">
        {stats.map(([title, n, Icon], i) => (
          <section key={title}>
            <div className="row">
              <Icon />
              <small>
                {["Today", "All dates", "Live queue", "All dates"][i]}
              </small>
            </div>
            <h2>{n}</h2>
            <b>
              {
                [
                  "Visits",
                  patient ? "Pending requests" : "Awaiting review",
                  "Waiting patients",
                  title,
                ][i]
              }
            </b>
            <div className="row">
              <small>7-day trend</small>
              <Trend data={trends[i]} />
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

import { demand } from "./planning";
import { getLang } from "./i18n";
function Outlook({ visits, nav }) {
  const [picked, pick] = useState(null);
  const ur = getLang() === "ur",
    w = (en, urdu) => (ur ? urdu : en);
  const now = new Date(Date.now() + 18000000).toISOString().slice(0, 16);
  const days = demand(
    visits,
    Array.from({ length: 7 }, (_, i) => day(i)),
    now,
  );
  const top = days.reduce((a, b) => (b.total > a.total ? b : a));
  const current = days.find((d) => d.date === picked) || top;
  const label = (d) =>
    new Date(d.date + "T12:00Z").toLocaleDateString(ur ? "ur-PK" : "en-GB", {
      weekday: "short",
      day: "numeric",
      timeZone: "Asia/Karachi",
    });
  return (
    <section className="outlook">
      <div>
        <h3>{w("Next 7 days", "اگلے سات دن")}</h3>
        <small>
          {w(
            "Upcoming requests and confirmed visits · PKT",
            "آنے والی درخواستیں اور تصدیق شدہ ملاقاتیں",
          )}
        </small>
        <div className="forecast">
          {days.map((d) => (
            <button
              key={d.date}
              aria-pressed={current === d}
              onClick={() => pick(d.date)}
            >
              <b>{d.total}</b>
              <span>
                <i
                  style={{ height: (100 * d.total) / (top.total || 1) + "%" }}
                />
              </span>
              {label(d)}
            </button>
          ))}
        </div>
      </div>
      <div className="peak">
        <small>
          {label(current)} · {w("Busiest start time", "مصروف ترین وقت")}
        </small>
        <h2 aria-live="polite" dir="ltr">
          {current.time || "—"}
        </h2>
        <p>
          {current.total
            ? current.peak + w(" scheduled at this time", " ملاقاتیں اس وقت")
            : w("No upcoming bookings", "کوئی بکنگ نہیں")}
        </p>
        <button className="soft" onClick={() => nav("Queue planning")}>
          {w("Compare staffing", "عملے کا موازنہ")} <ArrowUpRight />
        </button>
      </div>
    </section>
  );
}
