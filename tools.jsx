import React, { useEffect, useRef, useState } from "react";
import {
  ScanLine,
  Ticket,
  FileClock,
  Contact,
  Moon,
  Sun,
  Volume2,
  VolumeX,
} from "lucide-react";
import { t } from "./i18n";

// Spoken call for the waiting room: Urdu first, then English. Browsers ship
// different voices; without an Urdu voice the Hindi voice reads the same
// sentence in Devanagari (spoken Hindustani is shared), otherwise English only.
export function voices() {
  const all = window.speechSynthesis?.getVoices() || [];
  return {
    ur: all.find((v) => /^ur/i.test(v.lang)),
    hi: all.find((v) => /^hi/i.test(v.lang)),
    en:
      all.find((v) => /^en-(IN|PK|GB)/i.test(v.lang)) ||
      all.find((v) => /^en/i.test(v.lang)),
  };
}
export function announce(v) {
  const synth = window.speechSynthesis;
  if (!synth) return "Voice is not supported in this browser";
  const n = v.number ?? v.token.replace(/^T-/, "");
  const { ur, hi, en } = voices();
  const say = (text, voice, lang) => {
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || lang;
    u.rate = 0.9;
    synth.speak(u);
  };
  for (let repeat = 0; repeat < 2; repeat++) {
    if (ur)
      say("ٹوکن نمبر " + n + "، براہِ کرم ڈاکٹر کے کمرے میں تشریف لائیں۔", ur, "ur-PK");
    else if (hi)
      say("टोकन नंबर " + n + ", कृपया डॉक्टर के कमरे में तशरीफ़ लाइए।", hi, "hi-IN");
    say("Token number " + n + ", please go to " + v.provider + ".", en, "en-GB");
  }
  return ur ? "Urdu" : hi ? "Hindi voice (Urdu sentence)" : "English only (no Urdu voice installed)";
}
export const additional = {
  Scanner: ScanLine,
  Board: Ticket,
  Operations: FileClock,
  Directory: Contact,
};
export function Theme() {
  const [dark, set] = useState(localStorage.getItem("theme") === "dark");
  useEffect(() => {
    document.documentElement.classList.toggle("night", dark);
    localStorage.setItem("theme", dark ? "dark" : "light");
  }, [dark]);
  return (
    <button
      className="soft"
      aria-label={dark ? "Light mode" : "Dark mode"}
      onClick={() => set(!dark)}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
export function Scanner({ api, open }) {
  const [match, set] = useState(null),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  async function scan(file) {
    if (!file) return;
    B(true);
    E("");
    set(null);
    try {
      if (file.size > 8000000) throw Error("Use an image smaller than 8 MB");
      const img = await createImageBitmap(file);
      const c = document.createElement("canvas"),
        scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      c.width = img.width * scale;
      c.height = img.height * scale;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0, c.width, c.height);
      img.close();
      const { default: decode } = await import("jsqr");
      const qr = decode(
        ctx.getImageData(0, 0, c.width, c.height).data,
        c.width,
        c.height,
      );
      if (!qr || !/^CF-[A-F0-9]{8}\.[A-Za-z0-9_-]{43}$/.test(qr.data))
        throw Error(
          "No check-in pass found. Use a clear picture of the confirmed QR.",
        );
      set({ ...(await api("scan", { code: qr.data })), code: qr.data });
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <section>
      <h2>Scan a check-in pass</h2>
      <p>
        Take a photo or choose the patient's PNG. The picture stays in this
        browser.
      </p>
      <input
        aria-label="Pass image"
        type="file"
        accept="image/*"
        disabled={busy}
        onChange={(e) => {
          scan(e.target.files[0]);
          e.target.value = "";
        }}
      />
      {busy && <p>Reading pass…</p>}
      {error && <p role="alert">{error}</p>}
      {match && (
        <article>
          <h3>{match.name}</h3>
          <p>
            {match.provider} · {match.date} · {match.time} PKT · {match.ref}
          </p>
          <button
            disabled={busy}
            onClick={async () => {
              B(true);
              try {
                await api("scan", { code: match.code, confirm: match.ref });
                open(match.ref);
              } catch (e) {
                E(e.message);
                set(null);
              } finally {
                B(false);
              }
            }}
          >
            Confirm check-in
          </button>
        </article>
      )}
    </section>
  );
}
export function Board({ visits }) {
  const [full, set] = useState(false),
    [voice, V] = useState(false),
    [mode, M] = useState(""),
    [called, C] = useState(null);
  const seen = useRef(null);
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape") set(false);
    };
    addEventListener("keydown", key);
    // Voices load asynchronously in Chrome.
    window.speechSynthesis?.getVoices();
    return () => removeEventListener("keydown", key);
  }, []);
  // Announce each token the first time it appears as "Now serving".
  useEffect(() => {
    const now = visits.filter((v) => v.state === "Consulting");
    if (seen.current === null) {
      seen.current = new Set(now.map((v) => v.ref));
      return;
    }
    for (const v of now)
      if (!seen.current.has(v.ref)) {
        seen.current.add(v.ref);
        C(v);
        setTimeout(() => C((c) => (c === v ? null : c)), 12000);
        if (voice) M(announce(v));
      }
  }, [visits, voice]);
  return (
    <section className={full ? "wall" : ""}>
      {called && (
        <div className="calling" role="status" aria-live="assertive">
          <small>{t("Now serving")} · اب باری</small>
          <h1>{called.token}</h1>
          <b>{called.provider}</b>
        </div>
      )}
      <div className="row">
        <h2>{t("Waiting room")}</h2>
        <button
          className={voice ? "" : "soft"}
          aria-pressed={voice}
          onClick={() => {
            const on = !voice;
            V(on);
            // Browsers only allow speech after a click, so test it now.
            if (on)
              M(
                announce({
                  token: "T-1",
                  number: 1,
                  provider: "the doctor",
                }),
              );
          }}
        >
          {voice ? <Volume2 /> : <VolumeX />}
          {voice ? "Announcements on" : "Turn on announcements"}
        </button>
        <button onClick={() => set(!full)}>
          {full ? "Return to desk" : "Display mode"}
        </button>
      </div>
      <p>
        Follow the token on your visit pass. Estimated waits may change.
        {voice && mode && <small> · Voice: {mode}</small>}
      </p>
      <div className="cards">
        {["Consulting", "Waiting"].map((s) => (
          <section key={s}>
            <label>{t(s === "Consulting" ? "Now serving" : "Up next")}</label>
            {!visits.some((v) => v.state === s) && <p>{t("No tokens")}</p>}
            {visits
              .filter((v) => v.state === s)
              .sort((a, b) => (a.queue?.position ?? 99) - (b.queue?.position ?? 99))
              .map((v) => (
                <article key={v.ref}>
                  <h2>{v.token}</h2>
                  <b>{v.provider}</b>
                  {s === "Waiting" && v.queue && (
                    <p>
                      {t("Queue #")}
                      {v.queue.position} · ~{v.queue.minutes} {t("min")}
                    </p>
                  )}
                </article>
              ))}
          </section>
        ))}
      </div>
    </section>
  );
}
export function Monitor({ visits, health, run, admin }) {
  const rows = visits
    .flatMap((v) =>
      v.history
        .filter((h) => h.delivery !== "Sample")
        .map((h) => ({ ...h, ref: v.ref })),
    )
    .sort((a, b) => b.at.localeCompare(a.at));
  const [f, F] = useState("");
  return (
    <section>
      <h2>Delivery monitor</h2>
      <p>
        Configured route · {health.automation} / {health.ai}. Only visit events
        are counted. Sent means the local mail server accepted the message.
      </p>
      <div className="stats">
        {["Queued", "Sending", "Sent", "Failed"].map((s) => (
          <button
            className={s === f ? "" : "soft"}
            key={s}
            onClick={() => F(f === s ? "" : s)}
          >
            {s} · {rows.filter((h) => h.delivery === s).length}
          </button>
        ))}
      </div>
      {rows
        .filter((h) => !f || h.delivery === f)
        .map((h) => (
          <article key={h._id}>
            <b>
              {h.ref} · {h.state}
            </b>
            <small>
              {h.delivery} · {h.attempts} attempts ·{" "}
              {new Date(h.at).toLocaleString("en-GB", {
                timeZone: "Asia/Karachi",
              })}{" "}
              PKT
            </small>
            {admin && h.delivery === "Failed" && (
              <button onClick={() => run("retry", { id: h._id })}>Retry</button>
            )}
          </article>
        ))}
    </section>
  );
}
export function Accounts({ api, load }) {
  const [list, L] = useState({ users: [], providers: [] }),
    [edit, S] = useState(null),
    [msg, M] = useState(""),
    [query, Q] = useState("");
  async function refresh() {
    try {
      L(await api("directory"));
    } catch (e) {
      M(e.message);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  async function save(e) {
    e.preventDefault();
    try {
      await api("directory", {
        ...edit,
        fee: Number(edit.fee),
        disabled: Boolean(edit.disabled),
      });
      S(null);
      M("Saved");
      await refresh();
      await load();
    } catch (e) {
      M(e.message);
    }
  }
  return (
    <section>
      <div className="row">
        <h2>People & services</h2>
        <button
          onClick={() => {
            M("");
            S({ role: "patient" });
          }}
        >
          New account
        </button>
      </div>
      <p role="status">{msg}</p>
      {edit ? (
        <form onSubmit={save}>
          <select
            aria-label="Role"
            disabled={!!edit.id}
            value={edit.role}
            onChange={(e) => S({ ...edit, role: e.target.value })}
          >
            {["patient", "doctor", "reception"].map((role) => (
              <option key={role}>{role}</option>
            ))}
          </select>
          {[
            "name",
            "email",
            ...(!edit.id ? ["password"] : []),
            ...(edit.role === "doctor" ? ["department", "fee"] : []),
          ].map((k) => (
            <label key={k}>
              {k === "fee" ? "Consultation fee (PKR)" : k}
              <input
                required
                disabled={!!edit.id && k === "email"}
                type={
                  k === "fee"
                    ? "number"
                    : k === "password" || k === "email"
                      ? k
                      : "text"
                }
                value={edit[k] ?? ""}
                onChange={(e) => S({ ...edit, [k]: e.target.value })}
              />
            </label>
          ))}
          {edit.id && (
            <label>
              <input
                type="checkbox"
                checked={!!edit.disabled}
                onChange={(e) => S({ ...edit, disabled: e.target.checked })}
              />{" "}
              Archive and block sign-in
            </label>
          )}
          <p>Changes to service fees only apply to new reservations.</p>
          <button>Save account</button>
          <button type="button" className="soft" onClick={() => S(null)}>
            Back
          </button>
        </form>
      ) : (
        <>
          <input
            placeholder="Search people and roles"
            value={query}
            onChange={(e) => Q(e.target.value)}
          />
          {list.users
            .filter(
              (u) =>
                u.role !== "admin" &&
                (u.name + " " + u.role + " " + u.email)
                  .toLowerCase()
                  .includes(query.toLowerCase()),
            )
            .map((u) => {
              const d = list.providers.find((d) => d.id === u.doctor);
              return (
                <article key={u._id} className="row">
                  <div>
                    <b>
                      {u.name} · {u.role} {u.disabled ? " · Archived" : ""}
                    </b>
                    <small>
                      {u.email} {d && d.department + " · PKR " + d.fee}
                    </small>
                  </div>
                  <button
                    className="soft"
                    onClick={() => {
                      M("");
                      S({
                        ...u,
                        id: u._id,
                        fee: d?.fee,
                        department: d?.department,
                      });
                    }}
                  >
                    Edit
                  </button>
                </article>
              );
            })}
        </>
      )}
    </section>
  );
}
