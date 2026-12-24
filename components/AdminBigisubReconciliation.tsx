"use client";

import { useCallback, useEffect, useState } from "react";
import { api, dateText, money, shortId } from "@/lib/api";
import AdminSettlementReviews from "./AdminSettlementReviews";

type Row = Record<string, any>;
type Page = { items: Row[]; total: number; page: number; page_size: number; total_pages: number; webhook_exceptions?: Row[] };
type WorkerHealth = { enabled: boolean; status: string; last_started_at?: string | null; last_succeeded_at?: string | null; last_error_at?: string | null; last_error_type?: string | null; processed_count?: number };

export default function AdminBigisubReconciliation({ token, canManage }: { token: string; canManage: boolean }) {
  const [page, setPage] = useState<Page>({ items: [], total: 0, page: 1, page_size: 25, total_pages: 0 });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [obligations, setObligations] = useState<Page>({ items: [], total: 0, page: 1, page_size: 100, total_pages: 0 });
  const [workerHealth, setWorkerHealth] = useState<WorkerHealth | null>(null);
  const [summary, setSummary] = useState<Row | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ page: String(page.page), page_size: String(page.page_size), transaction_status: status });
      if (search.trim()) query.set("search", search.trim());
      const [history, obligationPage, health, totals] = await Promise.all([
        api<Page>(`/admin/bigisub/reconciliation-history?${query}`, {}, token),
        api<Page>(`/admin/bigisub/refund-obligations?page=1&page_size=100`, {}, token),
        api<WorkerHealth>(`/admin/bigisub/worker-health`, {}, token),
        api<Row>(`/admin/bigisub/reconciliation-summary`, {}, token),
      ]);
      setPage(history);
      setObligations(obligationPage);
      setWorkerHealth(health);
      setSummary(totals);
    } catch (cause: any) {
      setError(cause?.message || "Unable to load pending BigiSub transactions.");
    } finally {
      setLoading(false);
    }
  }, [page.page, page.page_size, search, status, token]);

  useEffect(() => { void load(); }, [load]);

  async function requery(row: Row) {
    if (!canManage || !window.confirm(`Recheck provider status for ${row.reference}? This does not submit a new purchase.`)) return;
    setBusyId(row.id);
    setError("");
    setNotice("");
    try {
      const result = await api<Row>(`/admin/bigisub/transactions/${encodeURIComponent(row.id)}/requery`, { method: "POST" }, token);
      setNotice(`Provider status: ${result.status}.`);
      await load();
    } catch (cause: any) {
      setError(cause?.message || "BigiSub could not confirm this transaction.");
    } finally {
      setBusyId("");
    }
  }

  function exportCsv() {
    const headers = ["reference", "provider_reference", "transaction_type", "status", "amount", "provider_cost", "commission_amount", "refund_reference", "refund_amount", "refund_date", "attempts", "last_verification", "next_verification", "funding_status", "funding_reason", "notification_recorded"];
    const quote = (value: unknown) => {
      const raw = String(value ?? "");
      const safe = /^[\s]*[=+@-]/.test(raw) || /^[\t\r\n]/.test(raw) ? "'" + raw : raw;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const lines = [headers.join(","), ...page.items.map((row) => [row.reference, row.provider_reference, row.transaction_type, row.status, row.amount, row.provider_cost, row.commission_amount, row.refund?.reference, row.refund?.amount, row.refund?.created_at, row.reconciliation_attempts, row.last_verification_at, row.next_verification_at, row.funding_status, row.funding_reason, row.refund_notification_recorded].map(quote).join(","))];
    const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "ontime-bigisub-reconciliation.csv"; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <><section className="panel">
    <div className="panel-head"><div><h2>BigiSub purchase reconciliation</h2><p className="muted">Pending transactions remain pending until BigiSub confirms a final result. Recheck never resubmits a purchase. Ledger amounts below are ONTIME records, not provider cash balances.</p></div><div className="inline-actions"><button className="btn secondary" onClick={exportCsv} disabled={!page.items.length}>Export page CSV</button><button className="btn secondary" onClick={() => void load()} disabled={loading}>Refresh</button></div></div>
    {summary && <div className="stats-grid">
      {([["Pending", summary.pending], ["Confirmed failures", summary.confirmed_failures],
        ["Refunded", summary.refunded], ["Post-success corrections", summary.post_success_reversals],
        ["Manual review", summary.manual_review], ["Missing provider reference", summary.missing_provider_reference]]).map(([label, value]) =>
        <article className="stat-card" key={String(label)}><div className="stat-label">{label}</div><div className="stat-value">{value ?? "—"}</div></article>)}
      <article className="stat-card"><div className="stat-label">Customer refunds</div>{Object.entries(summary.refunded_by_currency || {}).map(([currency, amount]) => <div key={currency}>{currency} {money(amount)}</div>)}</article>
      <article className="stat-card"><div className="stat-label">Outstanding obligations</div>{Object.entries(summary.outstanding_by_currency || {}).map(([currency, amount]) => <div key={currency}>{currency} {money(amount)}</div>)}</article>
    </div>}
    {workerHealth && <div className="notice" role="status"><strong>Reconciliation worker: {workerHealth.status}</strong> · Enabled {workerHealth.enabled ? "yes" : "no"} · Last started {dateText(workerHealth.last_started_at)} · Last successful cycle {dateText(workerHealth.last_succeeded_at)} · Processed {workerHealth.processed_count ?? 0}{workerHealth.last_error_at && <span> · Last error {dateText(workerHealth.last_error_at)} ({workerHealth.last_error_type || "details withheld"})</span>}</div>}
    <div style={{ margin: "18px 0" }}><h3>Refund and funding obligations ({obligations.total})</h3>{obligations.items.length === 0 ? <div className="empty">No refund obligations recorded.</div> : <div className="table-wrap"><table className="table"><thead><tr><th>Obligation</th><th>Purchase</th><th>Provider reversal ref</th><th>Refund amount</th><th>Status / attempts</th><th>Reason</th></tr></thead><tbody>{obligations.items.map((row) => <tr key={row.id}><td>{shortId(row.reference)}<small style={{ display: "block" }}>{dateText(row.created_at)}</small></td><td>{shortId(row.source_reference)}</td><td>{shortId(row.provider_reversal_reference)}</td><td>{money(row.amount)} {row.currency || "NGN"}</td><td>{row.status}<small style={{ display: "block" }}>{row.attempts ?? 0} attempts · {dateText(row.last_attempt_at)}</small></td><td>{row.reason || "—"}{row.resolution_evidence_reference && <small style={{ display: "block" }}>Evidence: {shortId(row.resolution_evidence_reference)}</small>}</td></tr>)}</tbody></table></div>}<p className="muted">Obligation entries are outstanding refund liabilities. Platform ledger balances are not verified bank cash.</p></div>
    {error && <div className="form-error" role="alert">{error}</div>}
    {notice && <div className="notice" role="status">{notice}</div>}
    {!canManage && <div className="notice">Only a super admin can recheck provider transactions.</div>}
    <div className="commission-filters" style={{ margin: "14px 0" }}><input aria-label="Search BigiSub references" placeholder="Search ONTIME or provider reference" value={search} onChange={(event) => { setSearch(event.target.value); setPage((current) => ({ ...current, page: 1 })); }} /><select aria-label="Filter BigiSub status" value={status} onChange={(event) => { setStatus(event.target.value); setPage((current) => ({ ...current, page: 1 })); }}><option value="pending">Pending</option><option value="all">All statuses</option><option value="refund_pending">Refund processing</option><option value="completed">Successful</option><option value="refunded">Failed / refunded</option><option value="failed">Failed</option></select></div>
    {loading ? <div className="loading" role="status">Loading reconciliation records…</div> : !page.items.length ? <div className="empty">No BigiSub transactions match this view.</div> : <div className="table-wrap"><table className="table"><thead><tr><th>ONTIME / provider ref</th><th>Service</th><th>Customer debit</th><th>Provider cost</th><th>Commission</th><th>Status / refund</th><th>Verification</th><th>Action</th></tr></thead><tbody>
      {page.items.map((row) => <tr key={row.id}><td>{shortId(row.reference)}<small style={{ display: "block" }}>{shortId(row.provider_reference)}</small></td><td>{String(row.transaction_type || "—").replaceAll("_", " ")}</td><td>{money(row.amount)} {row.currency || "NGN"}</td><td>{row.provider_cost == null ? "—" : money(row.provider_cost)}</td><td>{row.commission_amount == null ? "—" : `${money(row.commission_amount)} · ${row.commission_status}`}</td><td>{row.status}{row.refund && <small style={{ display: "block" }}>Customer refund {money(row.refund.amount)} · {shortId(row.refund.reference)} · {dateText(row.refund.created_at)}</small>}{row.platform_reversal && <small style={{ display: "block" }}>Platform revenue reversal {money(row.platform_reversal.revenue_amount)} · {shortId(row.platform_reversal.revenue_ledger_reference)}; cost reversal {money(row.platform_reversal.cost_amount)} · {shortId(row.platform_reversal.cost_ledger_reference)}</small>}{row.reconciliation_exception && <small style={{ display: "block" }}>Status conflict: {row.reconciliation_exception.local_status} / provider {row.reconciliation_exception.provider_status}</small>}{row.manual_review_required && <small style={{ display: "block" }}>Review: {row.manual_review_reason || "required"}</small>}{row.commission_reversal_status === "pending_review" && <small style={{ display: "block" }}>Commission reversal requires platform review</small>}</td><td>{row.reconciliation_attempts} checks<small style={{ display: "block" }}>Last {dateText(row.last_verification_at)} · Next {dateText(row.next_verification_at)}</small></td><td><button className="btn secondary" disabled={!canManage || Boolean(busyId) || !["pending", "refund_pending"].includes(row.status) || !row.provider_reference || !workerHealth?.enabled} onClick={() => void requery(row)}>{busyId === row.id ? "Checking…" : "Recheck status"}</button></td></tr>)}
    </tbody></table><div className="commission-pagination"><span>{page.total} records · Page {page.page} of {Math.max(page.total_pages, 1)}</span><div className="inline-actions"><button className="btn secondary" disabled={page.page <= 1 || loading} onClick={() => setPage((current) => ({ ...current, page: current.page - 1 }))}>Previous</button><button className="btn secondary" disabled={page.page >= page.total_pages || loading} onClick={() => setPage((current) => ({ ...current, page: current.page + 1 }))}>Next</button></div></div></div>}
    {!!page.items.length && <div className="notice">
      <strong>Refund evidence on this page</strong>
      {page.items.filter((row) => row.status === "refunded" || row.funding_status).map((row) =>
        <div key={row.id}>{row.reference} · {row.funding_status
          ? `Funding: ${row.funding_status} — ${row.funding_reason || "Review required"}`
          : `Refund: ${row.refund?.reference || "No ledger reference"} · Notification: ${row.refund_notification_recorded ? "Recorded" : "Not recorded"}`}</div>)}
    </div>}
    {!!page.webhook_exceptions?.length && <div style={{ marginTop: 18 }}><h3>Webhook reconciliation exceptions</h3><div className="table-wrap"><table className="table"><thead><tr><th>Provider ref</th><th>ONTIME ref</th><th>Event status</th><th>Received</th></tr></thead><tbody>{page.webhook_exceptions.map((event) => <tr key={event.event_id}><td>{shortId(event.provider_reference)}</td><td>{shortId(event.request_reference)}</td><td>{event.status}</td><td>{dateText(event.received_at)}</td></tr>)}</tbody></table></div></div>}
  </section><AdminSettlementReviews token={token} canManage={canManage} /></>;
}
