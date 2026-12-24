"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, dateText, money, shortId } from "@/lib/api";

type Row = Record<string, any>;
const rowsOf = (value: any): Row[] => Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : [];
const csvCell = (value: unknown) => { const text = String(value ?? "").replaceAll('"', '""'); return `"${/^[=+@\-\t\r]/.test(text) ? `'${text}` : text}"`; };

export default function AdminPlatformWallet({ token }: { token: string }) {
  const [wallet, setWallet] = useState<Row | null>(null);
  const [transactions, setTransactions] = useState<Row[]>([]);
  const [sales, setSales] = useState<Row>({ revenue: 0, supplier_cost: 0, applicable_fees: 0, gross_profit: 0 });
  const [walletFlows, setWalletFlows] = useState<Row>({ customer_deposits_credited: 0, customer_withdrawals_completed: 0, customer_withdrawals_pending: 0 });
  const [customerFlows, setCustomerFlows] = useState<Row>({ items: [], total: 0, page: 1, page_size: 25, total_pages: 0 });
  const [flowType, setFlowType] = useState("");
  const [flowStatus, setFlowStatus] = useState("");
  const [flowSearch, setFlowSearch] = useState("");
  const [flowDateFrom, setFlowDateFrom] = useState("");
  const [flowDateTo, setFlowDateTo] = useState("");
  const [flowPage, setFlowPage] = useState(1);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [direction, setDirection] = useState("");
  const [status, setStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [selected, setSelected] = useState<Row | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const flowParams = new URLSearchParams({ page: String(flowPage), page_size: "25" });
      if (flowType) flowParams.set("transaction_type", flowType);
      if (flowStatus) flowParams.set("status", flowStatus);
      if (flowSearch.trim()) flowParams.set("search", flowSearch.trim());
      if (flowDateFrom) flowParams.set("date_from", new Date(`${flowDateFrom}T00:00:00`).toISOString());
      if (flowDateTo) flowParams.set("date_to", new Date(`${flowDateTo}T23:59:59.999`).toISOString());
      const [walletRow, ledger, salesSummary, flowSummary] = await Promise.all([
        api<Row>("/admin/platform-wallet", {}, token),
        api<any>("/admin/platform-wallet/transactions", {}, token),
        api<Row>("/admin/data-pricing/revenue?page=1&page_size=1", {}, token),
        api<Row>("/admin/data-pricing/wallet-flows/summary", {}, token),
      ]);
      const flowLedger = await api<Row>(`/admin/data-pricing/wallet-flows?${flowParams}`, {}, token);
      setWallet(walletRow); setTransactions(rowsOf(ledger)); setSales(salesSummary); setWalletFlows(flowSummary); setCustomerFlows(flowLedger);
    } catch (err: any) { setError(err?.message || "Unable to load platform wallet records."); }
    finally { setBusy(false); }
  }, [flowDateFrom, flowDateTo, flowPage, flowSearch, flowStatus, flowType, token]);
  useEffect(() => { void load(); }, [load]);

  const kinds = useMemo(() => [...new Set(transactions.map((row) => String(row.transaction_type || "")).filter(Boolean))].sort(), [transactions]);
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const from = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const to = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;
    return transactions.filter((row) => {
      const created = row.created_at ? new Date(row.created_at).getTime() : NaN;
      return (!kind || row.transaction_type === kind) && (!direction || row.direction === direction) && (!status || row.status === status) &&
        (from === null || (Number.isFinite(created) && created >= from)) && (to === null || (Number.isFinite(created) && created <= to)) &&
        (!term || [row.reference, row.transaction_type, row.description, row.status].some((value) => String(value ?? "").toLowerCase().includes(term)));
    });
  }, [transactions, search, kind, direction, status, dateFrom, dateTo]);
  const total = (rows: Row[], dir: string, filter?: (row: Row) => boolean) => rows.filter((row) => row.direction === dir && (!filter || filter(row))).reduce((sum, row) => sum + Math.round(Number(row.amount || 0) * 100), 0) / 100;
  const credits = total(transactions, "credit"), debits = total(transactions, "debit");
  const commission = total(transactions, "credit", (row) => row.transaction_type === "purchase_commission");
  const refunds = total(transactions, "credit", (row) => String(row.transaction_type).includes("refund"));
  const bonuses = total(transactions, "credit", (row) => String(row.transaction_type).includes("bonus"));
  const withdrawals = total(transactions, "debit", (row) => String(row.transaction_type).includes("withdraw"));
  const settlements = total(transactions, "debit", (row) => String(row.transaction_type).includes("settlement"));
  const pageCount = Math.ceil(filtered.length / pageSize);
  const currentPage = Math.min(page, Math.max(pageCount, 1));
  const visibleRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function exportCsv() {
    const columns = ["reference", "transaction_type", "direction", "amount", "currency", "status", "description", "created_at"];
    const content = [columns.join(","), ...filtered.map((row) => columns.map((column) => csvCell(row[column])).join(","))].join("\r\n");
    const link = document.createElement("a"); const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" })); link.href = url;
    link.download = "ontime-platform-ledger.csv"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  function exportCustomerFlows() {
    const columns = ["reference", "transaction_type", "direction", "amount", "currency", "status", "provider", "provider_reference", "description", "created_at"];
    const content = [columns.join(","), ...rowsOf(customerFlows).map((row) => columns.map((column) => csvCell(row[column])).join(","))].join("\r\n");
    const link = document.createElement("a"); const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" })); link.href = url;
    link.download = `ontime-customer-wallet-flows-page-${flowPage}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  if (busy) return <div className="loading" role="status">Loading platform ledger…</div>;
  return <section aria-label="Platform wallet management">
    {error && <div className="form-error" role="alert">{error}<button className="btn secondary" onClick={() => void load()}>Retry</button></div>}
    <div className="notice">Platform ledger balance is not a bank balance or a verified withdrawable balance. BigiSub prefunding is separate. Customer deposits and withdrawals below are wallet-liability flows, not platform cash. Net profit is not shown because all operating expenses and settlements are not represented in this ledger.</div>
    <div className="stats-grid" style={{ marginTop: 18 }}>
      {[ ["Ledger balance", money(wallet?.balance), "Platform ledger · not bank cash"], ["Customer wallet liabilities", money(walletFlows.customer_wallet_liabilities), "Customer balances plus reserved withdrawals"], ["Data sales", money(sales.revenue), "Confirmed provider success"], ["Supplier costs", money(sales.supplier_cost), "BigiSub prefund stays separate"], ["Gross data profit", money(sales.gross_profit), "Recorded data revenue less cost and fees"], ["Successful purchases", money(walletFlows.successful_purchase_total), "Completed core customer purchases"], ["Pending purchases", `${walletFlows.pending_purchase_count ?? 0} · ${money(walletFlows.pending_purchase_amount)}`, "Unresolved; do not assume success"], ["Customer refunds", money(walletFlows.customer_refunds_total), "Completed customer refund credits"], ["Referral rewards", money(walletFlows.referral_rewards_total), "Customer wallet rewards; separate from purchase commissions"], ["Customer deposits credited", money(walletFlows.customer_deposits_credited), "Customer wallet funding flow"], ["Customer withdrawals completed", money(walletFlows.customer_withdrawals_completed), "Customer wallet outflow"], ["Pending customer withdrawals", money(walletFlows.customer_withdrawals_pending), "Reserved; status may change"], ["BigiSub provider float", "Not tracked", "Provider balance is not connected to this ledger"], ["Pending provider settlements", "Not tracked", "No settlement source is configured"], ["Provider funding history", "Not tracked", "No funding ledger is connected"], ["Withdrawable bank cash", "Unavailable", "No reconciled bank-cash source"], ["Platform ledger credits", money(credits), "Internal accounting ledger"], ["Platform ledger debits", money(debits), "Internal accounting ledger"], ["Commission credits", money(commission), "Platform ledger; commission settings stay disabled"], ["Bonus credits", money(bonuses), "Platform ledger entries only"], ["Refund ledger credits", money(refunds), "Platform ledger entries only"], ["Withdrawal ledger debits", money(withdrawals), "Platform ledger entries only"], ["Settlement ledger debits", money(settlements), "Platform ledger entries only"] ].map(([label, value, note]) => <div className="stat-card" key={label}><div className="stat-label">{label}</div><div className="stat-value" style={{ fontSize: 21 }}>{value}</div><div className="stat-note">{note}</div></div>)}
    </div>
    <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><h3>Platform wallet ledger</h3><div className="inline-actions"><button className="btn secondary" onClick={exportCsv} disabled={!filtered.length}>Export CSV</button><button className="btn secondary" onClick={() => void load()}>Refresh</button></div></div>
      <div className="commission-filters wallet-ledger-filters">
        <input aria-label="Search ledger" placeholder="Search reference, type, description" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        <select aria-label="Filter transaction type" value={kind} onChange={(event) => { setKind(event.target.value); setPage(1); }}><option value="">All types</option>{kinds.map((item) => <option key={item}>{item}</option>)}</select>
        <select aria-label="Filter direction" value={direction} onChange={(event) => { setDirection(event.target.value); setPage(1); }}><option value="">Credits and debits</option><option value="credit">Credits</option><option value="debit">Debits</option></select>
        <select aria-label="Filter status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="">All statuses</option>{[...new Set(transactions.map((row) => String(row.status || "")).filter(Boolean))].sort().map((item) => <option key={item}>{item}</option>)}</select>
        <input aria-label="Start date" type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }} />
        <input aria-label="End date" type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }} />
      </div>
      {!filtered.length ? <div className="empty">{transactions.length ? "No ledger entries match these filters." : "No platform ledger transactions are recorded."}</div> : <div className="table-wrap"><table className="table"><thead><tr><th>Reference</th><th>Type</th><th>Direction</th><th>Amount</th><th>Status</th><th>Date</th><th>Details</th></tr></thead><tbody>
        {visibleRows.map((row) => <tr key={row.id || row.reference}><td>{shortId(row.reference)}</td><td>{row.transaction_type || "—"}</td><td><span className={`pill ${row.direction}`}>{row.direction || "—"}</span></td><td>{money(row.amount)}</td><td>{row.status || "—"}</td><td>{dateText(row.created_at)}</td><td><button className="btn secondary" onClick={() => setSelected(row)}>View</button></td></tr>)}
      </tbody></table></div>}
      <div className="commission-pagination"><span>{filtered.length} ledger records · Page {currentPage} of {pageCount}</span><div className="inline-actions"><button className="btn secondary" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><button className="btn secondary" disabled={pageCount === 0 || currentPage >= pageCount} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>
    </div>
    <div className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><h3>Customer deposits and withdrawals</h3><button className="btn secondary" onClick={exportCustomerFlows} disabled={!rowsOf(customerFlows).length}>Export current page</button></div>
      <div className="notice">These records show customer wallet funding and withdrawal status. They are not platform bank cash or admin withdrawal availability.</div>
      <div className="commission-filters wallet-ledger-filters" style={{ marginTop: 14 }}>
        <input aria-label="Search customer wallet flow" placeholder="Search ONTIME/provider reference" value={flowSearch} onChange={(e) => { setFlowSearch(e.target.value); setFlowPage(1); }} />
        <select aria-label="Filter customer flow type" value={flowType} onChange={(e) => { setFlowType(e.target.value); setFlowPage(1); }}><option value="">Deposits and withdrawals</option><option value="deposit">Deposits</option><option value="withdrawal">Withdrawals</option></select>
        <input aria-label="Filter customer flow status" placeholder="Status (e.g. pending)" value={flowStatus} onChange={(e) => { setFlowStatus(e.target.value); setFlowPage(1); }} />
        <input aria-label="Customer flows start date" type="date" value={flowDateFrom} onChange={(e) => { setFlowDateFrom(e.target.value); setFlowPage(1); }} />
        <input aria-label="Customer flows end date" type="date" value={flowDateTo} onChange={(e) => { setFlowDateTo(e.target.value); setFlowPage(1); }} />
      </div>
      {!rowsOf(customerFlows).length ? <div className="empty">No customer deposits or withdrawals match these filters.</div> : <div className="table-wrap"><table className="table"><thead><tr><th>Reference</th><th>Type</th><th>Amount</th><th>Provider</th><th>Status</th><th>Date</th></tr></thead><tbody>{rowsOf(customerFlows).map((row) => <tr key={row.id}><td>{shortId(row.reference)}</td><td>{row.transaction_type}</td><td>{money(row.amount)}</td><td>{row.provider || "—"}</td><td>{row.status || "—"}</td><td>{dateText(row.created_at)}</td></tr>)}</tbody></table><div className="commission-pagination"><span>{customerFlows.total} wallet flows · Page {customerFlows.page} of {customerFlows.total_pages}</span><div className="inline-actions"><button className="btn secondary" disabled={flowPage <= 1} onClick={() => setFlowPage((v) => Math.max(1, v - 1))}>Previous</button><button className="btn secondary" disabled={flowPage >= customerFlows.total_pages} onClick={() => setFlowPage((v) => v + 1)}>Next</button></div></div></div>}
    </div>
    {selected && <div className="panel" style={{ marginTop: 18 }}><div className="panel-head"><h3>Ledger entry details</h3><button className="btn secondary" onClick={() => setSelected(null)}>Close</button></div><div className="commission-detail-grid">{[["Reference", selected.reference], ["Type and direction", `${selected.transaction_type} · ${selected.direction}`], ["Amount and currency", `${money(selected.amount)} ${selected.currency || "NGN"}`], ["Status", selected.status], ["Description", selected.description], ["Created", dateText(selected.created_at)], ["Balance before", money(selected.balance_before)], ["Balance after", money(selected.balance_after)]].map(([label, value]) => <div className="stat-card" key={label}><div className="stat-label">{label}</div><div style={{ marginTop: 8, overflowWrap: "anywhere", fontWeight: 700 }}>{String(value ?? "—")}</div></div>)}</div></div>}
  </section>;
}
