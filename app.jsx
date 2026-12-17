import {replay,snapshot,currentSnapshot} from "./offline";
import { guidance } from "./guidance";
import {
  HeartPulse,
  Sun,
  Baby,
  Eye,
  Smile,
  MapPin,
  UserRound,
} from "lucide-react";

import { Theme, additional, Board, Scanner, Monitor, Accounts } from "./tools";
import { Planner } from "./Planner";
import {Finder, Passport} from "./Workspace";
import { Tasks } from "./extras";
import { Profile, Reports } from "./account";
import { Prescriptions, FeedbackPanel, Verify } from "./panels";
import { t, getLang, setLang, applyModes, toggleLarge, isLarge } from "./i18n";
import React, { useState as state, useEffect as effect } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import {
  Activity,
  LayoutGrid,
  CalendarDays,
  Users,
  ReceiptText,
  MessagesSquare,
  ArrowRight,
  LogOut,
  Stethoscope,
  Clock,
  Radio,
  ChevronRight,
  X,
  ChartNoAxesCombined,
  ShieldCheck,
  Search,
  Download,
  Check,
  ChartColumn,
} from "lucide-react";
import { day } from "./domain";
import "./style.css";
import Overview from "./overview";
import "./wine.css";
import "./portal.css";
import Openings from "./Openings";
const base = "/api/v1/";
// Offline support for the reception desk (load-shedding, weak internet):
// the last desk and doctor lists are kept for this browser tab, and visit
// status changes made while offline wait in an outbox until the connection
// returns. Nothing else (sign-in, booking, QR scanning) works offline.
const OUTBOX = "clinicflow-outbox",
  cached = ["desk", "doctors"];
const store = {
  get: (k, area = sessionStorage) => {
    try {
      return JSON.parse(area.getItem(k));
    } catch {
      return null;
    }
  },
  set: (k, v, area = sessionStorage) => {
    try {
      area.setItem(k, JSON.stringify(v));
    } catch {}
  },
};
function savedDesk(){
  const data=store.get("clinicflow-desk");
  if(currentSnapshot(data,day()))return data;
  try{sessionStorage.removeItem("clinicflow-desk")}catch{}
  return null;
}
savedDesk();
const ownerKey=()=>savedDesk()?.user?.offlineKey;
const queueKey=owner=>OUTBOX+"-"+owner;
const outbox=(owner=ownerKey())=>owner?(store.get(queueKey(owner),localStorage)||[]):[];
function writeQueue(owner,items){
 try{localStorage.setItem(queueKey(owner),JSON.stringify(items))}
 catch{throw Error("Offline storage unavailable. Reconnect before changing a visit.")}
}
let syncing=false;
async function send(path, data) {
  return fetch(
    path === "health" ? "/health" : base + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
}
async function api(path, data) {
  let res;
  try {
    res = await send(path, data);
  } catch {
    // Network failure, not a server error.
    if (!data && cached.includes(path)) {
      const copy = path==="desk"?savedDesk():store.get("clinicflow-" + path);
      if(path==="desk"&&!copy)throw Error("Offline view expired. Reconnect to continue.");
      if (copy && path === "desk") {
        // Show changes waiting in the outbox on top of the saved copy.
        const waiting = Object.fromEntries(
          outbox().map((i) => [i.path.split("/")[1], i.data.state]),
        );
        return {
          ...copy,
          offline: true,
          visits: copy.visits.map((v) =>
            waiting[v.ref]
              ? { ...v, state: waiting[v.ref], actions: [], unsynced: true }
              : v,
          ),
        };
      }
      if (copy) return copy;
    }
    if (data && /^visits\/CF-[A-Z0-9]+$/.test(path) && data.state !== "Rescheduled") {
      const owner=ownerKey();
      if(!owner)throw Error("Reconnect before changing a visit.");
      writeQueue(owner,[...outbox(owner), {owner,path,data,id:crypto.randomUUID()}]);
      return { ok: true, offline: true };
    }
    throw Error("You are offline. This needs an internet connection.");
  }
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error("The clinic service is unavailable. Please try again shortly.");
  const json = await res.json();
  if(res.status===401||path==="logout"&&res.ok){
    try{for(const name of cached)sessionStorage.removeItem("clinicflow-"+name)}catch{}
  }
  if (!res.ok) throw Error(json.error);
  if (!data && cached.includes(path)){
    const entry=path==="desk"?snapshot(json,day()):json;
    store.set("clinicflow-"+path,entry);
  }
  return json;
}
// Send queued offline actions in order. Conflicts (someone else changed the
// visit meanwhile) are reported, not retried.
async function syncOutbox(){
 const owner=ownerKey(),items=outbox(owner)
 if(syncing||!items.length||!navigator.onLine)return null
 syncing=true
 try{
  const result=await replay(items,send,item=>writeQueue(owner,outbox(owner).filter(x=>x.id!==item.id)))
  return ownerKey()===owner&&(result.sent||result.conflicts.length)?result:null
 }finally{syncing=false}
}
const money = (n) => "PKR " + n.toLocaleString("en-US");
const date = (d) =>
  new Date(d + "T12:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Karachi",
  });
