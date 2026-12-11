import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

import Auth from "./Auth";
import {Editor, EventCard, Filters} from "./Events";
import {api, localTime} from "./shared";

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
