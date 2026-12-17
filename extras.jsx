import React, { useState, useEffect } from "react";
export function Tasks({ desk, run }) {
  return (
    <section>
      <h2>Staff follow-ups</h2>
      <p>
        Assign a visit reference, support request or operational issue to the
        desk.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run("tasks", Object.fromEntries(new FormData(e.target)));
          e.target.reset();
        }}
      >
        <input
          name="title"
          required
          maxLength="120"
          placeholder="Task or appointment reference"
        />
        <select name="priority">
          <option>Routine</option>
          <option>Urgent</option>
        </select>
        <button>Add task</button>
      </form>
      {desk.tasks.map((t) => (
        <article key={t._id}>
          <b>{t.title}</b>
          <p>
            {t.priority} · {t.state} · {t.owner || "Unassigned"}
          </p>
          {t.state !== "Resolved" && (
            <button
              onClick={() =>
                run("tasks/" + t._id, {
                  state: t.state === "Open" ? "Assigned" : "Resolved",
                })
              }
            >
              {t.state === "Open" ? "Assign to me" : "Resolve"}
            </button>
          )}
          <small>{t.log.join(" → ")}</small>
        </article>
      ))}
    </section>
  );
}
export function Directory({ api, choose }) {
  const [docs, D] = useState([]),
    [slots, S] = useState(""),
    [date, W] = useState(
      new Date(Date.now() + 104400000).toISOString().slice(0, 10),
    );
  useEffect(() => {
    api("doctors").then(D);
  }, []);
  return (
    <section>
      <h2>Find care in Islamabad</h2>
      <p>Islamabad · 09:00–19:00 PKT, daily break 13:00–14:00.</p>
      <label>
        Check openings{" "}
        <input
          type="date"
          value={date}
          onChange={(e) => {
            W(e.target.value);
            S("");
          }}
        />
      </label>
      <div className="cards">
        {docs.map((d) => (
          <section key={d.id}>
            <h3>{d.name}</h3>
            <p>
              {d.department} · 30 minutes · PKR {d.fee}
            </p>
            <button
              className="soft"
              onClick={async () =>
                S(
                  d.name +
                    " · " +
                    ((await api("slots?doctor=" + d.id + "&date=" + date)).join(
                      ", ",
                    ) || "No slots"),
                )
              }
              disabled={!date}
            >
              View openings
            </button>
            {slots.startsWith(d.name) && <p>{slots}</p>}
          </section>
        ))}
      </div>
      <details>
        <summary>How do I book or change a visit?</summary>Sign in, select Book
        visit and confirm your request. Reception reviews it. Use Visits to move
        or cancel a pending booking.
      </details>
      <details>
        <summary>What information should I enter?</summary>Use an alias and
        avoid sharing personal or medical information. Appointment updates may
        be sent by email. The assistant may send questions to an AI provider.
      </details>
      <button onClick={choose}>Return to sign in</button>
    </section>
  );
}
