import React, { useState, useEffect, useRef } from "react";
import {
  Search,
  X,
  ArrowRight,
  CalendarDays,
  Download,
  Clock,
} from "lucide-react";
import { t, getLang } from "./i18n";
const w = (a, b) => (getLang() === "ur" ? b : a);
export function Finder({ visits, pages, nav, open }) {
  const ref = useRef(null),
    input = useRef(null);
  const [q, set] = useState("");
  function show() {
    set("");
    ref.current.showModal();
    input.current.focus();
  }
  useEffect(() => {
    function key(e) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        show();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const matches = (s) => s.toLowerCase().includes(q.trim().toLowerCase());
  const results = [
    ...pages
      .filter((p) => matches(p + " " + t(p)))
      .map((p) => ({ title: t(p), id: p, go: () => nav(p) })),
    ...visits
      .filter((v) =>
        matches(
          [
            v.ref,
            v.name,
            v.provider,
            v.department,
            v.date,
            v.token,
            v.state,
            t(v.state),
          ].join(" "),
        ),
      )
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((v) => ({
        title: v.name + " · " + v.provider,
        info: [v.ref, v.date, t(v.state)].join(" · "),
        id: v.ref,
        go: () => open(v.ref),
      })),
  ].slice(0, 20);
  const pick = (item) => {
    ref.current.close();
    item.go();
  };
  return (
    <>
      <button
        className="soft"
        title="Ctrl + K"
        aria-label={w("Search workspace", "تلاش")}
        onClick={show}
      >
        <Search />
      </button>
      <dialog
        className="lookup"
        ref={ref}
        aria-label={w("Search workspace", "تلاش")}
      >
        <div className="plan-title">
          <h3>{w("Search workspace", "تلاش")}</h3>
          <button
            className="soft"
            aria-label={w("Close", "بند کریں")}
            onClick={() => ref.current.close()}
          >
            <X />
          </button>
        </div>
        <input
          ref={input}
          type="search"
          placeholder={w(
            "Name, visit ID, token or page",
            "نام، ملاقات، ٹوکن یا صفحہ",
          )}
          value={q}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results.length) pick(results[0]);
          }}
        />
        {!results.length && <p>{w("No matches", "کوئی نتیجہ نہیں")}</p>}
        {results.map((r) => (
          <button className="hit" key={r.id} onClick={() => pick(r)}>
            <div>
              {r.title}
              <small>{r.info}</small>
            </div>
            <ArrowRight />
          </button>
        ))}
      </dialog>
    </>
  );
}
export function Passport({ visits, family, open }) {
  const [person, set] = useState("self");
  const mine = visits
    .filter((v) => (v.member || "self") === person)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const finished = mine.filter((v) => ["Completed", "Paid"].includes(v.state));
  const next = mine
    .filter((v) =>
      ["Pending", "Rescheduled", "Confirmed", "Waiting", "Consulting"].includes(
        v.state,
      ),
    )
    .at(-1);
  return (
    <div className="passport">
      <div className="plan-title">
        <h2>{w("Care history", "ملاقاتوں کی تفصیل")}</h2>
        <select
          value={person}
          onChange={(e) => set(e.target.value)}
          aria-label={w("Family member", "گھر کا فرد")}
        >
          <option value="self">{w("My records", "میری معلومات")}</option>
          {family.map((f) => (
            <option key={f._id} value={f._id}>
              {f.name} · {f.relation}
            </option>
          ))}
        </select>
      </div>
      {next && (
        <section className="plan-summary">
          <small>
            {w("Open visit", "موجودہ ملاقات")} · {t(next.state)}
          </small>
          <strong>{next.provider}</strong>
          <p>
            {next.date} · {next.time} PKT
          </p>
          <button className="soft" onClick={() => open(next.ref)}>
            {w("View visit", "ملاقات دیکھیں")}
            <ArrowRight />
          </button>
        </section>
      )}
      <p>
        {finished.length} {w("completed visits", "مکمل ملاقاتیں")} ·{" "}
        {w(
          "Open a visit to see its timeline and any prescriptions.",
          "نسخے اور تفصیل کے لیے ملاقات کھولیں۔",
        )}
      </p>
      {mine.map((v) => (
        <section key={v.ref} className="record">
          <div>
            <small>
              {v.date} · {v.time} PKT · {v.ref}
            </small>
            <h3>{v.provider}</h3>
            {v.department} · {t(v.state)}
          </div>
          <div className="row">
            {["Completed", "Paid"].includes(v.state) && (
              <a href={"/api/v1/invoice/" + v.ref}>
                <Download />
                {w("Invoice", "بل")}
              </a>
            )}
            <button className="soft" onClick={() => open(v.ref)}>
              <Clock />
              {w("Details", "تفصیل")}
            </button>
          </div>
        </section>
      ))}
    </div>
  );
}
