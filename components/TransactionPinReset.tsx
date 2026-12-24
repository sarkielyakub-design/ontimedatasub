"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";

type Stage = "request" | "verify" | "new_pin" | "change_pin" | "success";

export default function TransactionPinReset({ token, label = "Forgot Transaction PIN?", showChange = false, onComplete }: { token: string; label?: string; showChange?: boolean; onComplete?: () => void }) {
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<Stage>("request");
  const [challengeId, setChallengeId] = useState("");
  const [destination, setDestination] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [otp, setOtp] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || seconds < 1) return;
    const timer = window.setTimeout(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [open, seconds]);

  function close() {
    setOpen(false); setStage("request"); setChallengeId(""); setResetToken("");
    setOtp(""); setPin(""); setConfirmPin(""); setCurrentPin(""); setError(""); setSeconds(0);
  }
  async function requestCode() {
    setBusy(true); setError("");
    try {
      const result = await api<any>("/auth/transaction-pin/reset/request", { method: "POST" }, token);
      setChallengeId(String(result.challenge_id ?? "")); setDestination(String(result.destination_masked ?? ""));
      setSeconds(Number(result.resend_after_seconds ?? 60)); setStage("verify");
    } catch (e) { setError(e instanceof ApiError ? e.message : "Could not send a verification code. Please try again."); }
    finally { setBusy(false); }
  }
  async function verifyCode(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await api<any>("/auth/transaction-pin/reset/verify", { method: "POST", body: JSON.stringify({ challenge_id: challengeId, otp }) }, token);
      setResetToken(String(result.reset_token ?? "")); setOtp(""); setStage("new_pin");
    } catch (e) { setError(e instanceof ApiError ? e.message : "Code verification failed. Check your connection and retry."); }
    finally { setBusy(false); }
  }
  async function savePin(event: React.FormEvent) {
    event.preventDefault(); setError("");
    if (!/^\d{4}$/.test(pin)) { setError("Enter a four digit transaction PIN."); return; }
    if (pin !== confirmPin) { setError("The PIN entries do not match."); return; }
    setBusy(true);
    try {
      await api("/auth/transaction-pin/reset/confirm", { method: "POST", body: JSON.stringify({ challenge_id: challengeId, reset_token: resetToken, new_pin: pin, confirm_pin: confirmPin }) }, token);
      setPin(""); setConfirmPin(""); setResetToken(""); setStage("success");
    } catch (e) { setError(e instanceof ApiError ? e.message : "PIN reset failed. Please retry."); }
    finally { setBusy(false); }
  }
  async function changePin(event: React.FormEvent) {
    event.preventDefault(); setError("");
    if (!/^\d{4}$/.test(currentPin) || !/^\d{4}$/.test(pin)) { setError("Enter four digit PINs."); return; }
    if (pin !== confirmPin) { setError("The PIN entries do not match."); return; }
    setBusy(true);
    try {
      await api("/auth/transaction-pin/change", { method: "POST", body: JSON.stringify({ current_pin: currentPin, new_pin: pin, confirm_pin: confirmPin }) }, token);
      setCurrentPin(""); setPin(""); setConfirmPin(""); setStage("success");
    } catch (e) { setError(e instanceof ApiError ? e.message : "PIN change failed. Please retry."); }
    finally { setBusy(false); }
  }

  return <>
    <div className="inline-actions"><button type="button" className="link-button" onClick={() => { setStage("request"); setOpen(true); setError(""); }}>{label}</button>{showChange && <button type="button" className="link-button" onClick={() => { setStage("change_pin"); setOpen(true); setError(""); }}>Change transaction PIN</button>}</div>
    {open && <div className="customer-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) close(); }}>
      <section className="customer-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="pin-reset-title">
        <button className="customer-modal-close" type="button" aria-label="Close PIN reset" disabled={busy} onClick={close}>×</button>
        <span className="eyebrow">ACCOUNT SECURITY</span>
        <h3 id="pin-reset-title">{stage === "request" ? "Reset transaction PIN" : stage === "verify" ? "Verify your email" : stage === "new_pin" ? "Create a new PIN" : stage === "change_pin" ? "Change transaction PIN" : "PIN update complete"}</h3>
        {stage === "request" && <><p className="muted">We will send a one time code to the verified email on your signed in account.</p><button className="btn" disabled={busy} onClick={() => void requestCode()}>{busy ? "Sending…" : "Send verification code"}</button></>}
        {stage === "verify" && <form className="form" onSubmit={verifyCode}><p className="muted">Code sent to {destination || "your verified email"}.</p><label className="field"><span>Six digit code</span><input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} /></label><div className="inline-actions"><button className="btn secondary" type="button" disabled={busy || seconds > 0} onClick={() => void requestCode()}>{seconds ? `Resend in ${seconds}s` : "Resend code"}</button><button className="btn" disabled={busy || otp.length !== 6}>{busy ? "Verifying…" : "Verify code"}</button></div></form>}
        {stage === "new_pin" && <form className="form" onSubmit={savePin}><label className="field"><span>New four digit transaction PIN</span><input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" maxLength={4} required value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))} /></label><label className="field"><span>Confirm new PIN</span><input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" maxLength={4} required value={confirmPin} onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, "").slice(0, 4))} /></label><button className="btn" disabled={busy}>{busy ? "Saving securely…" : "Reset transaction PIN"}</button></form>}
        {stage === "change_pin" && <form className="form" onSubmit={changePin}><label className="field"><span>Current PIN</span><input type="password" inputMode="numeric" autoComplete="current-password" pattern="[0-9]{4}" maxLength={4} required value={currentPin} onChange={(event) => setCurrentPin(event.target.value.replace(/\D/g, "").slice(0, 4))} /></label><label className="field"><span>New four digit transaction PIN</span><input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" maxLength={4} required value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))} /></label><label className="field"><span>Confirm new PIN</span><input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" maxLength={4} required value={confirmPin} onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, "").slice(0, 4))} /></label><button className="btn" disabled={busy}>{busy ? "Saving securely…" : "Change transaction PIN"}</button></form>}
        {stage === "success" && <><p>Your transaction PIN has been updated. Return to the transaction screen and enter it to continue; no transaction has been submitted.</p><button className="btn" onClick={() => { onComplete?.(); close(); }}>Done</button></>}
        {error && <div role="alert" className="notice error" style={{ marginTop: 14 }}>{error}</div>}
      </section>
    </div>}
  </>;
}
