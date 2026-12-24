"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import CustomerServices from "@/components/CustomerServices";
import TransactionPinReset from "@/components/TransactionPinReset";
import { api, dateText, logoutWebSession, money } from "@/lib/api";

type Row = Record<string, any>;
type Section = "overview" | "services" | "wallet" | "transactions" | "referrals" | "notifications" | "security" | "profile" | "support";
const nav: { id: Section; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "⌂" }, { id: "services", label: "Services", icon: "▦" },
  { id: "wallet", label: "My wallet", icon: "◈" }, { id: "transactions", label: "Transactions", icon: "↔" },
  { id: "referrals", label: "Referrals", icon: "♧" }, { id: "notifications", label: "Notifications", icon: "♧" },
  { id: "security", label: "Security", icon: "⌑" }, { id: "profile", label: "My profile", icon: "◎" }, { id: "support", label: "Support", icon: "?" },
];
function rowsOf(value: any): Row[] {
  let v = value;
  for (let i = 0; i < 4; i++) {
    if (Array.isArray(v)) return v.filter((x) => x && typeof x === "object");
    if (!v || typeof v !== "object") return [];
    const next = v.items ?? v.results ?? v.transactions ?? v.sessions ?? v.data;
    if (next === undefined || next === v) return [];
    v = next;
  }
  return [];
}
function payload(value: any): any { return value?.data ?? value; }

