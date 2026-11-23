"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { api, dateText, money, shortId } from "@/lib/api";

type Row = Record<string, any>;
const serviceOptions = ["airtime", "data", "electricity", "result_checker"];

function rowsOf(value: any): Row[] {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.items)) return value.items;
  return [];
}

function Status({ value }: { value: unknown }) {
  const text = String(value ?? "unknown");
  return <span className={`pill ${text.toLowerCase().replaceAll(" ", "-")}`}>{text}</span>;
}

export default function AdminCommissions({
  token,
  canManage,
}: {
  token: string;
  canManage: boolean;
}) {
  const [overview, setOverview] = useState<Row | null>(null);
  const [pageData, setPageData] = useState<Row>({ items: [], total: 0, page: 1, page_size: 25, total_pages: 0 });
  const [settings, setSettings] = useState<Row[]>([]);
  const [reversals, setReversals] = useState<Row>({ items: [], total: 0, page: 1, page_size: 25, total_pages: 0 });
  const [reconciliation, setReconciliation] = useState<Row[]>([]);
  const [selected, setSelected] = useState<Row | null>(null);
  const [scope, setScope] = useState("global");
  const [enabled, setEnabled] = useState(false);
  const [calculationType, setCalculationType] = useState("percentage");
  const [commissionValue, setCommissionValue] = useState("");
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const [reason, setReason] = useState("");
  const [service, setService] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const latestScope = useMemo(
    () => settings.filter((item) => item.service_key === scope).sort((a, b) => b.revision - a.revision)[0],
    [scope, settings],
  );

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), page_size: "25" });
      if (service) params.set("service", service);
      if (statusFilter) params.set("status", statusFilter);
      if (search.trim()) params.set("search", search.trim());
      if (dateFrom) params.set("date_from", new Date(`${dateFrom}T00:00:00`).toISOString());
      if (dateTo) params.set("date_to", new Date(`${dateTo}T23:59:59`).toISOString());
      const [summary, transactions, configuration, reversalRows, pendingRows] = await Promise.all([
        api<Row>("/admin/commissions/overview", {}, token),
        api<Row>(`/admin/commissions/transactions?${params.toString()}`, {}, token),
        api<Row[]>("/admin/commissions/settings", {}, token),
        api<Row>("/admin/commissions/reversals?page=1&page_size=25", {}, token),
        api<Row[]>("/admin/commissions/reconciliation?page=1&page_size=25", {}, token),
      ]);
      setOverview(summary);
      setPageData(transactions);
      setSettings(configuration);
      setReversals(reversalRows);
      setReconciliation(pendingRows);
    } catch (e: any) {
      setError(e?.message || "Unable to load commission records.");
    } finally {
      setBusy(false);
    }
  }, [dateFrom, dateTo, page, search, service, statusFilter, token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setEnabled(Boolean(latestScope?.is_enabled));
    setCalculationType(latestScope?.calculation_type || "percentage");
    setCommissionValue(latestScope?.commission_value == null ? "" : String(latestScope.commission_value));
    setMinimum(latestScope?.minimum_commission == null ? "" : String(latestScope.minimum_commission));
    setMaximum(latestScope?.maximum_commission == null ? "" : String(latestScope.maximum_commission));
    setEffectiveFrom("");
    setReason("");
  }, [latestScope]);

  async function openDetail(id: string) {
    setSelected(null);
    setError("");
    try {
      setSelected(await api<Row>(`/admin/commissions/transactions/${encodeURIComponent(id)}`, {}, token));
    } catch (e: any) {
      setError(e?.message || "Unable to load commission details.");
    }
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    if (enabled && !window.confirm(`Save enabled commission settings for ${scope}? Only approved rates should be enabled.`)) {
      setBusy(false);
      return;
    }
    try {
      const body: Row = { is_enabled: enabled, reason: reason.trim() };
      if (scope !== "global") {
        body.calculation_type = calculationType;
        body.commission_value = commissionValue || null;
        body.calculation_basis = "customer_purchase_amount";
        body.minimum_commission = minimum || null;
        body.maximum_commission = maximum || null;
      }
      if (effectiveFrom) body.effective_from = new Date(effectiveFrom).toISOString();
      await api(`/admin/commissions/settings/${scope}`, { method: "PUT", body: JSON.stringify(body) }, token);
      setNotice("A new commission configuration revision was saved. Existing history is retained.");
      await load();
    } catch (e: any) {
      setError(e?.message || "Unable to save commission settings.");
      setBusy(false);
    }
  }

  async function postAdminAction(path: string, success: string) {
    if (!canManage) return;
    if (!window.confirm("Continue with this commission ledger action? The backend will verify authorization and transaction eligibility.")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(path, { method: "POST" }, token);
      setNotice(success);
      await load();
    } catch (e: any) {
      setError(e?.message || "Unable to complete the commission action.");
      setBusy(false);
    }
  }

  const items = rowsOf(pageData);
  const reversalsList = rowsOf(reversals);

  return (
    <section aria-label="Purchase commission management">
      <div className="notice" style={{ marginBottom: 18 }}>
        This screen shows commission records returned by the backend. Automatic commissions are disabled until an authorized super admin saves approved service rules and separately enables the global setting. ChangeNOW exchanges are excluded because they do not debit the ONTIME customer wallet.
      </div>
      {error && <div className="form-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {notice && <div className="form-success" role="status" style={{ marginBottom: 16 }}>{notice}</div>}
      {busy && <div className="loading" role="status">Loading commission data…</div>}

      {!busy && overview && <>
        <div className="stats-grid">
          {[
            ["Total earned", overview.total_earned],
            ["Net after reversals", overview.net_total],
            ["Today", overview.today_earned],
            ["This week", overview.week_earned],
            ["This month", overview.month_earned],
            ["Reversed", overview.total_reversed],
            ["Pending reversal review", overview.reversal_review_count],
            ["Purchases awaiting finalization", overview.pending_finalization_count],
          ].map(([label, value]) => (
            <div className="stat-card" key={String(label)}>
              <div className="stat-label">{label}</div>
              <div className="stat-value" style={{ fontSize: 21 }}>
                {typeof value === "number" && String(label).includes("review") || String(label).includes("finalization")
                  ? Number(value || 0).toLocaleString()
                  : money(value)}
              </div>
            </div>
          ))}
        </div>

        <div className="dash-grid">
          <div className="panel">
            <div className="panel-head"><h3>Commission by service</h3></div>
            {rowsOf(overview.by_service).length ? <div className="table-wrap"><table className="table"><thead><tr><th>Service</th><th>Purchases</th><th>Recorded commission</th></tr></thead><tbody>
              {rowsOf(overview.by_service).map((row) => <tr key={row.service_category}><td>{row.service_category}</td><td>{row.count}</td><td>{money(row.commission_amount)}</td></tr>)}
            </tbody></table></div> : <div className="empty">No commission records have been posted.</div>}
          </div>
          <div className="panel">
            <div className="panel-head"><h3>Commission by provider</h3></div>
            {rowsOf(overview.by_provider).length ? <div className="table-wrap"><table className="table"><thead><tr><th>Provider</th><th>Purchases</th><th>Recorded commission</th></tr></thead><tbody>
              {rowsOf(overview.by_provider).map((row) => <tr key={row.provider}><td>{row.provider}</td><td>{row.count}</td><td>{money(row.commission_amount)}</td></tr>)}
            </tbody></table></div> : <div className="empty">No provider commission records have been posted.</div>}
          </div>
        </div>

        <div className="panel" style={{ marginTop: 18 }}>
          <div className="panel-head"><h3>Commission history</h3><div className="inline-actions"><span className="chip">{pageData.total || 0} backend records</span><button type="button" className="btn secondary" disabled={!items.length} onClick={() => { const columns = ["reference", "purchase_reference", "customer_email", "service_category", "purchase_amount", "calculation_type", "calculation_value", "commission_amount", "currency", "status", "created_at"]; const cell = (value: unknown) => { const safe = String(value ?? "").replaceAll('"', '""'); return `"${/^[=+@\-\t\r]/.test(safe) ? `'${safe}` : safe}"`; }; const csv = [columns.join(","), ...items.map((row) => columns.map((column) => cell(row[column])).join(","))].join("\r\n"); const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = `ontime-commissions-page-${page}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 0); }}>Export current page</button></div></div>
          <form className="commission-filters" onSubmit={(e) => { e.preventDefault(); setPage(1); void load(); }}>
            <input aria-label="Search commission history" placeholder="Commission, purchase ref, or customer email" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            <select aria-label="Filter by service" value={service} onChange={(e) => { setService(e.target.value); setPage(1); }}><option value="">All services</option>{serviceOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select>
            <select aria-label="Filter by status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}><option value="">All statuses</option><option value="posted">Posted</option><option value="reversal_review">Reversal review</option><option value="reversed">Reversed</option></select>
            <input aria-label="Start date" type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} />
            <input aria-label="End date" type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} />
            <button className="btn secondary" type="submit">Apply filters</button>
          </form>
          {!items.length ? <div className="empty">No commission records match these filters.</div> : <div className="table-wrap"><table className="table"><thead><tr><th>Commission ref</th><th>Purchase ref</th><th>Customer</th><th>Service</th><th>Purchase amount</th><th>Rule</th><th>Commission</th><th>Status</th><th>Date</th></tr></thead><tbody>
            {items.map((row) => <tr key={row.id} onClick={() => void openDetail(row.id)} style={{ cursor: "pointer" }}>
              <td>{shortId(row.reference)}</td><td>{shortId(row.purchase_reference)}</td><td>{row.customer_email || shortId(row.customer_id)}</td><td>{row.service_category}</td><td>{money(row.purchase_amount)}</td>
              <td>{row.calculation_type === "percentage" ? `${row.calculation_value}%` : money(row.calculation_value)}</td><td>{money(row.commission_amount)}</td><td><Status value={row.status}/></td><td>{dateText(row.created_at)}</td>
            </tr>)}
          </tbody></table></div>}
          <div className="commission-pagination"><span>Page {pageData.page || 1} of {pageData.total_pages || 0}</span><div className="inline-actions"><button className="btn secondary" disabled={(pageData.page || 1) <= 1 || busy} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button><button className="btn secondary" disabled={(pageData.page || 1) >= (pageData.total_pages || 0) || busy} onClick={() => setPage((p) => p + 1)}>Next</button></div></div>
        </div>

        {selected && <div className="panel" style={{ marginTop: 18 }}><div className="panel-head"><h3>Commission details</h3><button className="btn secondary" onClick={() => setSelected(null)}>Close details</button></div><div className="commission-detail-grid">{[
          ["Commission reference", selected.reference], ["Original purchase reference", selected.purchase_reference], ["Customer", selected.customer_email], ["Service/provider", `${selected.service_category} / ${selected.provider}`],
          ["Purchase amount", money(selected.purchase_amount)], ["Calculation", `${selected.calculation_type}: ${selected.calculation_value} (${selected.calculation_basis})`], ["Commission amount", money(selected.commission_amount)], ["Platform ledger transaction", selected.platform_transaction_id], ["Provider reference", selected.provider_reference], ["Status/date", `${selected.status} · ${dateText(selected.created_at)}`],
        ].map(([label, value]) => <div className="stat-card" key={String(label)}><div className="stat-label">{label}</div><div style={{ marginTop: 10, overflowWrap: "anywhere", fontWeight: 700 }}>{String(value ?? "—")}</div></div>)}</div></div>}

        <div className="panel" style={{ marginTop: 18 }}><div className="panel-head"><h3>Commission reversal history</h3></div>
          {!reversalsList.length ? <div className="empty">No commission reversals are recorded.</div> : <div className="table-wrap"><table className="table"><thead><tr><th>Reversal ref</th><th>Purchase ref</th><th>Customer</th><th>Amount</th><th>Status</th><th>Review</th><th>Date</th><th>Action</th></tr></thead><tbody>
            {reversalsList.map((row) => <tr key={row.id}><td>{shortId(row.reference)}</td><td>{shortId(row.purchase_reference)}</td><td>{row.customer_email || shortId(row.customer_id)}</td><td>{money(row.amount)}</td><td><Status value={row.status}/></td><td>{row.review_note || row.reason}</td><td>{dateText(row.created_at)}</td><td>{row.status === "pending_review" && canManage ? <button className="btn secondary" disabled={busy} onClick={() => void postAdminAction(`/admin/commissions/reversals/${row.id}/retry`, "Reversal reviewed. Refreshing ledger-backed status.")}>Retry review</button> : "—"}</td></tr>)}
          </tbody></table></div>}
        </div>

        <div className="panel" style={{ marginTop: 18 }}><div className="panel-head"><h3>Provider-confirmed purchases awaiting finalization</h3></div>
          {!reconciliation.length ? <div className="empty">No confirmed purchases are waiting for ledger finalization.</div> : <div className="table-wrap"><table className="table"><thead><tr><th>Purchase ref</th><th>Provider ref</th><th>Service</th><th>Amount</th><th>Date</th><th>Action</th></tr></thead><tbody>
            {reconciliation.map((row) => <tr key={row.transaction_id}><td>{shortId(row.reference)}</td><td>{shortId(row.provider_reference)}</td><td>{row.service_category}</td><td>{money(row.amount)}</td><td>{dateText(row.created_at)}</td><td>{canManage ? <button className="btn secondary" disabled={busy} onClick={() => void postAdminAction(`/admin/commissions/reconciliation/${row.transaction_id}/finalize`, "Confirmed purchase finalized. Refreshing commission records.")}>Finalize confirmed purchase</button> : "Super admin required"}</td></tr>)}
          </tbody></table></div>}
        </div>

        <div className="panel" style={{ marginTop: 18 }}><div className="panel-head"><h3>Commission configuration</h3><span className="chip">Super admin changes are audited</span></div>
          {!canManage && <div className="notice" style={{ marginBottom: 16 }}>You can review configuration history. Only a super admin may change commission rules or enable processing.</div>}
          <form className="commission-config-form" onSubmit={saveSettings}>
            <div className="field"><label htmlFor="commission-scope">Configuration scope</label><select id="commission-scope" value={scope} onChange={(e) => setScope(e.target.value)} disabled={!canManage}><option value="global">Global master switch</option>{serviceOptions.map((item) => <option value={item} key={item}>{item}</option>)}</select></div>
            <div className="notice" style={{ alignSelf: "end" }}>{latestScope ? `Current revision ${latestScope.revision}, effective ${dateText(latestScope.effective_from)}${latestScope.effective_until ? ` until ${dateText(latestScope.effective_until)}` : ""}.` : "No configuration revision exists for this scope. It is not enabled."}</div>
            <label className="commission-toggle"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} disabled={!canManage}/><span>{scope === "global" ? "Enable commissions globally" : `Enable ${scope} commissions`}</span></label>
            {scope !== "global" && <>
              <div className="field"><label htmlFor="commission-type">Calculation type</label><select id="commission-type" value={calculationType} onChange={(e) => setCalculationType(e.target.value)} disabled={!canManage}><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option></select></div>
              <div className="field"><label htmlFor="commission-value">Approved rate/value</label><input id="commission-value" type="number" min="0.000001" step="0.000001" value={commissionValue} onChange={(e) => setCommissionValue(e.target.value)} disabled={!canManage} placeholder="Enter only an owner-approved value"/></div>
              <div className="field"><label>Calculation basis</label><input value="Customer purchase amount before service charge" readOnly aria-readonly="true" /></div>
              <div className="field"><label htmlFor="commission-min">Minimum commission (optional)</label><input id="commission-min" type="number" min="0" step="0.01" value={minimum} onChange={(e) => setMinimum(e.target.value)} disabled={!canManage} placeholder="Not configured"/></div>
              <div className="field"><label htmlFor="commission-max">Maximum commission (optional)</label><input id="commission-max" type="number" min="0.01" step="0.01" value={maximum} onChange={(e) => setMaximum(e.target.value)} disabled={!canManage} placeholder="Not configured"/></div>
            </>}
            <div className="field"><label htmlFor="commission-effective">Effective from (optional)</label><input id="commission-effective" type="datetime-local" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} disabled={!canManage}/></div>
            <div className="field"><label htmlFor="commission-reason">Reason for change</label><input id="commission-reason" minLength={5} maxLength={500} required value={reason} onChange={(e) => setReason(e.target.value)} disabled={!canManage} placeholder="Required audit reason"/></div>
            <button className="btn" type="submit" disabled={!canManage || busy}>{busy ? "Saving…" : "Save new configuration revision"}</button>
          </form>
          {!settings.length ? <div className="empty">No commission configuration records returned by the backend.</div> : <div className="table-wrap" style={{ marginTop: 18 }}><table className="table"><thead><tr><th>Scope</th><th>Revision</th><th>Enabled</th><th>Calculation</th><th>Basis</th><th>Effective start</th><th>Effective end</th><th>Reason</th></tr></thead><tbody>
            {settings.map((row) => <tr key={row.id}><td>{row.service_key}</td><td>{row.revision}</td><td><Status value={row.is_enabled ? "enabled" : "disabled"}/></td><td>{row.calculation_type ? `${row.calculation_type} ${row.commission_value}` : "—"}</td><td>{row.calculation_basis || "—"}</td><td>{dateText(row.effective_from)}</td><td>{dateText(row.effective_until)}</td><td>{row.reason}</td></tr>)}
          </tbody></table></div>}
        </div>
      </>}
    </section>
  );
}