const icons = {
  Overview: LayoutGrid,
  Visits: CalendarDays,
  Passport: ShieldCheck,
  Doctors: Stethoscope,
  Invoices: ReceiptText,
  Activity: Activity,
  Assistant: MessagesSquare,
  "Queue planning": ChartNoAxesCombined,
  Tasks: ShieldCheck,
  ...additional,
  Reports: ChartColumn,
  Profile: UserRound,
};
function Brand() {
  return (
    <strong className="brand">
      <img src="/clinicflow.png" alt="" width="42" height="42" />
      ClinicFlow <small>AI</small>
    </strong>
  );
}
const roles = [
  ["patient0", "Patient", "Book and track"],
  ["reception", "Reception", "Approve and check in"],
  ["doctor0", "Doctor", "Run consultations"],
  ["admin", "Admin", "Review and audit"],
];
const specialties = [
  ["General care", Stethoscope, "#e2f3ef", "#126c65"],
  ["Cardiology", HeartPulse, "#ffe6eb", "#a53154"],
  ["Dermatology", Sun, "#ffedda", "#995219"],
  ["Pediatrics", Baby, "#eee7fc", "#6945a0"],
  ["Dentistry", Smile, "#e3efff", "#2f5d95"],
  ["Eye care", Eye, "#f8e6f1", "#9a417a"],
];
function Availability({ d, when, pick, compact=false }) {
  const [expanded,expand]=state(false);
  const [slots, S] = state(null);
  effect(() => {
    let active = true;
    S(null);
    api("slots?doctor=" + d.id + "&date=" + when)
      .then((s) => active && S(s))
      .catch(() => active && S(false));
    return () => {
      active = false;
    };
  }, [when, d.id]);
  return (
    <div className={compact?"clinicCard":"provider"}>
      {compact&&<div className="monogram" aria-hidden="true">{d.name.replace(/^Dr\.?\s+/i,"").split(/\s+/).slice(0,2).map(n=>n[0]).join("")}</div>}
      <h3>{d.name}</h3>
      <p>
        {t(d.department)} · 30 min · PKR {d.fee.toLocaleString("en-US")}
      </p>
      {slots === null
        ? t("Checking openings…")
        : slots === false
          ? t("Unable to check availability.")
          : !slots.length
            ? t("No openings on this date.")
            : slots.slice(0,compact&&!expanded?4:slots.length).map((t) => (
                <button
                  className="soft"
                  key={t}
                  onClick={() =>
                    pick({
                      start: d.id,
                      requestDate: when,
                      requestTime: t,
                      name: d.name,
                    })
                  }
                >
                  {t}
                </button>
              ))}
      {compact&&slots?.length>4&&<button className="moreTimes" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?(getLang()==="ur"?"کم دکھائیں":"Show fewer"):"+"+(slots.length-4)+(getLang()==="ur"?" مزید":" more")}</button>}
    </div>
  );
}
function Login({ submit, health, err, clear }) {
  const [panel, P] = state(""),
    [mode, set] = state("login"),
    [docs, D] = state([]),
    [query, Q] = state(""),
    [sort,sortBy]=state("name"),[fee,maxFee]=state(""),[,redraw]=state(0),
    [when, W] = state(day(1)),
    [choice, C] = state(null),
    [loading, L] = state(false),
    [failed, F] = state(false),
    [tries, R] = state(0);
  const modal = React.useRef(null),
    destination = React.useRef("Overview");
  effect(() => {
    let active = true;
    L(true);
    F(false);
    api("doctors")
      .then((ds) => active && D(ds))
      .catch(() => active && F(true))
      .finally(() => active && L(false));
    return () => {
      active = false;
    };
  }, [tries]);
  effect(() => {
    if (panel) {
      modal.current.showModal();
      modal.current.scrollTop = 0;
      modal.current.querySelector("input")?.focus();
    } else modal.current.close();
  }, [panel]);
  function open(p) {
    clear();
    P(p);
  }
  function login(c = null, page = "Overview") {
    destination.current = page;
    C(c);
    set("login");
    open("account");
  }
  function run(data) {
    return submit(data, choice, destination.current);
  }
  const shownSpecialties=docs.length?[...new Set(docs.map(d=>d.department))].map(name=>specialties.find(x=>x[0]===name)||[name,Stethoscope,"#e2f3ef","#126c65"]):specialties
  const matches = docs.filter((d) =>
    (!fee||d.fee<=Number(fee))&&(d.name + " " + d.department+" "+t(d.department))
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  ).sort((a,b)=>sort==="fee"?a.fee-b.fee:a.name.localeCompare(b.name));
  const finder = (
    <form
      className="finder"
      onSubmit={(e) => {
        e.preventDefault();
        open("search");
      }}
    >
      <div>
        <Search />
        <input
          aria-label={t("Doctor or specialty")}
          value={query}
          onChange={(e) => Q(e.target.value)}
          placeholder={t("Doctor or specialty")}
        />
      </div>
      <div>
        <CalendarDays />
        <input
          aria-label={t("Appointment date")}
          type="date"
          required
          min={day()}
          max={day(30)}
          value={when}
          onChange={(e) => W(e.target.value)}
        />
      </div>
      <button>
        {t("Find a doctor")} <ArrowRight />
      </button>
    </form>
  );
  return (
    <div className="portal">
      <div className="topbar wrap">
        <Brand />
        <div className="links">
          <button onClick={() => open("search")}>{t("Find a doctor")}</button>
          <button
            onClick={() =>
              document.getElementById("specialties").scrollIntoView()
            }
          >
            {t("Specialties")}
          </button>
          <button onClick={() => login(null, "Visits")}>{t("My visits")}</button>
          <button onClick={() => open("help")}>{t("Help")}</button>
        </div>
        <div className="account">
        <button className="soft switch-lang" lang={getLang()==="ur"?"en":"ur"} onClick={()=>{setLang(getLang()==="ur"?"en":"ur");redraw(n=>n+1)}}>{getLang()==="ur"?"EN":"اردو"}</button>
          <button
            className="soft"
            aria-label="Ask ClinicFlow"
            title="Ask ClinicFlow"
            onClick={() => open("assistant")}
          >
            <MessagesSquare />
          </button>
          <Theme />
          <button onClick={() => login()}>
            <UserRound /> {t("Sign in")}
          </button>
        </div>
      </div>
      <div className="cover wrap">
        <img
          className="consult"
          src="/consultation.webp"
          alt=""
          fetchPriority="high"
        />
        <div className="copy">
          <div className="place">
            <MapPin /> {t("Islamabad, Pakistan")}
          </div>
          <h1>
            {t("Better care,")}
            <br />
            <em>{t("closer to home.")}</em>
          </h1>
          <p>
            {t("Find a doctor, compare fees and choose a time that works for you.")}
          </p>
        </div>
        {finder}
        <div className="hours">
          <Clock /> {t("Daily 9 am – 7 pm")} <i /> {t("Break 1 – 2 pm")} <i /> PKT
        </div>
      </div>
      <div className="wrap browse" id="specialties">
        <div className="heading">
          <h2>{t("Browse by specialty")}</h2>
          <button
            onClick={() => {
              Q("");maxFee("");
              open("search");
            }}
          >
            {t("View all doctors")} <ArrowRight />
          </button>
        </div>
        <div className="specialties" style={{"--count":Math.min(6,shownSpecialties.length)}}>
          {shownSpecialties.map(([name, Icon, bg, color]) => (
            <button
              key={name}
              onClick={() => {
                Q(t(name));maxFee("");
                open("search");
              }}
            >
              <b style={{ background: bg, color }}>
                <Icon />
              </b>
              {t(name)}
            </button>
          ))}
        </div>
      </div>
      <Openings docs={docs} Availability={Availability} pick={login} help={()=>open("assistant")}/>
      <div className="wrap services">
        {[
          [
            CalendarDays,
            "My visits",
            "Track your queue position or change a visit.",
            () => login(null, "Visits"),
          ],
          [
            MessagesSquare,
            "Ask the front desk",
            "Get help in English or Urdu.",
            () => open("assistant"),
          ],
          [
            ReceiptText,
            "Invoices",
            "View and download your visit invoices.",
            () => login(null, "Invoices"),
          ],
        ].map(([Icon, title, desc, action]) => (
          <button key={title} onClick={action}>
            <Icon />
            <div>
              {t(title)}
              <small>{t(desc)}</small>
            </div>
            <ChevronRight />
          </button>
        ))}
      </div>
      <div className="wrap bottom">
        <Brand />
        <small>{t("Islamabad, Pakistan")} · {t("Daily 9 am – 7 pm")} PKT</small>
        <button onClick={() => open("help")}>{t("Hours & FAQs")}</button>
      </div>
      <dialog
        ref={modal}
        aria-label={panel || "ClinicFlow"}
        onCancel={() => open("")}
        onClick={(e) => {
          if (e.target === modal.current) open("");
        }}
      >
        <div className="sheet">
          <button
            className="dismiss soft"
            aria-label="Close"
            onClick={() => open("")}
          >
            <X />
          </button>
          {panel === "search" && (
            <>
              <h2>{t("Find a doctor")}</h2>
              {finder}
              <div className="price-filters">
              <select aria-label={t("Sort by")} value={sort} onChange={e=>sortBy(e.target.value)}><option value="name">{t("Doctor name")}</option><option value="fee">{t("Lowest fee first")}</option></select>
              <input inputMode="numeric" type="number" min="0" placeholder={t("Max fee (PKR)")} aria-label={t("Max fee (PKR)")} value={fee} onChange={e=>maxFee(e.target.value)}/>
              </div>
              <div aria-live="polite">
                {loading ? (
                  "Loading doctors…"
                ) : failed ? (
                  <div className="notice">
                    The appointment service is temporarily unavailable.{" "}
                    <button className="link" onClick={() => R(tries + 1)}>
                      Try again
                    </button>
                  </div>
                ) : !docs.length ? (
                  "No doctors are listed yet."
                ) : !matches.length ? (
                  <div>
                    {t("No matches.")}{" "}
                    <button className="link" onClick={() => {Q("");maxFee("")}}>
                      {t("Show all doctors")}
                    </button>
                  </div>
                ) : when >= day() && when <= day(30) ? (
                  <>
                    <p>{t("Choose a time")} · {date(when)} · PKT</p>
                    {matches.map((d) => (
                      <Availability key={d.id} d={d} when={when} pick={login} />
                    ))}
                  </>
                ) : (
                  "Choose a date within the next 30 days."
                )}
              </div>
            </>
          )}
          {panel === "assistant" && <Assistant health={health} book={login} />}
          {panel === "help" && (
            <>
              <h2>{t("Hours & FAQs")}</h2>
              <p>
                Open daily in Islamabad from 9 am to 7 pm PKT, with a break from
                1 to 2 pm.
              </p>
              <details>
                <summary>How do I book a visit?</summary>Choose a doctor and
                time, then sign in or register. Review your request and send it
                to reception for approval.
              </details>
              <details>
                <summary>Where can I track my visit?</summary>Sign in and open
                Visits to check your appointment status or see your position in
                the queue.
              </details>
              <details>
                <summary>What information should I share?</summary>Use an alias
                and keep personal and medical information private. Updates may
                be sent by email. Assistant questions may be sent to an AI
                provider.
              </details>
              <button onClick={() => open("search")}>{t("Find a doctor")}</button>
            </>
          )}
          {panel === "account" && failed && (
            <>
              <h2>Sign-in unavailable</h2>
              <p role="alert">
                Account services are temporarily unavailable. Please try again
                later.
              </p>
              <button onClick={() => window.location.reload()}>
                Retry connection
              </button>
            </>
          )}
          {panel === "account" && !failed && (
            <>
              {choice && (
                <p>
                  {choice.name} · {date(choice.requestDate)} at{" "}
                  {choice.requestTime} PKT
                  <br />
                  Sign in to review your request. This time is not reserved yet.
                </p>
              )}
              {err && <p role="alert">{err}</p>}
              <h2>
                {mode === "register"
                  ? t("Create patient account")
                  : mode === "login"
                    ? t("Welcome back")
                    : t("Account recovery")}
              </h2>
              <form
                key={mode}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const result = await run({
                    ...Object.fromEntries(new FormData(e.target)),
                    mode,
                  });
                  if (result && mode === "forgot") set("reset");
                }}
              >
                {mode === "register" && (
                  <input placeholder={t("Full name")} name="name" required />
                )}
                <input
                  type="email"
                  name="email"
                  placeholder={t("Email address")}
                  required
                />
                {mode === "reset" && (
                  <input
                    name="code"
                    required
                    placeholder={t("Email recovery code")}
                  />
                )}
                {mode !== "forgot" && (
                  <input
                    type="password"
                    required
                    minLength="8"
                    name="password"
                    placeholder={t("Password · 8+ characters")}
                  />
                )}
                <button>
                  {t("Continue")} <ArrowRight />
                </button>
              </form>
              <div className="row">
                {["login", "register", "forgot"]
                  .filter((x) => x !== mode)
                  .map((x) => (
                    <button
                      key={x}
                      className="link"
                      onClick={() => {
                        clear();
                        set(x);
                      }}
                    >
                      {t(
                        {
                          login: "Sign in",
                          register: "Register patient",
                          forgot: "Forgot password?",
                        }[x]
                      )}
                    </button>
                  ))}
              </div>
              {health.demo && (
                <>
                  <hr />
                  <label>LOCAL ACCESS</label>
                  <div className="roles">
                    {roles.map(([id, name, desc]) => (
                      <button
                        key={id}
                        className="soft"
                        onClick={() =>
                          run({ mode: "demo", email: id + "@demo.test" })
                        }
                      >
                        <b>{name}</b>
                        <small>{desc}</small>
                      </button>
                    ))}
                  </div>
                  <details>
                    <summary>More doctors</summary>
                    {docs.slice(1).map((d) => (
                      <button
                        className="link"
                        key={d.id}
                        onClick={() =>
                          run({
                            mode: "demo",
                            email: "doctor" + d.id + "@demo.test",
                          })
                        }
                      >
                        {d.name}
                      </button>
                    ))}
                  </details>
                </>
              )}
            </>
          )}
        </div>
      </dialog>
    </div>
  );
}
function Booking({
  docs,
  desk,
  close,
  save,
  visit,
  start,
  requestDate,
  requestTime,
}) {
  const [doctor, D] = state(visit?.doctor ?? start ?? docs[0]?.id ?? 0),
    [when, W] = state(requestDate || day(1)),
    [time, T] = state(""),
    [slots, S] = state([]),
    [patient, P] = state(desk.patients[0]?.email),
    [member, M] = state(""),
    [review, R] = state(false);
  const doc = docs.find((d) => d.id === doctor);
  // Family members of the account the visit is booked on.
  const family =
    (desk.patients.length
      ? desk.patients.find((p) => p.email === patient)?.family
      : desk.family) || [];
  const person = family.find((f) => f._id === member);
  effect(() => {
    let on = true;
    S([]);
    T("");
    api("slots?doctor=" + doctor + "&date=" + when)
      .then((s) => {
        if (on) {
          S(s);
          if (
            doctor === start &&
            when === requestDate &&
            s.includes(requestTime)
          )
            T(requestTime);
        }
      })
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [when, doctor]);
  return (
    <section className="booking">
      <div className="row">
        <h2>
          {t(
            review
              ? "Check your details"
              : visit
                ? "Move appointment"
                : "Book a visit",
          )}
        </h2>
        <button className="soft" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {!review ? (
        <>
          {desk.patients.length > 0 && !visit && (
            <label>
              {t("Patient")}
              <select
                value={patient}
                onChange={(e) => {
                  P(e.target.value);
                  M("");
                }}
              >
                {desk.patients.map((p) => (
                  <option key={p.email} value={p.email}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {family.length > 0 && !visit && (
            <label>
              {t("Who is this visit for?")}
              <select value={member} onChange={(e) => M(e.target.value)}>
                <option value="">
                  {desk.patients.length
                    ? desk.patients.find((p) => p.email === patient)?.name +
                      " (account holder)"
                    : t("Myself") + " · " + desk.user.name}
                </option>
                {family.map((f) => (
                  <option key={f._id} value={f._id}>
                    {f.name} · {f.relation}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t("Clinician")}
            <select
              disabled={!!visit}
              value={doctor}
              onChange={(e) => D(+e.target.value)}
            >
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} · {d.department}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Date · Pakistan time")}
            <input
              type="date"
              value={when}
              onChange={(e) => W(e.target.value)}
              min={day()}
              max={day(30)}
            />
          </label>
          <p>{t("Available starts · 30 minutes")}</p>
          <div className="slots">
            {slots.map((t) => (
              <button
                className={time === t ? "" : "soft"}
                key={t}
                onClick={() => T(t)}
              >
                {t}
              </button>
            ))}
            {!slots.length && t("No openings. Try another date.")}
          </div>
        </>
      ) : (
        <p>
          {visit?.name ||
            person?.name ||
            desk.patients.find((p) => p.email === patient)?.name ||
            desk.user.name}
          {person && " · " + person.relation}
          <br />
          {doc?.name} · {doc?.department}
          <br />
          {when} at {time} PKT
          <br />
          30 minutes · {money(doc?.fee || 0)}
          <br />
          {t("Reception will review this request.")}
        </p>
      )}
      <div className="row">
        {review ? (
          <button className="soft" onClick={() => R(false)}>
            {t("Edit")}
          </button>
        ) : (
          <b>{money(doc?.fee || 0)}</b>
        )}
        <button
          disabled={!time}
          onClick={() =>
            review
              ? save({
                  date: when,
                  time,
                  doctor,
                  patient,
                  ...(member ? { member } : {}),
                })
              : R(true)
          }
        >
          {t(review ? "Confirm request" : "Review")}
          <ArrowRight />
        </button>
      </div>
    </section>
  );
}
function Assistant({ health, book }) {
  const [msgs, M] = state([]),
    [busy, B] = state(false),
    [context, C] = state({});
  async function ask(message) {
    if (!message.trim() || busy) return;
    B(true);
    let answer;
    try {
      answer = await api("assistant", { message, context });
      if (answer.context) C(answer.context);
    } catch {
      const fallback = await guidance(message.slice(0, 400));
      answer =
        fallback.answer && !fallback.handoff
          ? fallback
          : {
              ur: fallback.ur,
              answer: fallback.ur
                ? "آن لائن بکنگ فی الحال دستیاب نہیں ہے۔"
                : "Live availability is temporarily unavailable. I can still help with clinic hours and visit instructions.",
            };
    }
    M([...msgs, [message, answer]]);
    B(false);
  }
  return (
    <section>
      <h2>{t("Front desk")}</h2>
      <p>
        {t("Ask about hours or visits. Keep personal and medical details private.")}
      </p>
      <div className="row">
        {[
          "Opening hours",
          "Dermatology",
          "Dentistry",
          "Track my visit",
          "دانتوں کا ڈاکٹر",
        ].map((q) => (
          <button className="soft" key={q} onClick={() => ask(t(q))}>
            {t(q)}
          </button>
        ))}
      </div>
      {msgs.map(([q, a], i) => (
        <article key={i}>
          <b>{q}</b>
          <p dir={a.ur ? "rtl" : "auto"}>{a.answer}</p>
          <div className="actions">
            {a.departments?.map((d) => (
              <button key={d} className="soft" onClick={() => ask(d)}>
                {d}
              </button>
            ))}
          </div>
          {a.choices?.map((c) => (
            <div key={c.doctor}>
              <b>
                {c.provider} · PKR {c.fee}
              </b>
              <div className="actions">
                {book ? (
                  c.slots.map((t) => (
                    <button
                      key={t}
                      onClick={() =>
                        book({
                          start: c.doctor,
                          requestDate: c.date,
                          requestTime: t,
                        })
                      }
                    >
                      {t}
                    </button>
                  ))
                ) : (
                  <small>{c.slots.join(", ")} · Sign in to book.</small>
                )}
              </div>
            </div>
          ))}
        </article>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(e.target.question.value);
          e.target.reset();
        }}
      >
        <input
          name="question"
          placeholder={t("Try Dermatology followed by YYYY-MM-DD")}
        />
        <button>{busy ? t("Checking…") : t("Ask the desk")}</button>
      </form>
      {book && (
        <button className="soft" onClick={() => book({})}>
          {t("Book a visit")}
        </button>
      )}
    </section>
  );
}
const labels = {
  Paid: "Record cash",
  Consulting: "Start consultation",
  Waiting: "Check in",
  Confirmed: "Approve",
  Cancelled: "Cancel",
  Rejected: "Reject",
  Absent: "No show",
  Completed: "Complete visit",
  Rescheduled: "Reschedule",
};
function App() {
  const [desk, setDesk] = state(),
    [docs, setDocs] = state([]),
    [health, H] = state({}),
    [page, setPage] = state("Overview"),
    [focus, F] = state(""),
    [filter, Q] = state(""),
    [status, Z] = state(""),
    [booking, B] = state(null),
    [err, E] = state(""),
    [live, L] = state(false),
    [action, A] = state(null),
    [period, periodSet] = state(7),
    [, rerender] = state(0),
    [pendingSync, PS] = state(outbox().length),
    [online, ON] = state(navigator.onLine),
    [syncNote, SN] = state("");
  const user = desk?.user,
    role = user?.role,
    staff = ["admin", "reception"].includes(role);
  effect(()=>{
    if(!role)return;
    const copy=savedDesk();
    if(!copy)return;
    const timer=setTimeout(()=>{
      if(!savedDesk() && desk.offline) setDesk(null);
    },Math.max(0,copy.expires-Date.now()+5));
    return ()=>clearTimeout(timer);
  },[desk]);
  function nav(p) {
    setPage(p);
    Q("");
    Z("");
    B(null);
    A(null);
    E("");
  }
  async function load(initial = false) {
    try {
      const d = await api("desk");
      setDesk(d);
      PS(outbox().length);
      setDocs(await api("doctors"));
      if (!d.offline && outbox().length) await sync();
    } catch (e) {
      if (e.message === "Please sign in" || e.message.startsWith("Offline view expired")) setDesk(null);
      else if (initial !== true) E(e.message);
    }
  }
  async function sync() {
    const r = await syncOutbox();
    PS(outbox().length);
    if (!r) return;
    SN(
      "Synced " +
        r.sent +
        " offline action" +
        (r.sent === 1 ? "" : "s") +
        (r.conflicts.length
          ? ". Review the current visit before retrying · " + r.conflicts.join("; ")
          : "."),
    );
    setDesk(await api("desk"));
  }
  effect(() => {
    applyModes();
    const up = () => {
      ON(true);
      load();
    };
    const down = () => { ON(false); load(); };
    addEventListener("online", up);
    addEventListener("offline", down);
    return () => {
      removeEventListener("online", up);
      removeEventListener("offline", down);
    };
  }, []);
  effect(() => {
    api("health")
      .then((h) => {
        H(h);
        if (h.widget) {
          const chatUrl = h.chatUrl || "http://localhost:13000";
          const s = document.createElement("script");
          s.src = chatUrl + "/packs/js/sdk.js";
          s.onload = () =>
            window.chatwootSDK.run({
              websiteToken: h.widget,
              baseUrl: chatUrl,
            });
          document.head.appendChild(s);
        }
      })
      .catch(() => H({ polling: true }));
    load(true);
  }, []);
  effect(() => {
    if (!role || health.polling === undefined) return;
    if (health.polling) {
      const refreshVisible=()=>{ if(!document.hidden)load(); };
      const timer = setInterval(refreshVisible, 5000);
      document.addEventListener("visibilitychange",refreshVisible);
      return () => {
        clearInterval(timer);
        document.removeEventListener("visibilitychange",refreshVisible);
      };
    }
    const socket = io();
    socket.on("connect", () => {
      L(true);
      load();
    });
    socket.on("refresh", load);
    socket.on("disconnect", () => L(false));
    const poll = setInterval(load, 8000);
    return () => {
      clearInterval(poll);
      socket.close();
    };
  }, [role, health.polling]);
  async function run(path, data, after) {
    try {
      E("");
      const result = await api(path, data);
      if (result?.offline) {
        // Show the change now; it is sent when the connection returns.
        const ref = path.split("/")[1];
        setDesk((d) => ({
          ...d,
          visits: d.visits.map((v) =>
            v.ref === ref
              ? { ...v, state: data.state, actions: [], unsynced: true }
              : v,
          ),
        }));
        PS(outbox().length);
        after?.(result);
        return result;
      }
      await load();
      after?.(result);
      return result;
    } catch (e) {
      E(e.message);
    }
  }
  const error = err && (
    <button className="error" role="alert" onClick={() => E("")}>
      {err} ×
    </button>
  );
  if (!desk)
    return (
      <>
        <Login
          err={err}
          clear={() => E("")}
          submit={(data, choice, target) =>
            run("session", data, (u) => {
              if (u.role) {
                nav(
                  u.role === "doctor" && target === "Invoices"
                    ? "Overview"
                    : target,
                );
                if (choice && u.role === "patient") B(choice);
              }
            })
          }
          health={health}
        />
      </>
    );
  const all = desk.visits,
    canBook = !desk.offline && role !== "doctor",
    billed = (v) => ["Paid", "Completed"].includes(v.state);
  const pages=Object.entries(icons).filter(([title])=>!(title==="Passport"&&role!=="patient")&& !((role === "doctor" && title === "Invoices") ||
            (["Directory", "Reports"].includes(title) && role !== "admin") ||
            (!staff &&
              ["Tasks", "Queue planning", ...Object.keys(additional)].includes(
                title,
              ))));
  const openVisit=ref=>{nav("Visits");F(ref);Q(ref)};
  const rows = all
    .filter(
      (v) =>
        (page !== "Invoices" || billed(v)) &&
        (!status || status === v.state) &&
        [v.name, v.ref, v.provider, v.date, v.department]
          .join(" ")
          .toLowerCase()
          .includes(filter.toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(b.date >= day()) - Number(a.date >= day()) ||
        (a.date >= day() ? 1 : -1) *
          (a.date + a.time).localeCompare(b.date + b.time),
    );
  const selected = rows.find((v) => v.ref === focus) || rows[0];
  const revenue = all.reduce((n, v) => n + (v.state === "Paid" ? v.fee : 0), 0);
  const days = Array.from({ length: period }, (_, i) => day(1 + i - period));
  const counts = days.map(
    (d) => all.filter((v) => v.date === d && billed(v)).length,
  );
  const peak = Math.max(...counts, 1);
  const stats = [
    [t("Today"), all.filter((v) => v.date === day()).length, CalendarDays],
    [t("For review"), all.filter((v) => v.state === "Pending").length, Clock],
    [t("Waiting"), all.filter((v) => v.state === "Waiting").length, Users],
    [
      staff ? t("Cash recorded") : t("Completed"),
      staff ? money(revenue) : all.filter(billed).length,
      ChartNoAxesCombined,
    ],
  ];
  const book = () => B({});
  const save = (data) =>
    run(
      booking.visit ? "visits/" + booking.visit.ref : "visits",
      { ...data, revision: booking.visit?.revision, state: "Rescheduled" },
      (r) => {
        nav("Visits");
        F(r.ref || booking.visit?.ref);
      },
    );
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          [
            "Visit,Date,Time,Department,Status,FeePKR",
            ...rows.map((v) =>
              [v.ref, v.date, v.time, v.department, v.state, v.fee].join(","),
            ),
          ].join("\n"),
        ],
        { type: "text/csv" },
      ),
    );
    a.download = "clinicflow.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div className="shell">
      {error}
      <aside>
        <Brand />
        <div className="identity">
          <i>
            {user.name
              .split(" ")
              .map((w) => w[0])
              .slice(0, 2)
              .join("")}
          </i>
          <div>
            <b>{user.name}</b>
            <small>{role}</small>
          </div>
        </div>
        <nav>
          {pages.map(([title, Icon]) => (
              <button
                key={title}
                className={title === page ? "active" : ""}
                onClick={() => nav(title)}
              >
                <Icon />
                {t(title)}
                {title === "Visits" && stats[1][1] > 0 && (
                  <em>{stats[1][1]}</em>
                )}
              </button>
            ),
          )}
        </nav>
        <footer>
          <label>{t("CLINIC HOURS")}</label>
          <p>
            {t("Daily · 9 am–7 pm PKT")}
            <br />
            {t("Break · 1–2 pm")}
          </p>
        </footer>
      </aside>
      <main>
        <header>
          <div>
            <h2>
              {page === "Overview"
                ? t("Welcome back") +
                  ", " +
                  (role === "admin" ? "Admin" : user.name.split(" ")[0])
                : t(page)}
            </h2>
            <small>
              {date(day())} · {t("Islamabad · Pakistan time")}
            </small>
          </div>
          <div className="row">
            <button
              className="soft"
              lang={getLang() === "ur" ? "en" : "ur"}
              title="اردو / English"
              onClick={() => {
                setLang(getLang() === "ur" ? "en" : "ur");
                rerender((n) => n + 1);
              }}
            >
              {getLang() === "ur" ? "English" : "اردو"}
            </button>
            <button
              className="soft"
              aria-pressed={isLarge()}
              title={t(isLarge() ? "Normal text" : "Large text")}
              onClick={() => {
                toggleLarge();
                rerender((n) => n + 1);
              }}
            >
              {isLarge() ? "A−" : "A+"}
            </button>
            <Finder visits={all} pages={pages.map(([name])=>name)} nav={nav} open={openVisit}/>
            <Theme />
            <span className="live">
              <Radio />
              {!online || desk.offline ? "Offline" : t(live ? "Live" : "Polling")}
            </span>
            <button
              className="soft"
              title="Sign out"
              onClick={() => {
                if (outbox().length)
                  return E(
                    "Connect to the internet to send " +
                      outbox().length +
                      " offline action(s) before signing out.",
                  );
                run("logout", {}, () => {
                  try {
                    sessionStorage.clear();
                  } catch {}
                  PS(0);SN("");nav("Overview");
                  F("");
                  setDesk(null);
                });
              }}
            >
              <LogOut />
              {t("Exit")}
            </button>
          </div>
        </header>
        {desk.user?.role !== "patient" && store.get(OUTBOX,localStorage)?.length > 0 && <p role="alert" className="offline off">Older offline changes on this device need staff review. Check visit statuses before reapplying them.</p>}
        {(!online || desk.offline || pendingSync > 0 || syncNote) && (
          <p className={"offline" + (!online || desk.offline ? " off" : "")} role="status">
            {!online || desk.offline
              ? "Offline · Today's active visits by reference only. This view expires after 15 minutes. Pending status changes sync on reconnect."
              : ""}
            {pendingSync > 0 && " " + pendingSync + " action(s) waiting to sync."}
            {syncNote && (
              <>
                {" "}
                {syncNote}{" "}
                <button className="soft" onClick={() => SN("")}>
                  ×
                </button>
              </>
            )}
          </p>
        )}
        {booking ? (
          <Booking
            {...booking}
            docs={docs}
            desk={desk}
            close={() => B(null)}
            save={save}
          />
        ) : page === "Scanner" && staff ? (
          <Scanner
            api={api}
            open={async (ref) => {
              nav("Visits");
              F(ref);
              Q(ref);
              await load();
            }}
          />
        ) : page === "Board" && staff ? (
          <Board visits={all} />
        ) : page === "Directory" && role === "admin" ? (
          <Accounts api={api} load={load} />
        ) : page === "Reports" && role === "admin" ? (
          <Reports api={api} />
        ) : page === "Profile" ? (
          <Profile api={api} load={load} />
        ) : page === "Operations" && staff ? (
          <Monitor
            visits={all}
            health={health}
            run={run}
            admin={role === "admin"}
          />
        ) : page === "Passport" && role==="patient" ? (<Passport visits={all} family={desk.family||[]} open={openVisit}/>) : page === "Queue planning" && staff ? (
          <Planner visits={all} docs={docs} />
        ) : page === "Tasks" ? (
          <Tasks run={run} desk={desk} />
        ) : page === "Assistant" ? (
          <Assistant
            health={health}
            book={canBook && ((choice) => B(choice))}
          />
        ) : page === "Doctors" ? (
          <div className="cards">
            {docs.map((d) => (
              <section key={d.id}>
                <Stethoscope />
                <h3>{d.name}</h3>
                <p>
                  {d.department} · {money(d.fee)}
                </p>
                {canBook && (
                  <button onClick={() => B({ start: d.id })}>Book visit</button>
                )}
                {(role === "admin" || user.doctor === d.id) && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const date = e.target.date.value;
                      run("schedule", {
                        id: d.id,
                        date,
                        open: d.off.includes(date),
                      });
                    }}
                  >
                    <small>Days off: {d.off.join(", ") || "None"}</small>
                    <input
                      type="date"
                      name="date"
                      min={day()}
                      max={day(30)}
                      required
                    />
                    <button className="soft">Toggle day off</button>
                  </form>
                )}
              </section>
            ))}
          </div>
        ) : (
          <>
            {page === "Overview" && (
              <Overview
                visits={all}
                stats={stats}
                role={role}
                book={canBook ? book : null}
                nav={nav}
                open={(ref) => {
                  nav("Visits");
                  F(ref);
                  Q(ref);
                }}
              />
            )}
            {page === "Activity" ? (
              <section>
                <h3>Visit timeline · {health.automation} delivery</h3>
                {staff && (
                  <p>
                    Open human handoffs:{" "}
                    {desk.support.map((s) => "#" + s.conversation).join(", ") ||
                      "None"}
                  </p>
                )}
                {all
                  .flatMap((v) => v.history.map((h) => ({ ...h, ref: v.ref })))
                  .sort((a, b) => b.at.localeCompare(a.at))
                  .map((h, i) => (
                    <article key={i}>
                      <b>
                        {h.ref} · {h.state}
                      </b>
                      <p>
                        {h.actor} {h.note} ·{" "}
                        {new Date(h.at).toLocaleString("en-GB", {
                          timeZone: "Asia/Karachi",
                        })}{" "}
                        PKT · {h.delivery}
                      </p>
                      {role === "admin" && h.delivery === "Failed" && (
                        <button onClick={() => run("retry", { id: h._id })}>
                          Retry
                        </button>
                      )}
                    </article>
                  ))}
              </section>
            ) : (
              <>
                <div className="columns">
                  <section>
                    <div className="row">
                      <h3>
                        {t(page === "Invoices" ? "Billing register" : "Visit board")}{" "}
                        · {rows.length}
                      </h3>
                      {staff && (
                        <button className="soft" onClick={download}>
                          <Download /> CSV
                        </button>
                      )}
                      {page === "Visits" && canBook && (
                        <button onClick={() => book({})}>{t("Book visit")}</button>
                      )}
                    </div>
                    <div className="tools">
                      <input
                        value={filter}
                        placeholder={t("Search by name, date or reference")}
                        onChange={(e) => Q(e.target.value)}
                      />
                      <select
                        aria-label="Status"
                        value={status}
                        onChange={(e) => Z(e.target.value)}
                      >
                        <option value="">{t("All states")}</option>
                        {[...new Set(all.map((v) => v.state))].map((s) => (
                          <option key={s} value={s}>
                            {t(s)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="list">
                      {rows.map((v) => (
                        <button
                          className={
                            "visit " + (v === selected ? "chosen" : "")
                          }
                          key={v.ref}
                          onClick={() => {
                            F(v.ref);
                            A(null);
                          }}
                        >
                          <div>
                            <b>{v.time}</b>
                            <small>{date(v.date)}</small>
                          </div>
                          <div>
                            <b>{role === "patient" ? v.provider : v.name}</b>
                            <small>
                              {v.department} · {v.ref}
                              {v.relation &&
                                (role === "patient"
                                  ? " · for " + v.name
                                  : " · " + v.relation)}
                            </small>
                          </div>
                          <em className={v.state}>
                            {t(v.state)}
                            {v.unsynced && " ⟳"}
                          </em>
                          <ChevronRight />
                        </button>
                      ))}
                      {!rows.length && <p>{t("No matching visits.")}</p>}
                    </div>
                  </section>
                  {selected && (
                    <section className="detail">
                      <label>
                        {t("VISIT PASSPORT")} / {selected.ref}
                      </label>
                      <h2>
                        {selected.name}
                        {selected.relation && (
                          <small> · {selected.relation}</small>
                        )}
                      </h2>
                      <p dir="ltr" className="facts">
                        {selected.provider} · {selected.department}
                        <br />
                        {selected.date} · {selected.time} PKT ·{" "}
                        {money(selected.fee)}
                      </p>
                      {selected.state === "Confirmed" && role !== "doctor" && (
                        <details className="pass">
                          <summary>
                            {t("Check-in pass")} · {selected.token}
                          </summary>
                          <img
                            width="174"
                            height="174"
                            alt="Reception check-in code"
                            src={
                              base +
                              "pass/" +
                              selected.ref +
                              "?v=" +
                              selected.revision
                            }
                          />
                          <a
                            download={selected.ref + ".png"}
                            href={base + "pass/" + selected.ref}
                          >
                            {t("Save QR pass")}
                          </a>
                        </details>
                      )}
                      {selected.queue && (
                        <div className="estimate">
                          <b>
                            {selected.token} · {t("Queue #")}
                            {selected.queue.position} · ~{selected.queue.minutes}{" "}
                            {t("min")}
                          </b>
                          <small>
                            {t("Based on this doctor's recent consultation times")}{" "}
                            (~{selected.queue.duration} {t("min")})
                            {selected.state==="Waiting"&&<small>{getLang()==="ur"?"متوقع وقت":"Estimated start"} · {new Date(Date.now()+selected.queue.minutes*60000).toLocaleTimeString("en-GB",{timeZone:"Asia/Karachi",hour:"2-digit",minute:"2-digit"})} PKT</small>}
                            {selected.alerted &&
                              " · “Your turn is near” email sent"}
                          </small>
                        </div>
                      )}
                      {selected.history.map((h, i) => (
                        <div className="step" key={i}>
                          <Check />
                          <div>
                            <b>{t(h.state)}</b>
                            <small>
                              {h.actor}{" "}
                              {new Date(h.at).toLocaleString("en-GB", {
                                timeZone: "Asia/Karachi",
                                dateStyle: "short",
                                timeStyle: "short",
                              })}{" "}
                              {h.note}
                            </small>
                          </div>
                        </div>
                      ))}
                      {billed(selected) && role !== "doctor" && (
                        <a href={base + "invoice/" + selected.ref}>
                          {t("Download invoice ↓")}
                        </a>
                      )}
                      {["doctor","patient"].includes(role) && <Prescriptions key={selected.ref}
                        visit={selected}
                        role={role}
                        api={api}
                      />}
                      <FeedbackPanel key={"fb"+selected.ref}
                        visit={selected}
                        role={role}
                        api={api}
                        refresh={load}
                      />
                      {action?.ref === selected.ref ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            run(
                              "visits/" + selected.ref,
                              {
                                state: action.state,
                                revision: action.revision,
                                note: e.target.note.value,
                              },
                              () => A(null),
                            );
                          }}
                        >
                          <b>{t(labels[action.state])}?</b>
                          <input
                            name="note"
                            placeholder={t("Reason or note")}
                            required={action.state === "Rejected"}
                          />
                          <button>{t("Confirm")}</button>
                          <button
                            className="soft"
                            type="button"
                            onClick={() => A(null)}
                          >
                            {t("Go back")}
                          </button>
                        </form>
                      ) : (
                        <div className="actions">
                          {selected.actions.map((s, i) => (
                            <button
                              key={s}
                              className={i ? "soft" : ""}
                              onClick={() =>
                                s === "Rescheduled"
                                  ? B({ visit: selected })
                                  : A({
                                      ref: selected.ref,
                                      state: s,
                                      revision: selected.revision,
                                    })
                              }
                            >
                              {t(labels[s])}
                            </button>
                          ))}
                        </div>
                      )}
                    </section>
                  )}
                </div>
                {page === "Overview" && (
                  <section>
                    <div className="row">
                      <h3>Completed visits</h3>
                      <select
                        aria-label="Trend period"
                        value={period}
                        onChange={(e) => periodSet(+e.target.value)}
                      >
                        {[7, 14, 30].map((n) => (
                          <option value={n} key={n}>
                            {n} days
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="chart">
                      {counts.map((n, i) => (
                        <div key={i} title={date(days[i]) + " · " + n}>
                          <small>{n}</small>
                          <i style={{ height: 4 + (75 * n) / peak }} />
                          {period === 7 && <small>{date(days[i])}</small>}
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
// Keep the app shell and its files available offline (production only).
if ("serviceWorker" in navigator && import.meta.env.PROD)
  addEventListener("load", () =>
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => caches.open("clinicflow-shell"))
      .then((c) =>
        c.addAll(
          performance
            .getEntriesByType("resource")
            .map((r) => new URL(r.name))
            .filter(
              (u) =>
                u.origin === location.origin && u.pathname.startsWith("/assets/"),
            )
            .map((u) => u.pathname),
        ),
      )
      .catch(() => {}),
  );
applyModes();
const verify = location.pathname.match(/^\/verify\/([A-Za-z0-9_.-]+)$/);
createRoot(document.getElementById("root")).render(
  verify ? <Verify token={verify[1]} /> : <App />,
);
