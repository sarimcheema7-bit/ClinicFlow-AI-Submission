import React, { useEffect, useState } from "react";
import {
  Pill,
  Plus,
  Trash2,
  ShieldCheck,
  ShieldX,
  FileDown,
  Star,
  Users,
} from "lucide-react";
import { t } from "./i18n";

const when = (d) =>
  new Date(d).toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    dateStyle: "medium",
    timeStyle: "short",
  });

// ---------- Prescriptions (visit detail) ----------
const blank = () => ({ medicine: "", dose: "", frequency: "", days: 5 });
export function Prescriptions({ visit, role, api, refresh }) {
  const [list, L] = useState(null),
    [rows, R] = useState([blank()]),
    [advice, A] = useState(""),
    [err, E] = useState(""),
    [busy, B] = useState(false);
  const canWrite =
    role === "doctor" && ["Consulting", "Completed", "Paid"].includes(visit.state);
  async function load() {
    try {
      L(await api("prescriptions?ref=" + encodeURIComponent(visit.ref)));
    } catch {
      L([]);
    }
  }
  useEffect(() => {
    L(null);
    R([blank()]);
    A("");
    E("");
    load();
  }, [visit.ref]);
  if (!canWrite && !list?.length) return null;
  async function submit(e) {
    e.preventDefault();
    B(true);
    E("");
    try {
      await api("prescriptions", {
        ref: visit.ref,
        advice,
        items: rows
          .filter((r) => r.medicine.trim())
          .map((r) => ({ ...r, days: Number(r.days) })),
      });
      R([blank()]);
      A("");
      await load();
      refresh?.();
    } catch (x) {
      E(x.message);
    }
    B(false);
  }
  async function revoke(code) {
    try {
      await api("prescriptions/" + code + "/revoke", {});
      await load();
    } catch (x) {
      E(x.message);
    }
  }
  const set = (i, k, v) => R(rows.map((r, j) => (i === j ? { ...r, [k]: v } : r)));
  return (
    <div className="rx">
      <label>
        <Pill /> {t("Prescriptions")}
      </label>
      {list?.map((p) => (
        <article key={p.code} className={p.revoked ? "revoked" : ""}>
          <b>
            Rx {p.code} {p.revoked && <em className="Cancelled">Cancelled</em>}
          </b>
          <small>{when(p.createdAt)}</small>
          <ul>
            {p.items.map((i, n) => (
              <li key={n}>
                {i.medicine}
                {i.dose && " · " + i.dose}
                {i.frequency && " · " + i.frequency} · {i.days}d
              </li>
            ))}
          </ul>
          {p.advice && <small>{p.advice}</small>}
          <div className="row">
            <a href={"/api/v1/prescriptions/" + p.code + "/pdf"}>
              <FileDown /> {t("Download PDF")}
            </a>
            <a href={"/verify/" + p.token} target="_blank" rel="noreferrer">
              <ShieldCheck /> {t("Check genuine")}
            </a>
            {!p.revoked && ["doctor", "admin"].includes(role) && (
              <button className="soft" onClick={() => revoke(p.code)}>
                Cancel prescription
              </button>
            )}
          </div>
        </article>
      ))}
      {canWrite && (
        <form onSubmit={submit} className="rx-form">
          <b>Write prescription</b>
          {rows.map((r, i) => (
            <div className="rx-row" key={i}>
              <input
                aria-label="Medicine"
                placeholder="Medicine and strength"
                value={r.medicine}
                maxLength={80}
                required={i === 0}
                onChange={(e) => set(i, "medicine", e.target.value)}
              />
              <input
                aria-label="Dose"
                placeholder="Dose (1 tablet)"
                value={r.dose}
                maxLength={40}
                onChange={(e) => set(i, "dose", e.target.value)}
              />
              <input
                aria-label="How often"
                placeholder="How often (2x daily)"
                value={r.frequency}
                maxLength={40}
                onChange={(e) => set(i, "frequency", e.target.value)}
              />
              <input
                aria-label="Days"
                type="number"
                min={1}
                max={365}
                value={r.days}
                onChange={(e) => set(i, "days", e.target.value)}
              />
              {rows.length > 1 && (
                <button
                  type="button"
                  className="soft"
                  aria-label="Remove medicine"
                  onClick={() => R(rows.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </button>
              )}
            </div>
          ))}
          {rows.length < 10 && (
            <button type="button" className="soft" onClick={() => R([...rows, blank()])}>
              <Plus /> Add medicine
            </button>
          )}
          <textarea
            placeholder="Advice (optional)"
            maxLength={500}
            value={advice}
            onChange={(e) => A(e.target.value)}
          />
          {err && <p className="error-text">{err}</p>}
          <button disabled={busy}>{busy ? "Signing…" : "Issue signed prescription"}</button>
        </form>
      )}
    </div>
  );
}

// ---------- Public pharmacy verification page ----------
export function Verify({ token }) {
  const [r, R] = useState(null);
  useEffect(() => {
    fetch("/api/v1/verify/" + encodeURIComponent(token))
      .then((x) => x.json())
      .then(R)
      .catch(() => R({ valid: false, reason: "Could not reach ClinicFlow. Try again." }));
  }, [token]);
  return (
    <main className="verify">
      <strong className="brand">
        <img src="/clinicflow.png" alt="" width="42" height="42" />
        ClinicFlow <small>AI</small>
      </strong>
      <h1>Prescription check · نسخے کی تصدیق</h1>
      {!r ? (
        <p aria-busy="true">Checking…</p>
      ) : (
        <section className={r.valid ? "genuine" : "fake"}>
          {r.valid ? <ShieldCheck /> : <ShieldX />}
          <h2>
            {r.valid
              ? "Genuine prescription · اصلی نسخہ"
              : r.revoked
                ? "Cancelled by the doctor · ڈاکٹر نے منسوخ کر دیا"
                : "Not genuine · جعلی یا تبدیل شدہ"}
          </h2>
          {r.reason && <p>{r.reason}</p>}
          {r.provider && (
            <>
              <p>
                {r.provider} · {r.department}
                <br />
                Patient {r.patient} · Issued {when(r.issued)} PKT
                <br />
                Rx {r.code}
              </p>
              <table>
                <thead>
                  <tr>
                    <th>Medicine</th>
                    <th>Dose</th>
                    <th>How often</th>
                    <th>Days</th>
                  </tr>
                </thead>
                <tbody>
                  {r.items.map((i, n) => (
                    <tr key={n}>
                      <td>{i.medicine}</td>
                      <td>{i.dose}</td>
                      <td>{i.frequency}</td>
                      <td>{i.days}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {r.advice && <p>Advice: {r.advice}</p>}
              <small>
                Compare these medicines with the paper. Checked {r.checks} time
                {r.checks === 1 ? "" : "s"}.
              </small>
            </>
          )}
        </section>
      )}
    </main>
  );
}

// ---------- Patient feedback (visit detail) ----------
export function FeedbackPanel({ visit, role, api, refresh }) {
  const [stars, S] = useState(0),
    [text, T] = useState(""),
    [done, D] = useState(false),
    [err, E] = useState("");
  useEffect(() => {
    S(0);
    T("");
    D(false);
    E("");
  }, [visit.ref]);
  if (!["Completed", "Paid"].includes(visit.state)) return null;
  const given = visit.feedback;
  if (given)
    return (
      <div className="feedback">
        <small>
          {role === "patient" ? "Your rating" : "Patient rating"}:{" "}
          {"★".repeat(given.rating) + "☆".repeat(5 - given.rating)}
        </small>
      </div>
    );
  if (role !== "patient") return null;
  if (done) return <p className="feedback">{t("Thank you for your feedback.")}</p>;
  async function send(e) {
    e.preventDefault();
    E("");
    try {
      await api("feedback/" + visit.ref, { rating: stars, text });
      D(true);
      refresh?.();
    } catch (x) {
      E(x.message);
    }
  }
  return (
    <form className="feedback" onSubmit={send}>
      <b>{t("How was your visit?")}</b>
      <div className="stars" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            type="button"
            key={n}
            role="radio"
            aria-checked={stars === n}
            aria-label={n + " star" + (n > 1 ? "s" : "")}
            className={n <= stars ? "on" : ""}
            onClick={() => S(n)}
          >
            <Star />
          </button>
        ))}
      </div>
      <textarea
        maxLength={500}
        value={text}
        placeholder="Apna tajurba batayein · Tell us about your visit (English, اردو or Roman Urdu)"
        onChange={(e) => T(e.target.value)}
      />
      {err && <p className="error-text">{err}</p>}
      <button disabled={!stars}>{t("Send feedback")}</button>
    </form>
  );
}

// ---------- Family members (profile) ----------
export function Family({ api, family, changed }) {
  const [err, E] = useState("");
  const year = new Date().getFullYear();
  async function add(e) {
    e.preventDefault();
    const f = e.target;
    E("");
    try {
      await api("family", {
        name: f.member.value,
        relation: f.relation.value,
        born: Number(f.born.value),
      });
      f.reset();
      changed();
    } catch (x) {
      E(x.message);
    }
  }
  async function remove(id) {
    E("");
    try {
      await api("family", { remove: id });
      changed();
    } catch (x) {
      E(x.message);
    }
  }
  return (
    <fieldset className="family">
      <legend>
        <Users /> Family members
      </legend>
      <small>Book visits for your children, parents or spouse from this one account.</small>
      {family.map((m) => (
        <div className="row" key={m._id}>
          <span>
            <b>{m.name}</b> · {m.relation} · born {m.born}
          </span>
          <button
            type="button"
            className="soft"
            aria-label={"Remove " + m.name}
            onClick={() => remove(m._id)}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      {family.length < 10 && (
        <form className="row" onSubmit={add}>
          <input name="member" placeholder="Full name" required minLength={2} maxLength={59} />
          <select name="relation" aria-label="Relation" defaultValue="Child">
            {["Child", "Parent", "Spouse", "Sibling", "Other"].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <input
            name="born"
            type="number"
            aria-label="Birth year"
            placeholder="Birth year"
            min={year - 120}
            max={year}
            required
          />
          <button>
            <Plus /> Add
          </button>
        </form>
      )}
      {err && <p className="error-text">{err}</p>}
    </fieldset>
  );
}

// ---------- Reports: peak hours and feedback ----------
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function Heatmap({ grid, slots }) {
  const peak = Math.max(1, ...grid.flat());
  const busiest = grid
    .flatMap((row, d) => row.map((n, s) => [n, d, s]))
    .sort((a, b) => b[0] - a[0])[0];
  return (
    <div className="report-table">
      <h3>Peak hours</h3>
      <small>
        Booked visits by weekday and start time (cancelled and rejected left out).
        {busiest?.[0] > 0 &&
          " Busiest: " + weekdays[busiest[1]] + " " + slots[busiest[2]] + " (" + busiest[0] + ")."}
      </small>
      <div className="heatmap" style={{ "--cols": slots.length }}>
        <span />
        {slots.map((s) => (
          <span key={s} className="h">
            {s.endsWith(":00") ? s.slice(0, 2) : ""}
          </span>
        ))}
        {grid.map((row, d) => (
          <React.Fragment key={d}>
            <span className="d">{weekdays[d]}</span>
            {row.map((n, s) => (
              <i
                key={s}
                title={weekdays[d] + " " + slots[s] + " · " + n + " visit" + (n === 1 ? "" : "s")}
                style={{ opacity: n ? 0.15 + (0.85 * n) / peak : 0.06 }}
              />
            ))}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

export function FeedbackReport({ f }) {
  if (!f) return null;
  return (
    <div className="report-table">
      <h3>Patient feedback</h3>
      {!f.count ? (
        <p>No feedback in this range yet.</p>
      ) : (
        <>
          <div className="stats">
            {[
              ["Average rating", f.average + " ★"],
              ["Responses", f.count],
              ["Positive", f.positive],
              ["Neutral", f.neutral],
              ["Negative", f.negative],
              ["Complaints", f.complaints],
            ].map(([k, v]) => (
              <div key={k}>
                <span>{k}</span>
                <h2>{v}</h2>
              </div>
            ))}
          </div>
          <p>
            <b>What patients mention: </b>
            {Object.entries(f.topics)
              .filter(([, n]) => n)
              .sort((a, b) => b[1] - a[1])
              .map(([k, n]) => k + " (" + n + ")")
              .join(" · ") || "—"}
          </p>
          <table>
            <thead>
              <tr>
                <th scope="col">Doctor</th>
                <th scope="col">Ratings</th>
                <th scope="col">Average</th>
              </tr>
            </thead>
            <tbody>
              {f.doctors.map((d) => (
                <tr key={d.name}>
                  <th scope="row">{d.name}</th>
                  <td>{d.count}</td>
                  <td>{d.average} ★</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Latest comments</h3>
          {f.recent.map((r) => (
            <article key={r.ref} className="comment">
              <b>
                {"★".repeat(r.rating)} · {r.provider} · {r.ref}{" "}
                <em className={r.sentiment}>{r.sentiment}</em>
                {r.complaint && <em className="Cancelled">complaint → task</em>}
              </b>
              {r.text && <p dir="auto">{r.text}</p>}
            </article>
          ))}
        </>
      )}
    </div>
  );
}
