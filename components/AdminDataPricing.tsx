"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { api, dateText, money, shortId } from "@/lib/api";

type Row = Record<string, any>;
type Page<T> = { items: T[]; total: number; page: number; page_size: number; total_pages: number };
const emptyPage: Page<Row> = { items: [], total: 0, page: 1, page_size: 25, total_pages: 0 };
const csvCell = (value: unknown) => { const text = String(value ?? "").replaceAll('"', '""'); return `"${/^[=+@\-\t\r]/.test(text) ? `'${text}` : text}"`; };

export default function AdminDataPricing({ token, canManage }: { token: string; canManage: boolean }) {
  const [view, setView] = useState<"plans" | "revenue" | "pending">("plans");
  const [plans, setPlans] = useState<Page<Row>>(emptyPage);
  const [sales, setSales] = useState<Row>({ items: [], total: 0, revenue: "0", supplier_cost: "0", applicable_fees: "0", gross_profit: "0" });
  const [pendingTransactions, setPendingTransactions] = useState<Page<Row>>(emptyPage);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState("");
  const [page, setPage] = useState(1);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selected, setSelected] = useState<Row | null>(null);
  const [history, setHistory] = useState<Row[]>([]);
  const [sellingPrice, setSellingPrice] = useState("");
  const [isActive, setIsActive] = useState(false);
  const [acceptObservedCost, setAcceptObservedCost] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadPlans = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const params = new URLSearchParams({ page: String(page), page_size: "25" });
      if (search.trim()) params.set("search", search.trim());
      if (active) params.set("active", active);
      setPlans(await api<Page<Row>>(`/admin/data-pricing/plans?${params}`, {}, token));
    } catch (e: any) { setError(e?.message || "Unable to load data plan prices."); }
    finally { setBusy(false); }
  }, [active, page, search, token]);

  const loadSales = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const params = new URLSearchParams({ page: String(page), page_size: "25" });
      if (dateFrom) params.set("date_from", new Date(`${dateFrom}T00:00:00`).toISOString());
      if (dateTo) params.set("date_to", new Date(`${dateTo}T23:59:59.999`).toISOString());
      setSales(await api<Row>(`/admin/data-pricing/revenue?${params}`, {}, token));
    } catch (e: any) { setError(e?.message || "Unable to load data sales accounting."); }
    finally { setBusy(false); }
  }, [dateFrom, dateTo, page, token]);

  const loadPending = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const params = new URLSearchParams({ page: String(page), page_size: "25" });
      setPendingTransactions(await api<Page<Row>>(`/admin/data-pricing/pending-transactions?${params}`, {}, token));
    } catch (e: any) { setError(e?.message || "Unable to load pending data purchases."); }
    finally { setBusy(false); }
  }, [page, token]);

  useEffect(() => { void (view === "plans" ? loadPlans() : view === "revenue" ? loadSales() : loadPending()); }, [view, loadPlans, loadPending, loadSales]);

  const pageLabel = useMemo(() => `Page ${Math.min(page, Math.max(plans.total_pages || 1, 1))} of ${plans.total_pages}`, [page, plans.total_pages]);

  async function syncCatalogue() {
    if (!canManage || !window.confirm("Refresh the observed BigiSub catalogue? This reads supplier costs and records a sync audit; it does not change selling prices.")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<Row>("/admin/data-pricing/catalog/sync", { method: "POST" }, token);
      setNotice(`${result.count} plans checked; ${result.new_plans} added and ${result.observed_cost_changes} cost or availability changes found. No selling prices were changed.`);
      await loadPlans();
    } catch (e: any) { setError(e?.message || "Catalogue sync failed."); setBusy(false); }
  }

  async function openPlan(row: Row) {
    setSelected(row); setSellingPrice(row.selling_price == null ? "" : String(row.selling_price));
    setIsActive(Boolean(row.is_active)); setAcceptObservedCost(false); setReason(""); setHistory([]); setError("");
    try { setHistory(await api<Row[]>(`/admin/data-pricing/plans/${row.network_id}/${row.plan_id}/history`, {}, token)); }
    catch (e: any) { setError(e?.message || "Unable to load price history."); }
  }

  async function savePlan(event: FormEvent) {
    event.preventDefault(); if (!selected || !canManage) return;
    const formatted = Number(sellingPrice);
    if (!Number.isFinite(formatted) || formatted <= 0) { setError("Enter a positive selling price."); return; }
    if (isActive && !window.confirm(`Activate ${selected.network_name} ${selected.plan_name} at ${money(formatted)}? Customers will be charged this backend price.`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/admin/data-pricing/plans/${selected.network_id}/${selected.plan_id}`, {
        method: "PUT", body: JSON.stringify({ selling_price: sellingPrice, is_active: isActive, accept_observed_supplier_cost: acceptObservedCost, reason }),
      }, token);
      setNotice("Price revision saved and audit recorded."); setSelected(null); await loadPlans();
    } catch (e: any) { setError(e?.message || "Unable to save the data plan price."); setBusy(false); }
  }

  function exportSales() {
    const columns = ["reference", "provider_reference", "provider", "network_id", "plan_id", "selling_price", "supplier_cost", "applicable_fees", "gross_profit", "currency", "created_at"];
    const csv = [columns.join(","), ...(sales.items || []).map((row: Row) => columns.map((column) => csvCell(row[column])).join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a");
    link.href = url; link.download = `ontime-data-sales-page-${page}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function requeryPurchase(row: Row) {
    if (!canManage || !row.provider_reference) return;
    if (!window.confirm(`Requery BigiSub for ${row.reference}? This checks the existing transaction and does not submit another purchase.`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<Row>(`/admin/data-pricing/transactions/${row.id}/requery`, { method: "POST" }, token);
      setNotice(result.status === "pending" ? `BigiSub still reports ${row.reference} as pending; no wallet or revenue entry was changed.` : `Provider status for ${row.reference}: ${result.status}.`);
      await loadPending();
    } catch (e: any) { setError(e?.message || "Unable to requery this BigiSub purchase."); setBusy(false); }
  }

  return <section aria-label="Data pricing and sales accounting">
    {error && <div className="form-error" role="alert">{error}<button className="btn secondary" onClick={() => void (view === "plans" ? loadPlans() : view === "revenue" ? loadSales() : loadPending())}>Retry</button></div>}
    {notice && <div className="notice" role="status">{notice}</div>}
    <div className="inline-actions" style={{ margin: "12px 0 18px" }}>
      <button className={`btn ${view === "plans" ? "" : "secondary"}`} onClick={() => { setView("plans"); setPage(1); }}>Data pricing</button>
      <button className={`btn ${view === "revenue" ? "" : "secondary"}`} onClick={() => { setView("revenue"); setPage(1); }}>Sales and profit</button>
      <button className={`btn ${view === "pending" ? "" : "secondary"}`} onClick={() => { setView("pending"); setPage(1); }}>Pending reconciliation</button>
      {view === "plans" && <button className="btn secondary" disabled={!canManage || busy} onClick={() => void syncCatalogue()}>Refresh provider catalogue</button>}
      {view === "revenue" && <button className="btn secondary" disabled={!(sales.items || []).length} onClick={exportSales}>Export current page</button>}
    </div>

    {view === "plans" ? <>
      {!canManage && <div className="notice" style={{ marginBottom: 14 }}>Price changes and catalogue sync require a super admin. Supplier costs and price history are visible to admins.</div>}
      <div className="commission-filters wallet-ledger-filters">
        <input aria-label="Search data plans" placeholder="Search network or plan" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select aria-label="Filter plan status" value={active} onChange={(e) => { setActive(e.target.value); setPage(1); }}><option value="">All statuses</option><option value="true">Active</option><option value="false">Inactive</option></select>
      </div>
      {busy ? <div className="loading" role="status">Loading data pricing…</div> : !plans.items.length ? <div className="empty">No plans are synced yet. A super admin can refresh the provider catalogue.</div> : <div className="table-wrap"><table className="table"><thead><tr><th>Network / plan</th><th>Supplier cost</th><th>Observed cost</th><th>Selling price</th><th>Gross margin</th><th>Status</th><th>Revision</th><th>Manage</th></tr></thead><tbody>
        {plans.items.map((row: Row) => <tr key={row.id}><td><strong>{row.network_name}</strong><br/>{row.plan_name}{row.plan_volume ? ` · ${row.plan_volume}` : ""}</td><td>{money(row.approved_supplier_cost)}</td><td>{money(row.observed_supplier_cost)}{row.observed_supplier_cost !== row.approved_supplier_cost && <span className="pill pending">Review</span>}</td><td>{row.selling_price == null ? "Not set" : money(row.selling_price)}</td><td>{row.margin == null ? "—" : money(row.margin)}</td><td><span className={`pill ${row.is_active && !row.supplier_disabled ? "completed" : "inactive"}`}>{row.supplier_disabled ? "Provider disabled" : row.is_active ? "Active" : "Inactive"}</span></td><td>{row.revision}</td><td><button className="btn secondary" onClick={() => void openPlan(row)}>Price history / edit</button></td></tr>)}
      </tbody></table><div className="commission-pagination"><span>{plans.total} plans · {pageLabel}</span><div className="inline-actions"><button className="btn secondary" disabled={page <= 1} onClick={() => setPage((v) => Math.max(1, v - 1))}>Previous</button><button className="btn secondary" disabled={page >= plans.total_pages} onClick={() => setPage((v) => v + 1)}>Next</button></div></div></div>}
      {selected && <div className="panel" style={{ marginTop: 18 }}><div className="panel-head"><h3>{selected.network_name} · {selected.plan_name}</h3><button className="btn secondary" onClick={() => setSelected(null)}>Close</button></div>
        <div className="stats-grid"><div className="stat-card"><div className="stat-label">Approved supplier cost</div><div className="stat-value">{money(selected.approved_supplier_cost)}</div></div><div className="stat-card"><div className="stat-label">Most recently observed cost</div><div className="stat-value">{money(selected.observed_supplier_cost)}</div></div><div className="stat-card"><div className="stat-label">Last provider sync</div><div className="stat-note">{dateText(selected.last_synced_at)}</div></div></div>
        <form className="commission-config-form" style={{ marginTop: 16 }} onSubmit={savePlan}>
          <div className="field"><label htmlFor="data-selling-price">Customer selling price (NGN)</label><input id="data-selling-price" type="number" min="0.01" step="0.01" required value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} disabled={!canManage}/></div>
          <label className="commission-toggle"><input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} disabled={!canManage || selected.supplier_disabled}/>Active for customer purchase</label>
          {selected.observed_supplier_cost !== selected.approved_supplier_cost && <label className="commission-toggle"><input type="checkbox" checked={acceptObservedCost} onChange={(e) => setAcceptObservedCost(e.target.checked)} disabled={!canManage}/>I reviewed and approve the newly observed supplier cost</label>}
          <div className="field"><label htmlFor="data-price-reason">Audit reason</label><input id="data-price-reason" required minLength={5} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} disabled={!canManage}/></div>
          <button className="btn" type="submit" disabled={!canManage || busy}>Save price revision</button>
        </form>
        <h4 style={{ marginTop: 22 }}>Price change history</h4>{!history.length ? <div className="empty">No administrator price revisions recorded.</div> : <div className="table-wrap"><table className="table"><thead><tr><th>Revision</th><th>Supplier cost</th><th>Selling price</th><th>Status</th><th>Reason</th><th>Changed</th></tr></thead><tbody>{history.map((item: Row) => <tr key={item.id}><td>{item.revision}</td><td>{money(item.supplier_cost)}</td><td>{item.selling_price == null ? "Not set" : money(item.selling_price)}</td><td>{item.is_active ? "Active" : "Inactive"}</td><td>{item.reason}</td><td>{dateText(item.created_at)}</td></tr>)}</tbody></table></div>}
      </div>}
    </> : view === "revenue" ? <>
      <div className="notice">Sales revenue is recognized only after a confirmed BigiSub success. Supplier cost is shown separately; prefunded BigiSub account balances are not represented here as ONTIME cash.</div>
      <div className="commission-filters wallet-ledger-filters" style={{ marginTop: 14 }}><input aria-label="Sales start date" type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}/><input aria-label="Sales end date" type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }}/></div>
      <div className="stats-grid" style={{ marginTop: 14 }}>{[["Confirmed data sales", money(sales.revenue)], ["Supplier costs", money(sales.supplier_cost)], ["Applicable fees", money(sales.applicable_fees)], ["Gross profit", money(sales.gross_profit)]].map(([label, value]) => <div className="stat-card" key={label}><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-note">{sales.total || 0} confirmed sale records</div></div>)}</div>
      {busy ? <div className="loading" role="status">Loading sales…</div> : !(sales.items || []).length ? <div className="empty">No confirmed data sales match this date range.</div> : <div className="table-wrap" style={{ marginTop: 14 }}><table className="table"><thead><tr><th>ONTIME reference</th><th>Plan</th><th>Customer paid</th><th>Supplier cost</th><th>Fees</th><th>Gross profit</th><th>Provider reference</th><th>Date</th></tr></thead><tbody>{sales.items.map((row: Row) => <tr key={row.id}><td>{shortId(row.reference)}</td><td>{row.network_id} / {row.plan_id}</td><td>{money(row.selling_price)}</td><td>{money(row.supplier_cost)}</td><td>{money(row.applicable_fees)}</td><td>{money(row.gross_profit)}</td><td>{shortId(row.provider_reference)}</td><td>{dateText(row.created_at)}</td></tr>)}</tbody></table><div className="commission-pagination"><span>{sales.total} confirmed sales · Page {page}</span><div className="inline-actions"><button className="btn secondary" disabled={page <= 1} onClick={() => setPage((v) => Math.max(1, v - 1))}>Previous</button><button className="btn secondary" disabled={sales.items.length < 25} onClick={() => setPage((v) => v + 1)}>Next</button></div></div></div>}
    </> : <>
      <div className="notice">Requery checks the stored BigiSub transaction ID. It never submits a second purchase. A final provider-confirmed failure is refunded once; pending outcomes remain unchanged. BigiSub corrections that conflict with a previously finalized outcome are flagged for accounting review.</div>
      {busy ? <div className="loading" role="status">Loading pending data purchases…</div> : !pendingTransactions.items.length ? <div className="empty">No pending data purchases require reconciliation.</div> : <div className="table-wrap"><table className="table"><thead><tr><th>ONTIME reference</th><th>BigiSub reference</th><th>Customer charge</th><th>Created</th><th>Action</th></tr></thead><tbody>
        {pendingTransactions.items.map((row) => <tr key={row.id}><td>{shortId(row.reference)}</td><td>{row.provider_reference ? shortId(row.provider_reference) : "Missing provider reference"}</td><td>{money(row.amount)}</td><td>{dateText(row.created_at)}</td><td><button className="btn secondary" disabled={!canManage || !row.provider_reference || busy} onClick={() => void requeryPurchase(row)}>{canManage ? "Requery status" : "Super admin only"}</button></td></tr>)}
      </tbody></table><div className="commission-pagination"><span>{pendingTransactions.total} pending purchases · Page {pendingTransactions.page}</span><div className="inline-actions"><button className="btn secondary" disabled={pendingTransactions.page <= 1} onClick={() => setPage((v) => Math.max(1, v - 1))}>Previous</button><button className="btn secondary" disabled={pendingTransactions.page >= pendingTransactions.total_pages} onClick={() => setPage((v) => v + 1)}>Next</button></div></div></div>}
    </>}
  </section>;
}
