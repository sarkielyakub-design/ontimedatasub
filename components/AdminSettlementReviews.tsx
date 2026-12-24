"use client";

import { useCallback, useEffect, useState } from "react";
import { api, dateText, money } from "@/lib/api";

type Review = {
  id: string; obligation_id: string; provider_reference: string;
  settlement_reference: string; evidence_reference: string;
  supplier_returned: string | number; customer_debit: string | number;
  currency: string; evidence_note: string; status: string; submitted_by: string;
  approved_by?: string | null; approval_note?: string | null;
};
type Obligation = { id: string; source_reference: string; provider_reference: string; provider_reversal_reference: string;
  amount: string | number; currency: string; status: string; reason: string; created_at?: string };
type Page<T> = { items: T[]; total: number; page: number; total_pages: number };

export default function AdminSettlementReviews({ token, canManage }: { token: string; canManage: boolean }) {
  const [reviews, setReviews] = useState<Page<Review> | null>(null);
  const [obligations, setObligations] = useState<Page<Obligation> | null>(null);
  const [reviewPage, setReviewPage] = useState(1);
  const [obligationPage, setObligationPage] = useState(1);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    if (!canManage) return;
    try {
      const [r, o] = await Promise.all([
        api<Page<Review>>(`/admin/bigisub/settlement-reviews?page=${reviewPage}&page_size=25`, {}, token),
        api<Page<Obligation>>(`/admin/bigisub/refund-obligations?page=${obligationPage}&page_size=25`, {}, token),
      ]);
      setReviews(r); setObligations(o); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load settlement reviews."); }
  }, [canManage, token, reviewPage, obligationPage]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || !selected || busy) return;
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(form.entries());
    setBusy(true); setError(""); setMessage("");
    try {
      await api(`/admin/bigisub/refund-obligations/${encodeURIComponent(selected)}/settlement-review`,
        { method: "POST", body: JSON.stringify(body) }, token);
      setMessage("Evidence submitted for independent review. No funds were posted.");
      setSelected(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Submission failed."); }
    finally { setBusy(false); }
  }
  async function decide(row: Review, action: "approve" | "reject") {
    if (!canManage || busy) return;
    const note = window.prompt(action === "approve"
      ? "Enter the independent statement verification and approved policy review notes (20+ characters)."
      : "Enter the reason for rejecting this evidence (20+ characters).");
    if (!note || note.trim().length < 20) return;
    if (action === "approve" && !window.confirm("Have you independently verified the original supplier statement, transaction, currency and returned amount under the approved policy? Approval posts financial entries.")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await api(`/admin/bigisub/settlement-reviews/${encodeURIComponent(row.id)}/${action}`,
        { method: "POST", body: JSON.stringify({ note: note.trim(), independently_verified: action === "approve" }) }, token);
      setMessage(action === "approve" ? "Settlement approved." : "Review rejected.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Review failed."); }
    finally { setBusy(false); }
  }
  if (!canManage) return null;
  const current = obligations?.items.find(o => o.id === selected);
  return <section className="panel" style={{ marginTop: 20 }}>
    <h3>Supplier settlement review</h3>
    <p className="muted">Super-admin review requires an independently verified supplier statement and an approved settlement policy. Platform ledger balances do not establish returned funds.</p>
    {error && <p role="alert" className="form-error">{error}</p>}
    {message && <p role="status" className="notice">{message}</p>}
    <label>Refund obligation
      <select value={selected} onChange={e => setSelected(e.target.value)}>
        <option value="">Select an obligation</option>
        {obligations?.items.filter(o => o.status === "awaiting_funding").map(o =>
          <option key={o.id} value={o.id}>{o.source_reference} · {o.currency} {money(o.amount)}</option>)}
      </select>
    </label>
    <div className="inline-actions">
      <button className="btn secondary" disabled={obligationPage <= 1 || busy} onClick={() => { setSelected(""); setObligationPage(p => p - 1); }}>Previous obligations</button>
      <button className="btn secondary" disabled={!obligations || obligationPage >= obligations.total_pages || busy} onClick={() => { setSelected(""); setObligationPage(p => p + 1); }}>Next obligations</button>
    </div>
    {current && <form key={current.id} onSubmit={submit} className="form-grid">
      <label>Original provider reference<input name="provider_reference" required defaultValue={current.provider_reference} maxLength={150} /></label>
      <label>Unique supplier settlement line<input name="settlement_reference" required maxLength={150} /></label>
      <label>Restricted evidence archive reference<input name="evidence_reference" required maxLength={150} /></label>
      <label>Supplier amount returned<input name="supplier_returned" required type="number" min="0.01" step="0.01" /></label>
      <label>Original customer debit<input name="customer_debit" required readOnly value={String(current.amount)} /></label>
      <label>Currency<input name="currency" readOnly value={current.currency} /></label>
      <label>Evidence notes<textarea name="evidence_note" required minLength={20} maxLength={2000} /></label>
      <button className="btn" disabled={busy} type="submit">Submit for independent review</button>
    </form>}
    <h4>Review records</h4>
    {!reviews ? <p>Loading reviews…</p> : !reviews.items.length ? <p>No settlement reviews.</p> :
      <div className="table-wrap"><table className="table"><thead><tr><th>Settlement</th><th>Evidence</th><th>Amounts</th><th>Status</th><th>Decision</th></tr></thead>
        <tbody>{reviews.items.map(r => <tr key={r.id}><td>{r.settlement_reference}<small>{r.provider_reference}</small></td>
          <td>{r.evidence_reference}<small>{r.evidence_note}</small></td><td>{r.currency} {money(r.supplier_returned)} returned / {money(r.customer_debit)} debit</td>
          <td>{r.status}<small>{r.approval_note}</small></td><td>{r.status === "pending_review" &&
            <div className="inline-actions"><button className="btn secondary" disabled={busy} onClick={() => void decide(r, "approve")}>Approve</button>
            <button className="btn secondary" disabled={busy} onClick={() => void decide(r, "reject")}>Reject</button></div>}</td></tr>)}</tbody></table></div>}
    <div className="inline-actions"><button className="btn secondary" disabled={reviewPage <= 1 || busy} onClick={() => setReviewPage(p => p - 1)}>Previous reviews</button>
      <button className="btn secondary" disabled={!reviews || reviewPage >= reviews.total_pages || busy} onClick={() => setReviewPage(p => p + 1)}>Next reviews</button></div>
  </section>;
}
