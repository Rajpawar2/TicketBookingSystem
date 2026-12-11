import React from "react";
import {Field, localTime, datetimeInput} from "./shared";

const filterFields = [
  ["name", "Name"],
  ["venue", "Venue"],
  ["category", "Category"],
  ["date_from", "From", "date"],
  ["date_to", "Through", "date"],
  ["min_price", "Minimum price", "number"],
  ["max_price", "Maximum price", "number"],
];
export function Filters({ onApply }) {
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
      <div className="filter-buttons"><button>Search</button>
      <button type="reset" className="light" onClick={() => onApply("")}>
        Clear
      </button></div>
    </form>
  );
}
export function Editor({ row, act, close, busy }) {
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
export function EventCard({ row, admin, act, edit, busy, clock }) {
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
