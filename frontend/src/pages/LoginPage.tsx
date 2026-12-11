import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { ApiError } from "../api";
import { useAuth } from "../auth";
import { Field } from "../components/Field";
import { Icon } from "../components/Icon";

export function LoginPage({ setupRequired }: { setupRequired: boolean }) {
  const { login, setup } = useAuth();
  const [mode, setMode] = useState<"login" | "setup">(setupRequired ? "setup" : "login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});

  const isSetup = mode === "setup";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setFields({});
    if (isSetup && password !== confirm) {
      setFields({ confirm: "The two passwords do not match." });
      return;
    }
    setBusy(true);
    try {
      if (isSetup) {
        await setup(name.trim(), email.trim(), password);
      } else {
        await login(email.trim(), password);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  const fieldError = (key: string) => {
    const value = fields[key];
    if (!value) return undefined;
    return Array.isArray(value) ? value[0] : value;
  };

  return (
    <div className="auth-screen">
      <section className="auth-brand" aria-hidden="true">
        <div className="auth-brand-top">
          <img src="/brand/figsa-logo.jpg" alt="" />
          <div>
            <strong>FIGSA</strong>
            <span>Federation of Indigenous Games South Africa</span>
          </div>
        </div>
        <div className="auth-brand-copy">
          <h1>
            Organisation database and <em>membership administration</em>
          </h1>
          <p>
            A single, protected workspace for provincial administrations to manage members, sporting codes,
            teams, players, competitions, payments and reports.
          </p>
        </div>
        <div className="auth-brand-foot">
          Authorised administrators only. Personal information is processed for membership administration.
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-form">
          <div className="auth-mark">
            <img src="/brand/figsa-logo.jpg" alt="" />
            <div>
              <strong>FIGSA</strong>
              <span>Administration</span>
            </div>
          </div>
          <h2>{isSetup ? "Set up the system" : "Administrator sign in"}</h2>
          <p className="auth-sub">
            {isSetup
              ? "Create the first Super Administrator account for this installation."
              : "Sign in with the administrator account issued to you."}
          </p>

          {error && (
            <div className="alert alert-error mb-16" role="alert">
              <Icon name="alert" size={18} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={(event) => void submit(event)} noValidate>
            {isSetup && (
              <Field label="Full name" htmlFor="setup-name" required error={fieldError("name")}>
                <input
                  id="setup-name"
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="name"
                  required
                />
              </Field>
            )}

            <Field label="Email address" htmlFor="auth-email" required error={fieldError("email")}>
              <input
                id="auth-email"
                className="input"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="username"
                inputMode="email"
                required
              />
            </Field>

            <Field
              label="Password"
              htmlFor="auth-password"
              required
              error={fieldError("password")}
              hint={isSetup ? "Use at least 8 characters and avoid common passwords." : undefined}
            >
              <div style={{ position: "relative" }}>
                <input
                  id="auth-password"
                  className="input"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={isSetup ? "new-password" : "current-password"}
                  style={{ paddingRight: 42 }}
                  required
                />
                <button
                  type="button"
                  className="icon-button"
                  style={{ position: "absolute", right: 2, top: "50%", transform: "translateY(-50%)", width: 34, height: 34 }}
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  <Icon name="eye" size={17} />
                </button>
              </div>
            </Field>

            {isSetup && (
              <Field label="Confirm password" htmlFor="setup-confirm" required error={fieldError("confirm")}>
                <input
                  id="setup-confirm"
                  className="input"
                  type={showPassword ? "text" : "password"}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  autoComplete="new-password"
                  required
                />
              </Field>
            )}

            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? "Please wait…" : isSetup ? "Create Super Administrator" : "Sign in"}
            </button>
          </form>

          {!setupRequired && (
            <div className="auth-foot">
              {isSetup ? (
                <button className="btn btn-ghost btn-small" type="button" onClick={() => setMode("login")}>
                  Back to sign in
                </button>
              ) : (
                <span>
                  Access is limited to authorised administrators. If you have forgotten your password, contact the
                  Super Administrator.
                </span>
              )}
            </div>
          )}
          <div className="auth-foot">
            <Link className="btn btn-secondary btn-small" to="/register">
              Register or check a player, team or organisation profile
            </Link>
          </div>
          {setupRequired && (
            <div className="auth-foot">
              This first-run screen is only available while no administrator accounts exist.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
