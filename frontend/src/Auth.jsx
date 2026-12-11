import React, {useState} from "react";
import {api, Field} from "./shared";

export default function Auth({ onLogin }) {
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
