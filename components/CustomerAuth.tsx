"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import Brand from "@/components/Brand";
import { api } from "@/lib/api";

export default function CustomerAuth() {
  const router = useRouter();
  const [pinMode, setPinMode] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.get("setupPin") === "1") {
      setPinMode(true);
      setRecovery(true);
      setIdentifier(query.get("email") || "");
    }
  }, []);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(pin)) {
      setError("Enter your six-digit Login PIN.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api<any>("/auth/web/login-pin/login", {
        method: "POST",
        body: JSON.stringify({ identifier: identifier.trim(), pin }),
      });
      if (!result?.access_token) throw new Error("The API did not return an access token.");
      sessionStorage.setItem("ontime-customer-token", String(result.access_token));
      if (result.csrf_token) sessionStorage.setItem("ontime-customer-csrf", String(result.csrf_token));
      router.push("/dashboard");
    } catch (cause: any) {
      setError(cause?.message || "Unable to sign in with that PIN.");
    } finally {
      setBusy(false);
    }
  }

  async function requestCode() {
    setBusy(true);
    setError("");
    try {
      await api("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: identifier.trim() }),
      });
      setError("If the account can be verified, an email code will be sent.");
      setRecovery(true);
    } catch (cause: any) {
      setError(cause?.message || "Unable to request an email code.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode() {
    setBusy(true);
    setError("");
    try {
      const result = await api<any>("/auth/verify-reset-otp", {
        method: "POST",
        body: JSON.stringify({ email: identifier.trim(), otp: otp.trim() }),
      });
      if (!result?.reset_token) throw new Error("The verification token was not returned.");
      setResetToken(String(result.reset_token));
    } catch (cause: any) {
      setError(cause?.message || "The email code could not be verified.");
    } finally {
      setBusy(false);
    }
  }

  async function savePin() {
    if (!/^\d{6}$/.test(newPin) || newPin !== confirmPin) {
      setError("Enter matching six-digit Login PINs.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/auth/login-pin/setup/complete", {
        method: "POST",
        body: JSON.stringify({ reset_token: resetToken, pin: newPin }),
      });
      setRecovery(false);
      setResetToken("");
      setNewPin("");
      setConfirmPin("");
      setPinMode(true);
      setError("Login PIN saved. Sign in with it the next time you access your account.");
    } catch (cause: any) {
      setError(cause?.message || "Unable to save the Login PIN.");
    } finally {
      setBusy(false);
    }
  }

  if (!pinMode) {
    return (
      <>
        <AuthForm mode="login" />
        <button
          className="btn"
          type="button"
          onClick={() => { setError(""); setPinMode(true); }}
          style={{ position: "fixed", zIndex: 20, top: 16, right: 16, width: "auto", boxShadow: "0 4px 18px #17233f22" }}
        >
          Use Login PIN
        </button>
      </>
    );
  }

  return (
    <div className="auth-wrap">
      <aside className="auth-aside">
        <Brand light />
        <div>
          <span className="eyebrow">SECURE SIGN IN</span>
          <h1>Welcome back to ONTIME.</h1>
          <p>Use your six-digit Login PIN. This PIN cannot authorize purchases or withdrawals.</p>
        </div>
        <div style={{ fontSize: 12, opacity: .85 }}>© {new Date().getFullYear()} ONTIME SUBDATA LTD</div>
      </aside>
      <main className="auth-main">
        <div className="auth-card">
          <Link href="/" style={{ fontSize: 13, color: "#7b7d87" }}>← Back to website</Link>
          <h2>{recovery ? "Set up or recover Login PIN" : "Sign in with Login PIN"}</h2>
          <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>Your Login PIN is separate from your transaction PIN.</p>
          {error && <div className="form-error" role="status">{error}</div>}
          {!recovery ? (
            <form className="form" onSubmit={signIn}>
              <div className="field">
                <label htmlFor="login-identifier">Email address or phone number</label>
                <input id="login-identifier" autoComplete="username" required value={identifier} onChange={e => setIdentifier(e.target.value)} placeholder="Email or phone number" />
              </div>
              <div className="field">
                <label htmlFor="login-pin">Six-digit Login PIN</label>
                <input id="login-pin" type="password" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="••••••" />
              </div>
              <button className="btn" disabled={busy} type="submit" style={{ width: "100%" }}>{busy ? "Signing in…" : "Sign in securely"}</button>
            </form>
          ) : (
            <section className="panel" aria-label="Login PIN recovery">
              <div className="field">
                <label htmlFor="pin-recovery-email">Account email</label>
                <input id="pin-recovery-email" type="email" autoComplete="email" required value={identifier} onChange={e => setIdentifier(e.target.value)} placeholder="you@example.com" />
              </div>
              {!resetToken ? <>
                {!otp ? <button className="btn" type="button" disabled={busy || !identifier.trim()} onClick={requestCode}>{busy ? "Sending…" : "Send email code"}</button> : <>
                  <div className="field"><label htmlFor="pin-recovery-code">Email code</label><input id="pin-recovery-code" inputMode="numeric" maxLength={6} value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} /></div>
                  <button className="btn" type="button" disabled={busy || otp.length < 4} onClick={verifyCode}>{busy ? "Verifying…" : "Verify code"}</button>
                </>}
              </> : <>
                <div className="field"><label htmlFor="pin-new">New six-digit Login PIN</label><input id="pin-new" type="password" inputMode="numeric" maxLength={6} value={newPin} onChange={e => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 6))} /></div>
                <div className="field"><label htmlFor="pin-confirm">Confirm Login PIN</label><input id="pin-confirm" type="password" inputMode="numeric" maxLength={6} value={confirmPin} onChange={e => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6))} /></div>
                <button className="btn" type="button" disabled={busy} onClick={savePin}>{busy ? "Saving…" : "Save Login PIN"}</button>
              </>}
            </section>
          )}
          <div className="form-foot"><button type="button" className="link-button" onClick={() => { setRecovery(!recovery); setError(""); }}>{recovery ? "Return to sign in" : "Forgot or set up Login PIN?"}</button></div>
          <div className="form-foot">Prefer your password? <button type="button" className="link-button" onClick={() => { setPinMode(false); setRecovery(false); setError(""); }}>Use password</button></div>
          <div className="form-foot">New to ONTIME? <a href="/register">Create an account</a></div>
        </div>
      </main>
    </div>
  );
}
