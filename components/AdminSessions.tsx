"use client";

import { useCallback, useEffect, useState } from "react";
import { api, dateText, shortId } from "@/lib/api";

type Row = Record<string, any>;
type Page = { items: Row[]; total: number; page: number; page_size: number; total_pages: number };

export default function AdminSessions({ token, canManage }: { token: string; canManage: boolean }) {
  const [data, setData] = useState<Page>({ items: [], total: 0, page: 1, page_size: 25, total_pages: 0 });
  const [pinResets, setPinResets] = useState<Row[]>([]);
  const [pinResetTotal, setPinResetTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    if (!canManage) { setLoading(false); return; }
    setLoading(true);
    setError("");
    try {
      const [sessions, resets] = await Promise.all([
        api<Page>(`/admin/sessions?page=${data.page}&page_size=${data.page_size}`, {}, token),
        api<any>("/admin/security/transaction-pin-resets?page=1&page_size=50", {}, token),
      ]);
      setData(sessions); setPinResets(Array.isArray(resets?.items) ? resets.items : []); setPinResetTotal(Number(resets?.total ?? 0));
    }
    catch (cause: any) { setError(cause?.message || "Unable to load authentication sessions."); }
    finally { setLoading(false); }
  }, [canManage, data.page, data.page_size, token]);
  useEffect(() => { void load(); }, [load]);

  async function revoke(row: Row) {
    if (!canManage || !window.confirm(`Revoke this ${row.subject_type} session for ${row.subject_email || row.subject_id}?`)) return;
    setBusy(row.id); setError(""); setNotice("");
    try {
      await api(`/admin/sessions/${encodeURIComponent(row.id)}`, { method: "DELETE" }, token);
      setNotice("Session revoked and recorded in the admin audit history.");
      await load();
    } catch (cause: any) { setError(cause?.message || "Unable to revoke this session."); }
    finally { setBusy(""); }
  }

  return <section className="panel">
    <div className="panel-head"><div><h2>Authentication sessions</h2><p className="muted">Review customer and administrator device sessions. Revoking a session invalidates its access and refresh tokens.</p></div><button className="btn secondary" onClick={() => void load()} disabled={loading}>Refresh</button></div>
    {error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="notice" role="status">{notice}</div>}
    {!canManage ? <div className="notice">Only a super admin can view or revoke device sessions because the records contain private account and device details.</div> : loading ? <div className="loading" role="status">Loading sessions…</div> : !data.items.length ? <div className="empty">No authentication sessions are recorded.</div> : <div className="table-wrap"><table className="table"><thead><tr><th>Account</th><th>Type</th><th>Session</th><th>Device</th><th>IP</th><th>Created</th><th>Last used</th><th>Expires</th><th>Status</th><th>Action</th></tr></thead><tbody>
      {data.items.map((row) => <tr key={row.id}><td>{row.subject_email || shortId(row.subject_id)}</td><td>{row.subject_type}</td><td>{shortId(row.id)}</td><td>{String(row.user_agent || "—").slice(0, 70)}</td><td>{row.ip_address || "—"}</td><td>{dateText(row.created_at)}</td><td>{dateText(row.last_used_at)}</td><td>{dateText(row.expires_at)}</td><td>{row.revoked_at ? "Revoked" : "Active"}</td><td><button className="btn secondary" disabled={!canManage || Boolean(row.revoked_at) || Boolean(busy)} onClick={() => void revoke(row)}>{busy === row.id ? "Revoking…" : "Revoke"}</button></td></tr>)}
    </tbody></table><div className="commission-pagination"><span>{data.total} sessions · Page {data.page} of {Math.max(data.total_pages, 1)}</span><div className="inline-actions"><button className="btn secondary" disabled={data.page <= 1 || loading} onClick={() => setData((current) => ({ ...current, page: current.page - 1 }))}>Previous</button><button className="btn secondary" disabled={data.page >= data.total_pages || loading} onClick={() => setData((current) => ({ ...current, page: current.page + 1 }))}>Next</button></div></div></div>}
    {canManage && <div style={{ marginTop: 26 }}><div className="panel-head"><div><h3>Transaction PIN reset audit</h3><p className="muted">Super-admin only. Shows reset outcomes and attempt counts; no OTP, PIN, or reset token material is available here.</p></div></div>{!pinResets.length ? <div className="empty">No transaction PIN reset requests are recorded.</div> : <div className="table-wrap"><table className="table"><thead><tr><th>Customer</th><th>Requested</th><th>Method</th><th>Status</th><th>Attempts</th><th>Completed</th><th>Review</th></tr></thead><tbody>{pinResets.map((row, index) => <tr key={`${row.customer_id}-${row.requested_at}-${index}`}><td>{row.customer_email || shortId(row.customer_id)}</td><td>{dateText(row.requested_at)}</td><td>{row.verification_method || "—"}</td><td>{row.status || "—"}</td><td>{row.attempt_count ?? 0}</td><td>{dateText(row.completed_at)}</td><td>{row.suspicious ? <span className="pill failed">Suspicious attempts</span> : "—"}</td></tr>)}</tbody></table><div className="commission-pagination"><span>{pinResetTotal} reset records · latest 50 shown</span></div></div>}</div>}
  </section>;
}
