import React from "react";

export const localTime = (value) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
export const datetimeInput = (value) => {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};
export async function api(path, session, method = "GET", body, signal) {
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
export function Field({ label, ...props }) {
  return (
    <label>
      {label}
      <input {...props} />
    </label>
  );
}
