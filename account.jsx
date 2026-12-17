import React, { useState, useEffect } from "react";
import { Download, RefreshCw, Save, KeyRound } from "lucide-react";
import { day } from "./domain";
import { Family, Heatmap, FeedbackReport } from "./panels";

const money = (n) => "PKR " + Number(n || 0).toLocaleString("en-US");

// Profile for every role: display name and password change.
export function Profile({ api, load }) {
  const [p, P] = useState(null),
    [msg, M] = useState(""),
    [err, E] = useState(""),
    [busy, B] = useState(false);
  async function refresh() {
    try {
      P(await api("profile"));
    } catch (e) {
      E(e.message);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  async function save(e) {
    e.preventDefault();
    const f = e.target,
      data = { name: f.name.value };
    M("");
    E("");
    if (f.password.value) {
      if (f.password.value !== f.confirm.value)
        return E("The new passwords do not match.");
      data.current = f.current.value;
      data.password = f.password.value;
    }
    B(true);
    try {
      await api("profile", data);
      f.current.value = f.password.value = f.confirm.value = "";
      M(
        data.password
          ? "Saved. Your password changed and other sessions were signed out."
          : "Saved.",
      );
      await refresh();
      await load();
    } catch (e) {
      E(e.message);
    }
    B(false);
  }
  if (!p)
    return (
      <section aria-busy={!err}>
        <h2>Profile</h2>
        <p role={err ? "alert" : undefined}>{err || "Loading your profile…"}</p>
      </section>
    );
  return (
    <section className="profile">
      <h2>Profile</h2>
      <p>
        {p.email} · <span className="cap">{p.role}</span>
      </p>
      {p.role === "patient" && (
        <div className="stats">
          {[
            ["Visits on file", p.visits],
            ["Upcoming", p.upcoming],
            ["Completed", p.completed],
          ].map(([k, v]) => (
            <div key={k}>
              <span>{k}</span>
              <h2>{v}</h2>
            </div>
          ))}
        </div>
      )}
      {p.role === "patient" && (
        <Family
          api={api}
          family={p.family || []}
          changed={async () => {
            await refresh();
            await load();
          }}
        />
      )}
      <form onSubmit={save} className="profile-form">
        <label>
          Full name
          <input
            name="name"
            defaultValue={p.name}
            required
            minLength={2}
            maxLength={59}
            autoComplete="name"
          />
        </label>
        <fieldset>
          <legend>
            <KeyRound /> Change password (optional)
          </legend>
          <label>
            Current password
            <input
              name="current"
              type="password"
              autoComplete="current-password"
            />
          </label>
          <label>
            New password
            <input
              name="password"
              type="password"
              minLength={8}
              maxLength={100}
              autoComplete="new-password"
            />
          </label>
          <label>
            Confirm new password
            <input
              name="confirm"
              type="password"
              minLength={8}
              maxLength={100}
              autoComplete="new-password"
            />
          </label>
        </fieldset>
        {err && (
          <p className="error-text" role="alert">
            {err}
          </p>
        )}
        {msg && <p role="status">{msg}</p>}
        <button disabled={busy}>
          <Save />
          {busy ? "Saving…" : "Save profile"}
        </button>
      </form>
    </section>
  );
}

// Admin reports for a date range, computed on the server from stored visits.
export function Reports({ api }) {
  const [from, F] = useState(day(-29)),
    [to, T] = useState(day()),
    [data, D] = useState(null),
    [err, E] = useState(""),
    [busy, B] = useState(false);
  async function refresh() {
    B(true);
    E("");
    try {
      D(
        await api(
          "reports?from=" +
            encodeURIComponent(from) +
            "&to=" +
            encodeURIComponent(to),
        ),
      );
    } catch (e) {
      E(e.message);
    }
    B(false);
  }
  useEffect(() => {
    refresh();
  }, []);
  function csv() {
    const lines = [
      "Section,Name,Visits,Completed,NoShows,Cancelled,CollectionsPKR",
      ...["departments", "doctors", "days"].flatMap((k) =>
        data[k].map((r) =>
          [
            k,
            '"' + r.name.replaceAll('"', '""') + '"',
            r.visits,
            r.completed,
            r.noShows,
            r.cancelled,
            r.collections,
          ].join(","),
        ),
      ),
    ];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([lines.join("\n")], { type: "text/csv" }),
    );
    a.download = "clinicflow-report-" + from + "-to-" + to + ".csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }
  const table = (title, rows) => (
    <div className="report-table">
      <h3>{title}</h3>
      {rows.length ? (
        <table>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Visits</th>
              <th scope="col">Completed</th>
              <th scope="col">No-shows</th>
              <th scope="col">Cancelled</th>
              <th scope="col">Collected</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <th scope="row">{r.name}</th>
                <td>{r.visits}</td>
                <td>{r.completed}</td>
                <td>{r.noShows}</td>
                <td>{r.cancelled}</td>
                <td>{money(r.collections)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>No visits in this range.</p>
      )}
    </div>
  );
  return (
    <section>
      <h2>Reports</h2>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          refresh();
        }}
      >
        <label>
          From
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => F(e.target.value)}
            required
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={to}
            min={from}
            onChange={(e) => T(e.target.value)}
            required
          />
        </label>
        <button disabled={busy}>
          <RefreshCw />
          {busy ? "Loading…" : "Update"}
        </button>
        {data && (
          <button type="button" className="soft" onClick={csv}>
            <Download />
            CSV
          </button>
        )}
      </form>
      {err && (
        <p className="error-text" role="alert">
          {err}
        </p>
      )}
      {!data && !err && <p aria-busy="true">Loading report…</p>}
      {data && (
        <>
          <div className="stats">
            {[
              ["Visits", data.total],
              ["Completed", data.completed],
              ["Collected", money(data.collections)],
              ["Outstanding", money(data.outstanding)],
              ["No-shows", data.noShows],
              ["Cancelled or rejected", data.cancelled],
              [
                "Attendance",
                data.attendance === null ? "—" : data.attendance + "%",
              ],
              ["Pending review", data.byState.Pending || 0],
            ].map(([k, v]) => (
              <div key={k}>
                <span>{k}</span>
                <h2>{v}</h2>
              </div>
            ))}
          </div>
          {data.heatmap && <Heatmap grid={data.heatmap} slots={data.slots} />}
          <FeedbackReport f={data.feedback} />
          {table("By department", data.departments)}
          {table("By doctor", data.doctors)}
          {table("By day", data.days)}
          <p>
            <small>
              Collected counts visits marked Paid (simulated cash). Attendance
              is completed visits divided by completed plus no-shows.
            </small>
          </p>
        </>
      )}
    </section>
  );
}