export default function CustomerPortal({ token, initialUser, onLogout }: { token: string; initialUser?: Row | null; onLogout: () => void }) {
  const router = useRouter();
  const [section, setSection] = useState<Section>("overview");
  const [mobile, setMobile] = useState(false);
  const [user, setUser] = useState<Row | null>(initialUser ?? null);
  const [wallet, setWallet] = useState<Row | null>(null);
  const [transactions, setTransactions] = useState<Row[]>([]);
  const [notifications, setNotifications] = useState<Row[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [sessions, setSessions] = useState<Row[]>([]);
  const [referral, setReferral] = useState<any>(null);
  const [history, setHistory] = useState<Row[]>([]);
  const [topify, setTopify] = useState<any>(null);
  const [banks, setBanks] = useState<Row[]>([]);
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [verifiedBank, setVerifiedBank] = useState<Row | null>(null);
  const [amount, setAmount] = useState("");
  const [pin, setPin] = useState("");
  const [depositAmount, setDepositAmount] = useState("1000");
  const [depositReference, setDepositReference] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadCore = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const [me, w, tx] = await Promise.all([api<Row>("/auth/me", {}, token), api<Row>("/wallet", {}, token), api<any>("/wallet/transactions", {}, token)]);
      setUser(payload(me)); setWallet(payload(w)); setTransactions(rowsOf(tx));
    } catch (e: any) { setError(e?.message || "Unable to load your account."); }
    finally { setBusy(false); }
  }, [token]);
  useEffect(() => { void loadCore(); }, [loadCore]);
  useEffect(() => {
    if (!token || !(section === "wallet" || section === "transactions")) return;
    let active = true;
    const syncFinancialState = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const [w, tx] = await Promise.all([api<Row>("/wallet", {}, token), api<any>("/wallet/transactions", {}, token)]);
        if (active) { setWallet(payload(w)); setTransactions(rowsOf(tx)); }
      } catch { /* Preserve the last confirmed account view during temporary outages. */ }
    };
    const timer = window.setInterval(() => void syncFinancialState(), 30000);
    window.addEventListener("focus", syncFinancialState);
    document.addEventListener("visibilitychange", syncFinancialState);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", syncFinancialState); document.removeEventListener("visibilitychange", syncFinancialState); };
  }, [token, section]);

  async function loadSection(target = section) {
    setError(""); setNotice(""); setBusy(true);
    try {
      if (target === "overview" || target === "wallet" || target === "transactions") await loadCore();
      if (target === "wallet") {
        const account = await api<any>("/topify/accounts/me", {}, token);
        setTopify(account);
        if (banks.length === 0) { const result = await api<any>("/monnify/banks", {}, token); setBanks(rowsOf(result)); }
      }
      if (target === "referrals") {
        const [summary, entries] = await Promise.all([api<any>("/referrals/me", {}, token), api<any>("/referrals/history", {}, token)]);
        setReferral(payload(summary)); setHistory(rowsOf(entries));
      }
      if (target === "notifications") {
        const result = await api<any>("/notifications?limit=100", {}, token);
        setNotifications(rowsOf(result));
        setUnreadNotifications(Number(payload(result)?.unread_count ?? 0));
      }
      if (target === "security") setSessions(rowsOf(await api<any>("/auth/sessions", {}, token)));
    } catch (e: any) { setError(e?.message || "Unable to load this section."); }
    finally { setBusy(false); }
  }
  function navigate(target: Section) { setSection(target); setMobile(false); void loadSection(target); }
  async function markNotificationRead(id: string) {
    try {
      await api(`/notifications/${encodeURIComponent(id)}/read`, { method: "POST" }, token);
      setNotifications((items) => items.map((item) => String(item.id) === id ? { ...item, read_at: item.read_at ?? new Date().toISOString() } : item));
      setUnreadNotifications((count) => Math.max(0, count - 1));
    } catch (e: any) { setError(e?.message || "Could not update this notification."); }
  }
  async function markAllNotificationsRead() {
    try {
      await api("/notifications/read-all", { method: "POST" }, token);
      const now = new Date().toISOString();
      setNotifications((items) => items.map((item) => ({ ...item, read_at: item.read_at ?? now })));
      setUnreadNotifications(0);
    } catch (e: any) { setError(e?.message || "Could not update notifications."); }
  }
  async function initializeDeposit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<any>("/wallet/deposits/initialize", { method: "POST", body: JSON.stringify({ amount: Number(depositAmount) }) }, token);
      const data = payload(result); const reference = String(data?.reference ?? data?.payment_reference ?? "");
      if (reference) { setDepositReference(reference); sessionStorage.setItem("ontime-pending-deposit-reference", reference); }
      const checkout = data?.checkout_url;
      if (checkout && /^https:\/\//i.test(checkout)) window.location.assign(checkout);
      else setNotice(result?.message || "Invoice initialized. Use the returned reference to verify payment.");
    } catch (e: any) { setError(e?.message || "Could not initialize wallet funding."); }
    finally { setBusy(false); }
  }
  async function verifyDeposit(event: React.FormEvent) {
    event.preventDefault(); if (!depositReference.trim()) return;
    setBusy(true); setError("");
    try { const result = await api<any>(`/wallet/deposits/${encodeURIComponent(depositReference.trim())}/verify`, { method: "POST" }, token); setNotice(result?.message || `Deposit status: ${payload(result)?.status ?? "checked"}.`); await loadCore(); }
    catch (e: any) { setError(e?.message || "Could not verify this deposit."); }
    finally { setBusy(false); }
  }
  async function verifyBank(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setVerifiedBank(null);
    try { const result = await api<any>("/monnify/validate-bank-account", { method: "POST", body: JSON.stringify({ account_number: accountNumber, bank_code: bankCode }) }, token); setVerifiedBank(payload(result)); }
    catch (e: any) { setError(e?.message || "Bank account validation failed."); }
    finally { setBusy(false); }
  }
  async function withdraw(event: React.FormEvent) {
    event.preventDefault(); if (!verifiedBank || !window.confirm(`Confirm withdrawal of ${money(amount)} to the verified bank account?`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const saved = await api<any>("/monnify/withdrawal-bank-account", { method: "POST", body: JSON.stringify({ account_number: accountNumber, bank_code: bankCode }) }, token);
      const accountId = payload(saved)?.id ?? payload(saved)?.bank_account_id;
      if (!accountId) throw new Error("The verified bank account could not be saved for this withdrawal.");
      const result = await api<any>("/monnify/withdraw", { method: "POST", body: JSON.stringify({ amount: Number(amount), bank_account_id: accountId, transaction_pin: pin }) }, token);
      setNotice(result?.message || "Withdrawal request submitted. Review Transactions for its final status."); setPin(""); await loadCore();
    } catch (e: any) { setError(e?.message || "Withdrawal could not be submitted."); }
    finally { setBusy(false); }
  }
  async function revokeSession(id: string) {
    if (!window.confirm("Revoke this login session?")) return;
    setBusy(true); setError("");
    try { await api(`/auth/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }, token); setSessions(rowsOf(await api<any>("/auth/sessions", {}, token))); setNotice("Session revoked."); }
    catch (e: any) { setError(e?.message || "Could not revoke this session."); }
    finally { setBusy(false); }
  }
  async function logoutAll() {
    if (!window.confirm("Sign out all devices, including this session?")) return;
    setBusy(true); setError("");
    try { await api("/login/logout-all", { method: "POST" }, token); onLogout(); }
    catch (e: any) { setError(e?.message || "Could not revoke all sessions."); }
    finally { setBusy(false); }
  }
  async function copyReferral() {
    const code = String(referral?.referral_code ?? referral?.code ?? "");
    if (!code) return;
    try { await navigator.clipboard.writeText(code); setNotice("Referral code copied."); }
    catch { setNotice(`Referral code: ${code}`); }
  }
  const title = nav.find((x) => x.id === section)?.label ?? "Overview";
  const statusRows = transactions.filter((row) => filter === "all" || String(row.status ?? "").toLowerCase() === filter);
  return <div className="dashboard-shell customer-portal-shell">
    <aside className={`sidebar ${mobile ? "open" : ""}`}><div className="brand"><span className="brand-mark">O</span><span>ONTIME<small>SUBDATA LTD</small></span></div><div><div className="side-label">YOUR ACCOUNT</div><nav className="side-nav" style={{ marginTop: 12 }}>{nav.map((item) => <button key={item.id} className={`side-link ${section === item.id ? "active" : ""}`} onClick={() => navigate(item.id)}><span className="sym">{item.icon}</span>{item.label}{item.id === "notifications" && unreadNotifications > 0 && <span className="notification-count" aria-label={`${unreadNotifications} unread notifications`}>{unreadNotifications > 99 ? "99+" : unreadNotifications}</span>}</button>)}</nav></div><div className="sidebar-bottom"><button className="side-link" onClick={() => router.push("/contact")}><span className="sym">↗</span>Contact ONTIME</button><button className="side-link" onClick={onLogout}><span className="sym">⇥</span>Sign out</button></div></aside>
    <div className="dash-main"><header className="dash-top"><div style={{ display: "flex", alignItems: "center", gap: 12 }}><button className="btn secondary mobile-menu" onClick={() => setMobile(!mobile)} aria-label="Toggle menu">☰</button><div><b>ONTIME Customer Portal</b><div className="muted" style={{ fontSize: 11, marginTop: 3 }}>{title}</div></div></div><div className="inline-actions"><span className="chip">Secure session</span><button className="btn secondary" disabled={busy} onClick={() => void loadSection()}>↻ Refresh</button></div></header>
      <main className="dash-content"><div className="dash-title-row"><div><h1>{section === "overview" ? `Welcome${user?.first_name ? `, ${user.first_name}` : ""}` : title}</h1><p>Customer account and services connected to the ONTIME API.</p></div></div>
        {error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="notice" role="status">{notice}</div>}{busy && <div className="loading" aria-live="polite">Loading account information…</div>}
        {section === "overview" && !busy && <><div className="stats-grid"><article className="stat-card"><div className="stat-label">Wallet balance</div><div className="stat-value">{money(wallet?.balance)}</div><div className="stat-note">{wallet?.currency ?? "NGN"} customer wallet</div></article><article className="stat-card"><div className="stat-label">Wallet number</div><div className="stat-value" style={{ fontSize: 20 }}>{wallet?.wallet_number ?? "—"}</div><div className="stat-note">Customer wallet record</div></article><article className="stat-card"><div className="stat-label">Recent activity</div><div className="stat-value">{transactions.length}</div><div className="stat-note">Transactions returned by backend</div></article><article className="stat-card"><div className="stat-label">Account</div><div className="stat-value" style={{ fontSize: 20 }}>{user?.is_verified ? "Verified" : "Active"}</div><div className="stat-note">{user?.email ?? "Customer account"}</div></article></div><div className="panel"><div className="panel-head"><h3>Popular services</h3><button className="link-button" onClick={() => navigate("services")}>Open services →</button></div><div className="customer-quick-grid">{["Buy data", "Buy airtime", "Electricity", "Result checker"].map((x) => <button className="service-card" key={x} onClick={() => navigate("services")}>{x}<span>Backend pricing and validation</span></button>)}</div></div><TransactionList rows={transactions.slice(0, 5)} /></>}
        {section === "services" && <CustomerServices token={token} onFinancialUpdate={() => { void loadCore(); }} />}
        {section === "wallet" && <><div className="panel"><div className="panel-head"><h3>Wallet balance</h3><span className="chip">{wallet?.status ?? "Customer wallet"}</span></div><div className="stat-value">{money(wallet?.balance)}</div><p className="muted">This is your customer wallet balance, not platform cash.</p></div><div className="dash-grid"><div className="panel"><div className="panel-head"><h3>Monnify invoice funding</h3></div><form className="form" onSubmit={initializeDeposit}><label className="field"><span>Amount (NGN)</span><input type="number" min="100" max="1000000" step="0.01" required value={depositAmount} onChange={(e) => setDepositAmount(e.target.value)} /></label><button className="btn" disabled={busy}>Create secure checkout</button></form>{depositReference && <form className="form" onSubmit={verifyDeposit} style={{ marginTop: 16 }}><label className="field"><span>Payment reference</span><input required value={depositReference} onChange={(e) => setDepositReference(e.target.value)} /></label><button className="btn secondary" disabled={busy}>Verify reference</button></form>}<p className="muted">Only backend confirmed deposits change the wallet balance.</p></div><div className="panel"><div className="panel-head"><h3>Moniepoint virtual account</h3><button className="btn secondary" disabled={busy} onClick={() => void loadSection("wallet")}>Refresh</button></div><p>Status: <b>{topify?.status ?? "Not loaded"}</b></p>{topify?.data && <div className="customer-verified"><span>Account name: {topify.data.account_name ?? "—"}</span><span>Account number: {topify.data.account_number ?? "—"}</span><span>Bank: {topify.data.bank_name ?? "Moniepoint"}</span></div>}<p className="muted">Account creation alone does not credit your wallet. Topify provisions automatically when the account view is requested.</p></div></div><div className="panel" style={{ marginTop: 18 }}><div className="panel-head"><h3>Request a withdrawal</h3></div><div className="notice">A confirmed withdrawal reserves your customer wallet balance and may initiate a real bank transfer. Review every detail before confirmation.</div><form className="form customer-withdraw-form" onSubmit={verifiedBank ? withdraw : verifyBank}><label className="field"><span>Bank</span><select required value={bankCode} onChange={(e) => { setBankCode(e.target.value); setVerifiedBank(null); }}><option value="">Choose bank</option>{banks.map((row, i) => <option key={String(row.code ?? row.bank_code ?? i)} value={String(row.code ?? row.bank_code ?? "")}>{row.name ?? row.bank_name ?? row.code}</option>)}</select></label><label className="field"><span>Account number</span><input required inputMode="numeric" maxLength={10} value={accountNumber} onChange={(e) => { setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 10)); setVerifiedBank(null); }} /></label><button className="btn secondary" type="submit" disabled={busy}>{verifiedBank ? "Re-validate account" : "Verify bank account"}</button>{verifiedBank && <><div className="customer-verified"><b>{verifiedBank.account_name ?? verifiedBank.accountName ?? "Verified account"}</b><span>{verifiedBank.bank_name ?? verifiedBank.bankName ?? bankCode} · {verifiedBank.account_number ?? verifiedBank.accountNumber ?? accountNumber}</span></div><label className="field"><span>Amount (NGN)</span><input required type="number" min="100" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label><label className="field"><span>Transaction PIN</span><input required type="password" inputMode="numeric" maxLength={4} pattern="[0-9]{4}" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} /></label><TransactionPinReset token={token} onComplete={() => { setPin(""); setNotice("PIN reset. Enter the new PIN and explicitly review withdrawal details again."); }} /><button className="btn" disabled={busy}>Review and request withdrawal</button></>}</form></div><TransactionList rows={transactions.slice(0, 5)} /></>}
        {section === "transactions" && <><div className="panel"><div className="panel-head"><h3>Wallet transaction history</h3><label>Filter <select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">All statuses</option><option value="pending">Pending</option><option value="processing">Processing</option><option value="completed">Successful</option><option value="failed">Failed</option><option value="refund_pending">Refund pending</option><option value="refunded">Failed — Refunded</option><option value="reconciliation_required">Reconciliation required</option></select></label></div><TransactionList rows={statusRows} /></div><p className="muted">Status comes from the backend. Pending and failed records are never shown as successful.</p></>}
        {section === "referrals" && <><div className="panel"><div className="panel-head"><h3>Your referral</h3><button className="btn secondary" onClick={() => void copyReferral()}>Copy referral code</button></div><div className="stat-value" style={{ fontSize: 24 }}>{referral?.referral_code ?? referral?.code ?? "No code returned"}</div><p className="muted">Referral reward settings and eligibility are controlled by the backend.</p></div><div className="panel"><div className="panel-head"><h3>Referral activity</h3></div><TransactionList rows={history} empty="No referral activity returned." /></div></>}
        {section === "notifications" && <div className="panel"><div className="panel-head"><div><h3>Notifications</h3><p className="muted">Account and transaction updates from ONTIME.</p></div><button className="btn secondary" disabled={busy || unreadNotifications === 0} onClick={() => void markAllNotificationsRead()}>Mark all as read</button></div>{notifications.length === 0 ? <div className="empty">No notifications yet.</div> : <div className="notification-list">{notifications.map((item) => <article className={`notification-item ${item.read_at ? "read" : "unread"}`} key={String(item.id)}><div><div className="notification-item-heading"><b>{item.title ?? "ONTIME update"}</b>{!item.read_at && <span className="pill pending">Unread</span>}</div><p>{item.message ?? "A transaction update is available."}</p><small>{dateText(item.created_at)}{item.reference ? ` · ${item.reference}` : ""}{item.amount != null ? ` · ${money(item.amount)}` : ""}</small></div>{!item.read_at && <button className="btn secondary" disabled={busy} onClick={() => void markNotificationRead(String(item.id))}>Mark read</button>}</article>)}</div>}</div>}
        {section === "security" && <><div className="panel"><div className="panel-head"><h3>Active sessions</h3><button className="btn secondary" disabled={busy} onClick={() => void loadSection("security")}>Refresh</button></div>{sessions.length ? sessions.map((s, i) => <div className="customer-session-row" key={String(s.id ?? i)}><span><b>{s.device_name ?? s.user_agent ?? "Signed-in device"}</b><small>Last active {dateText(s.last_seen_at ?? s.created_at)}</small></span><button className="btn secondary" disabled={busy || !s.id} onClick={() => void revokeSession(String(s.id))}>Revoke</button></div>) : <div className="empty">No active sessions were returned.</div>}<button className="btn dark" disabled={busy} onClick={() => void logoutAll()}>Sign out all devices</button></div><div className="panel"><h3>Transaction PIN</h3><p className="muted">The transaction PIN is separate from your login PIN. Reset it with a code sent to your verified email, or change it using your current PIN. Resetting the PIN never submits an open purchase.</p><TransactionPinReset token={token} label="Forgot transaction PIN?" showChange /></div></>}
        {section === "profile" && <div className="panel"><div className="panel-head"><h3>Profile information</h3></div><dl className="customer-profile-grid">{[["Name", [user?.first_name, user?.last_name].filter(Boolean).join(" ")], ["Email", user?.email], ["Phone", user?.phone_number ?? user?.phone], ["Account status", user?.is_active === false ? "Inactive" : "Active"], ["Verification", user?.is_verified ? "Verified" : "Not verified"]].map(([label, value]) => <div key={String(label)}><dt>{label}</dt><dd>{value || "Not provided"}</dd></div>)}</dl><p className="muted">Profile updates are not offered by the current customer API.</p></div>}
        {section === "support" && <div className="panel"><h3>Contact ONTIME support</h3><p>Use the existing ONTIME contact page for support options.</p><a className="btn" href="/contact">Open contact page</a></div>}
        <footer className="customer-portal-footer">ONTIME SUBDATA LTD · Customer portal · Information loaded from the configured ONTIME backend</footer>
      </main></div>
  </div>;
}

function TransactionList({ rows, empty = "No transactions returned by the backend." }: { rows: Row[]; empty?: string }) {
  if (!rows.length) return <div className="panel"><div className="empty">{empty}</div></div>;
  const refundFor = (purchase: Row) => rows.find((candidate) =>
    candidate.reference === `${purchase.reference ?? purchase.transaction_reference}-REFUND` &&
    String(candidate.transaction_type ?? "").toLowerCase().includes("refund")
  );
  return <div className="panel customer-table-panel"><div className="table-wrap"><table className="table"><thead><tr><th>Reference</th><th>Type</th><th>Amount</th><th>Status and refund</th><th>Date</th></tr></thead><tbody>{rows.map((row, i) => {
    const refund = String(row.status ?? "").toLowerCase() === "refunded" ? refundFor(row) : undefined;
    const status = String(row.status ?? "unknown").toLowerCase();
    const statusLabel = status === "refunded" ? "Failed — Refunded" : status === "refund_pending" ? "Refund pending" : status === "reconciliation_required" || status === "manual_review" ? "Reconciliation required" : status === "completed" ? "Successful" : status;
    return <tr key={String(row.id ?? row.reference ?? i)}>
      <td>{row.reference ?? row.transaction_reference ?? "—"}</td>
      <td>{String(row.transaction_type ?? row.type ?? "transaction").replaceAll("_", " ")}</td>
      <td>{money(row.amount)}</td>
      <td><span className={`pill ${status}`}>{statusLabel}</span>
        {refund && <div className="refund-receipt-summary"><small>Original ref {row.reference ?? row.transaction_reference} · Original {money(row.amount)}<br />Refunded {money(refund.amount)} · Ref {refund.reference} · {dateText(refund.created_at)}<br />Wallet after refund {money(refund.balance_after)}</small><button className="link-button" type="button" onClick={() => downloadRefundReceipt(row, refund)}>Download refund receipt</button></div>}
      </td>
      <td>{dateText(row.created_at ?? row.updated_at)}</td>
    </tr>;
  })}</tbody></table></div></div>;
}

function downloadRefundReceipt(purchase: Row, refund: Row) {
  const lines = [
    "ONTIME SUBDATA LTD — REFUND RECEIPT",
    `Original transaction: ${purchase.reference ?? purchase.transaction_reference ?? "—"}`,
    `Original purchase amount: ${money(purchase.amount)}`,
    `Refunded amount: ${money(refund.amount)}`,
    `Refund reference: ${refund.reference ?? "—"}`,
    `Refund date: ${dateText(refund.created_at)}`,
    `Wallet balance after refund: ${money(refund.balance_after)}`,
    "Status: Failed — Refunded",
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = `ontime-refund-${String(refund.reference ?? "receipt").replace(/[^A-Za-z0-9_-]/g, "_")}.txt`;
  link.click();
  URL.revokeObjectURL(href);
}
