import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const localTime = (value) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
const datetimeInput = (value) => {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};
async function api(path, session, method = "GET", body, signal) {
  const response = await fetch("/api" + path, {
    method,
    signal,
    headers: {
      "Content-Type": "application/json",
      ...(session && { Authorization: "Bearer " + session.access_token }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 204) return;
  const data = await response.json();
  if (!response.ok) {
    const message = Array.isArray(data.detail)
      ? data.detail
          .map((x) => x.loc.slice(1).join(".") + " " + x.msg)
          .join(", ")
      : data.detail;
    throw new Error(message || "Request failed");
  }
  return data;
}
function Field({ label, ...props }) {
  return (
    <label>
      {label}
      <input {...props} />
    </label>
  );
}
function Auth({ onLogin }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      if (register) await api("/auth/register", null, "POST", body);
      onLogin(await api("/auth/login", null, "POST", body));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="welcome">
      <section className="poster">
        <div className="ticket">
          <span>HOUSE / TICKET OFFICE</span>
          <h1>
            Admit
            <br />
            <i>one.</i>
          </h1>
          <div className="barcode" aria-hidden="true" />
        </div>
      </section>
      <section className="auth">
        <h2>{register ? "Create an account" : "Welcome back"}</h2>
        <form onSubmit={submit}>
          <Field
            label="Email"
            name="email"
            type="email"
            required
            autoComplete="email"
          />
          <Field
            label="Password"
            name="password"
            type="password"
            minLength="8"
            maxLength="128"
            required
            autoComplete={register ? "new-password" : "current-password"}
          />
          {error && <p role="alert">{error}</p>}
          <button disabled={busy}>
            {busy ? "Please wait…" : register ? "Register" : "Sign in"}
          </button>
        </form>
        <button
          className="link"
          onClick={() => {
            setRegister(!register);
            setError("");
          }}
        >
          {register ? "Back to sign in" : "Create an account"}
        </button>
      </section>
    </main>
  );
}
const filterFields = [
  ["name", "Name"],
  ["venue", "Venue"],
  ["category", "Category"],
  ["date_from", "From", "date"],
  ["date_to", "Through", "date"],
  ["min_price", "Minimum price", "number"],
  ["max_price", "Maximum price", "number"],
];
function Filters({ onApply }) {
  return (
    <form
      className="filters"
      onSubmit={(e) => {
        e.preventDefault();
        const values = new URLSearchParams();
        for (const [k, v] of new FormData(e.currentTarget)) {
          if (v)
            values.set(
              k,
              k.startsWith("date_")
                ? new Date(
                    v + (k === "date_from" ? "T00:00:00" : "T23:59:59.999"),
                  ).toISOString()
                : v,
            );
        }
        onApply(values.toString());
      }}
    >
      {filterFields.map(([name, label, type]) => (
        <Field
          key={name}
          {...{ name, label, type }}
          min={type === "number" ? "0" : undefined}
          step={type === "number" ? "0.01" : undefined}
        />
      ))}
      <button>Search</button>
      <button type="reset" className="light" onClick={() => onApply("")}>
        Clear
      </button>
    </form>
  );
}
function Editor({ row, act, close, busy }) {
  const editing = !!row.id;
  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.currentTarget));
        body.starts_at = new Date(body.starts_at).toISOString();
        if (!editing) body.seats_available = Number(body.seats_available);
        act(
          editing ? "/events/" + row.id : "/events",
          editing ? "PUT" : "POST",
          body,
          "Event saved",
          close,
        );
      }}
    >
      <h2>{editing ? "Edit event" : "New event"}</h2>
      <div className="fields">
        {[
          ["code", "Event code"],
          ["name", "Event name"],
          ["venue", "Event venue"],
          ["category", "Event category"],
          ["starts_at", "Starts at", "datetime-local"],
          ["price", "Ticket price", "number"],
          ...(editing
            ? []
            : [["seats_available", "Available seats", "number"]]),
        ].map(([name, label, type]) => (
          <Field
            key={name}
            {...{ name, label, type }}
            required
            maxLength={160}
            min={type === "number" ? 0 : undefined}
            step={name === "price" ? "0.01" : undefined}
            defaultValue={
              name === "starts_at" && row.starts_at
                ? datetimeInput(row.starts_at)
                : row[name]
            }
          />
        ))}
      </div>
      <div className="actions">
        <button disabled={busy}>Save event</button>
        <button type="button" className="light" onClick={close}>
          Close
        </button>
      </div>
    </form>
  );
}
function EventCard({ row, admin, act, edit, busy, clock }) {
  const ended = Date.parse(row.starts_at) <= clock;
  const unavailable = ended || !row.seats_available;
  function quantity(e, key) {
    e.preventDefault();
    return Number(new FormData(e.currentTarget).get(key));
  }
  return (
    <article>
      <div className="stub">
        <span>
          {new Date(row.starts_at).toLocaleDateString(undefined, {
            month: "short",
          })}
        </span>
        <strong>{new Date(row.starts_at).getDate()}</strong>
      </div>
      <div className="details">
        <small>
          {row.category} · {row.code}
        </small>
        <h2>{row.name}</h2>
        <p>
          {row.venue} · {localTime(row.starts_at)}
        </p>
        <p className="availability">
          ₹{row.price} · {row.seats_available} seats available
        </p>
        <form
          className="actions"
          onSubmit={(e) =>
            act(
              "/events/" + row.id + "/book",
              "POST",
              { tickets: quantity(e, "tickets") },
              "Booking confirmed",
            )
          }
        >
          <Field
            label="Tickets"
            name="tickets"
            type="number"
            min="1"
            max={row.seats_available}
            defaultValue="1"
            required
            disabled={unavailable}
          />
          <button disabled={busy || unavailable}>
            {ended ? "Started" : unavailable ? "Sold out" : "Book"}
          </button>
        </form>
        {admin && (
          <div className="admin">
            <button className="link" onClick={() => edit(row)}>
              Edit
            </button>
            <button
              className="link"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Delete " + row.name + "?"))
                  act(
                    "/events/" + row.id,
                    "DELETE",
                    undefined,
                    "Event deleted",
                  );
              }}
            >
              Delete
            </button>
            <form
              className="actions"
              onSubmit={(e) =>
                act(
                  "/events/" + row.id + "/add-seats",
                  "POST",
                  { seats: quantity(e, "seats") },
                  "Seats added",
                )
              }
            >
              <Field
                label="Seats"
                name="seats"
                type="number"
                required
                min="1"
                defaultValue="1"
              />
              <button className="light" disabled={busy}>
                Add seats
              </button>
            </form>
          </div>
        )}
      </div>
    </article>
  );
}
function Desk({ session }) {
  const [page, setPage] = useState("events"),
    [query, setQuery] = useState(""),
    [version, refresh] = useState(0);
  const [rows, setRows] = useState([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [editor, setEditor] = useState(null);
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setClock(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const path = page === "events" ? "/events/search?" + query : "/bookings/me";
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    setError("");
    api(path, session, "GET", undefined, c.signal)
      .then(setRows)
      .catch((e) => {
        if (!c.signal.aborted) {
          setError(e.message);
          setRows([]);
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [path, session, version]);
  async function act(url, method, body, message, done) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(url, session, method, body);
      done?.();
      setNotice(message);
      refresh((v) => v + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function navigate(next) {
    if (page !== next) {
      setRows([]);
      setLoading(true);
    }
    setPage(next);
    setEditor(null);
    setNotice("");
    setError("");
  }
  return (
    <main>
      <nav aria-label="Ticket office">
        <button
          aria-current={page === "events" ? "page" : undefined}
          onClick={() => navigate("events")}
        >
          Upcoming events
        </button>
        <button
          aria-current={page === "bookings" ? "page" : undefined}
          onClick={() => navigate("bookings")}
        >
          My Bookings
        </button>
      </nav>
      <div className="heading">
        <h1>{page === "events" ? "Upcoming events" : "My bookings"}</h1>
        {session.role === "admin" && page === "events" && (
          <button onClick={() => setEditor({})}>New event</button>
        )}
      </div>
      {error && (
        <p className="message" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="message" role="status">
          {notice}
        </p>
      )}
      {editor && (
        <Editor
          key={editor.id || "new"}
          row={editor}
          act={act}
          close={() => setEditor(null)}
          busy={busy}
        />
      )}
      {page === "events" && <Filters onApply={setQuery} />}
      {loading ? (
        <p>Loading…</p>
      ) : !rows.length ? (
        <p className="empty">
          {page === "events"
            ? "No upcoming events match."
            : "You have no bookings yet."}
        </p>
      ) : (
        rows.map((row) =>
          page === "events" ? (
            <EventCard
              key={row.id}
              {...{ row, act, busy, clock }}
              admin={session.role === "admin"}
              edit={setEditor}
            />
          ) : (
            <article key={row.id} className="receipt">
              <div>
                <small>
                  Booking #{row.id} · {row.status}
                </small>
                <h2>{row.event.name}</h2>
                <p>
                  {row.event.venue} · {localTime(row.event.starts_at)}
                </p>
                <p>
                  {row.tickets} ticket(s) · ₹{row.total} total
                </p>
              </div>
              {row.status === "confirmed" &&
                Date.parse(row.event.starts_at) > clock && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      act(
                        "/bookings/" + row.id + "/cancel",
                        "POST",
                        undefined,
                        "Booking cancelled",
                      )
                    }
                  >
                    Cancel booking
                  </button>
                )}
            </article>
          ),
        )
      )}
    </main>
  );
}
function App() {
  const [session, setSession] = useState(() =>
    JSON.parse(sessionStorage.getItem("house") || "null"),
  );
  function login(value) {
    sessionStorage.setItem("house", JSON.stringify(value));
    setSession(value);
  }
  return (
    <>
      <header className="flex items-center justify-between">
        <strong>
          House<span>.</span>
        </strong>
        <div className="flex items-center gap-4">
          <small>Ticket office</small>
          {session && (
            <button className="light" onClick={() => login(null)}>
              Sign out
            </button>
          )}
        </div>
      </header>
      {session ? <Desk session={session} /> : <Auth onLogin={login} />}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
