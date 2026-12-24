"use client";

import Image from "next/image";
import TransactionPinReset from "@/components/TransactionPinReset";
import { useEffect, useMemo, useState } from "react";
import { api, ApiError, money } from "@/lib/api";
import {
  classifyDataPlan,
  dataPlanId,
  dataPlanNetworkId,
  dataPlanSellingPrice,
  dataPlanTabs,
  detectAirtimeNetwork,
  hotDealPlans,
  newIdempotencyKey,
  normalizeNigerianPhone,
} from "@/lib/customer-catalog.mjs";

type Row = Record<string, any>;
type Service = "data" | "airtime" | "electricity" | "exam" | "cable" | "recharge" | "smile" | "betting" | "crypto";
const operators = [
  { name: "MTN", id: 1, image: "/operators/mtn.png" },
  { name: "Airtel", id: 2, image: "/operators/airtel.png" },
  { name: "Glo", id: 3, image: "/operators/glo.png" },
  { name: "9mobile", id: 4, image: "/operators/9mobile.png" },
];
const catalogEndpoints: Partial<Record<Service, string>> = {
  cable: "/bigisub/cable/plans",
  recharge: "/bigisub/recharge-pin/plans",
  smile: "/bigisub/smile/plans",
  betting: "/bigisub/betting/billers",
};
const serviceTiles: { id: Service; title: string; detail: string; icon: string }[] = [
  { id: "data", title: "Buy data", detail: "Live plans and validity tabs", icon: "▤" },
  { id: "airtime", title: "Buy airtime", detail: "Recharge any supported operator", icon: "↗" },
  { id: "electricity", title: "Electricity", detail: "Verify meter before paying", icon: "ϟ" },
  { id: "exam", title: "Result checker", detail: "WAEC, NECO and NABTEB PINs", icon: "▣" },
  { id: "cable", title: "Cable TV", detail: "Browse the available catalogue", icon: "▣" },
  { id: "recharge", title: "Recharge PINs", detail: "Browse available PIN products", icon: "⌗" },
  { id: "smile", title: "Smile Internet", detail: "Browse current plan catalogue", icon: "⌁" },
  { id: "betting", title: "Betting billers", detail: "Browse provider billers", icon: "◉" },
  { id: "crypto", title: "Crypto exchange", detail: "ChangeNOW supported pairs", icon: "◇" },
];

function rowsOf(value: any): Row[] {
  let current = value;
  for (let depth = 0; depth < 4; depth++) {
    if (Array.isArray(current)) return current.filter((row) => row && typeof row === "object");
    if (!current || typeof current !== "object") return [];
    const next = current.items ?? current.results ?? current.plans ?? current.products ?? current.prices ?? current.providers ?? current.billers ?? current.data;
    if (next === undefined || next === current) return [];
    current = next;
  }
  return [];
}
function text(value: unknown, fallback = "") { return value == null || String(value).trim() === "" ? fallback : String(value).trim(); }
function isActive(value: unknown) { return value === true || value === 1 || ["true", "1", "active"].includes(String(value ?? "").toLowerCase()); }
function networkName(plan: Row) { return text(plan.network_name ?? plan.operator_name ?? plan.network_label, "Network"); }
function phoneIsValid(value: string) { return /^0[789][01]\d{8}$/.test(normalizeNigerianPhone(value)); }

export default function CustomerServices({ token, onFinancialUpdate }: { token: string; onFinancialUpdate: () => void }) {
  const [service, setService] = useState<Service>("data");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState<{ title: string; details: string[]; action: () => Promise<void> } | null>(null);

  const [plans, setPlans] = useState<Row[]>([]);
  const [selectedNetwork, setSelectedNetwork] = useState("");
  const [manualNetwork, setManualNetwork] = useState(false);
  const [ported, setPorted] = useState(false);
  const [dataPhone, setDataPhone] = useState("");
  const [validityTab, setValidityTab] = useState("Hot Deals");
  const [selectedPlan, setSelectedPlan] = useState<Row | null>(null);
  const [dataPin, setDataPin] = useState("");

  const [airtimePhone, setAirtimePhone] = useState("");
  const [airtimeNetwork, setAirtimeNetwork] = useState("");
  const [airtimeManual, setAirtimeManual] = useState(false);
  const [airtimeAmount, setAirtimeAmount] = useState("");
  const [airtimePin, setAirtimePin] = useState("");

  const [providers, setProviders] = useState<Row[]>([]);
  const [company, setCompany] = useState("");
  const [meterNo, setMeterNo] = useState("");
  const [meterType, setMeterType] = useState("prepaid");
  const [meterPhone, setMeterPhone] = useState("");
  const [electricityAmount, setElectricityAmount] = useState("");
  const [electricityPin, setElectricityPin] = useState("");
  const [verifiedMeter, setVerifiedMeter] = useState<Row | null>(null);

  const [examProducts, setExamProducts] = useState<Row[]>([]);
  const [exam, setExam] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [examPin, setExamPin] = useState("");
  const [catalogItems, setCatalogItems] = useState<Row[]>([]);

  const [currencies, setCurrencies] = useState<Row[]>([]);
  const [exchanges, setExchanges] = useState<Row[]>([]);
  const [fromCurrency, setFromCurrency] = useState("");
  const [toCurrency, setToCurrency] = useState("");
  const [fromAmount, setFromAmount] = useState("");
  const [destination, setDestination] = useState("");
  const [refundAddress, setRefundAddress] = useState("");
  const [cryptoResult, setCryptoResult] = useState<Row | null>(null);

  const dataNetworks = useMemo(() => [...new Set(plans.map(networkName).filter((name) => name !== "Network"))], [plans]);
  const visiblePlans = useMemo(() => {
    const operatorPlans = plans.filter((plan) => !selectedNetwork || networkName(plan).toLowerCase().includes(selectedNetwork.toLowerCase()));
    if (validityTab === "Hot Deals") return hotDealPlans(operatorPlans);
    return operatorPlans.filter((plan) => classifyDataPlan(plan) === validityTab);
  }, [plans, selectedNetwork, validityTab]);
  const tabs = useMemo(() => dataPlanTabs(plans.filter((plan) => !selectedNetwork || networkName(plan).toLowerCase().includes(selectedNetwork.toLowerCase()))), [plans, selectedNetwork]);

  async function loadDataPlans() {
    setLoading(true); setError("");
    try {
      const result = await api<any>("/bigisub/data/plans", {}, token);
      const rows = rowsOf(result).filter((plan) => {
        const enabled = plan.plan_disabled !== true && plan.plan_disabled !== 1 && String(plan.plan_disabled).toLowerCase() !== "true";
        // Keep unpriced entries visible as unavailable; suppress provider-disabled and priced inactive entries.
        const price = dataPlanSellingPrice(plan);
        return enabled && (plan.is_active === undefined || isActive(plan.is_active) || price === null);
      });
      setPlans(rows);
      setSelectedPlan(null);
      setValidityTab("Hot Deals");
    } catch (cause: any) { setError(cause?.message || "Unable to load data plans."); }
    finally { setLoading(false); }
  }

  async function loadProviders() {
    setLoading(true); setError("");
    try {
      const result = await api<any>("/bigisub/electricity/providers", {}, token);
      const rows = rowsOf(result);
      setProviders(rows);
      if (!company && rows[0]) setCompany(text(rows[0].code ?? rows[0].company));
    } catch (cause: any) { setError(cause?.message || "Unable to load electricity providers."); }
    finally { setLoading(false); }
  }

  async function loadExamPrices() {
    setLoading(true); setError("");
    try {
      const result = await api<any>("/bigisub/result-checker/prices", {}, token);
      const rows = rowsOf(result);
      setExamProducts(rows);
      if (!exam && rows[0]) setExam(text(rows[0].exam_type ?? rows[0].code ?? rows[0].exam_name ?? rows[0].exam).toUpperCase());
    } catch (cause: any) { setError(cause?.message || "Unable to load result-checker prices."); }
    finally { setLoading(false); }
  }

  async function loadCatalog(key: Service) {
    const endpoint = catalogEndpoints[key];
    if (!endpoint) return;
    setLoading(true); setError("");
    try { setCatalogItems(rowsOf(await api<any>(endpoint, {}, token))); }
    catch (cause: any) { setError(cause?.message || "Unable to load this provider catalogue."); }
    finally { setLoading(false); }
  }

  async function loadCrypto() {
    setLoading(true); setError("");
    try {
      const [catalogue, history] = await Promise.all([
        api<any>("/changenow/currencies", {}, token),
        api<any>("/changenow/exchanges", {}, token),
      ]);
      const currencyRows = rowsOf(catalogue);
      setCurrencies(currencyRows);
      setExchanges(rowsOf(history));
      if (!fromCurrency && currencyRows[0]) setFromCurrency(currencyCode(currencyRows[0]));
      if (!toCurrency && currencyRows[1]) setToCurrency(currencyCode(currencyRows[1]));
    } catch (cause: any) { setError(cause?.message || "Unable to load ChangeNOW options."); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    if (service === "data" && plans.length === 0) void loadDataPlans();
    else if (service === "electricity" && providers.length === 0) void loadProviders();
    else if (service === "exam" && examProducts.length === 0) void loadExamPrices();
    else if (catalogEndpoints[service] && catalogItems.length === 0) void loadCatalog(service);
    else if (service === "crypto" && currencies.length === 0) void loadCrypto();
    // The service selection intentionally triggers one catalogue read on entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service]);

  function prepare(title: string, details: string[], action: () => Promise<void>) {
    setError(""); setNotice(""); setConfirm({ title, details, action });
  }

  async function submit(path: string, body: Row, pendingLabel: string) {
    if (busy || pending) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<any>(path, { method: "POST", body: JSON.stringify(body) }, token);
      const status = text(result?.status ?? result?.data?.status).toLowerCase();
      if (["pending", "processing", "accepted", ""].includes(status)) {
        setPending(true);
        setNotice(result?.message || `${pendingLabel} is being verified. Check Transactions before retrying.`);
      } else if (["successful", "success", "completed"].includes(status)) {
        setNotice(result?.message || `${pendingLabel} completed. Your transaction history is being refreshed.`);
        onFinancialUpdate();
      } else {
        setNotice(result?.message || `${pendingLabel} status: ${status}. Check Transactions for the final result.`);
      }
    } catch (cause: any) {
      if (cause instanceof ApiError && (cause.status === 0 || cause.status >= 500)) {
        setPending(true);
        setNotice("The provider result is uncertain. Review Transactions before retrying this service.");
      } else setError(cause?.message || "The request could not be completed.");
    } finally { setBusy(false); setConfirm(null); }
  }

  function submitData(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedPlan || !phoneIsValid(dataPhone)) { setError("Choose a priced plan and enter a valid Nigerian mobile number."); return; }
    const network = dataPlanNetworkId(selectedPlan); const plan = dataPlanId(selectedPlan); const price = dataPlanSellingPrice(selectedPlan);
    if (!network || !plan || price === null) { setError("This package has no available administrator price."); return; }
    const body = { network, plan, phone_number: normalizeNigerianPhone(dataPhone), transaction_pin: dataPin, ported_number: ported, idempotency_key: newIdempotencyKey() };
    prepare("Confirm data purchase", [`${networkName(selectedPlan)} · ${text(selectedPlan.plan_volume ?? selectedPlan.name ?? selectedPlan.plan_name, "Data plan")}`, `Validity: ${text(selectedPlan.validity, "Not provided")}`, `Recipient: ${body.phone_number}`, `Price: ${money(price)}`], () => submit("/bigisub/data/purchase", body, "Data purchase"));
  }

  function submitAirtime(event: React.FormEvent) {
    event.preventDefault();
    const amount = Number(airtimeAmount);
    if (!phoneIsValid(airtimePhone) || !airtimeNetwork || !Number.isFinite(amount) || amount <= 0 || !/^\d{4}$/.test(airtimePin)) { setError("Enter a valid phone number, amount, network and four-digit transaction PIN."); return; }
    const operator = operators.find((row) => row.name === airtimeNetwork)!;
    const body = { network: operator.id, phone_number: normalizeNigerianPhone(airtimePhone), amount: amount.toFixed(2), airtime_type: "vtu", pin: airtimePin, idempotency_key: newIdempotencyKey() };
    prepare("Confirm airtime purchase", [`${operator.name} VTU`, `Recipient: ${body.phone_number}`, `Airtime amount: ${money(amount)}`], () => submit("/bigisub/airtime/purchase", body, "Airtime purchase"));
  }

  async function verifyMeter(event: React.FormEvent) {
    event.preventDefault(); setLoading(true); setError(""); setNotice(""); setVerifiedMeter(null);
    try {
      const result = await api<any>("/bigisub/electricity/verify", { method: "POST", body: JSON.stringify({ company, meter_no: meterNo.trim(), meter_type: meterType }) }, token);
      if (result?.success !== true || !result?.data) throw new Error(result?.message || "The meter was not confirmed by the provider.");
      setVerifiedMeter(result.data); setNotice("Meter verification succeeded. Review the returned customer details before purchasing.");
    } catch (cause: any) { setError(cause?.message || "Meter verification failed."); }
    finally { setLoading(false); }
  }

  function submitElectricity(event: React.FormEvent) {
    event.preventDefault();
    const amount = Number(electricityAmount);
    if (!verifiedMeter || !phoneIsValid(meterPhone) || !Number.isFinite(amount) || amount <= 0 || !/^\d{4}$/.test(electricityPin)) { setError("Verify the meter, then enter a valid phone number, amount and transaction PIN."); return; }
    const body = { company, meter_no: meterNo.trim(), meter_type: meterType, phone_number: normalizeNigerianPhone(meterPhone), amount: amount.toFixed(2), transaction_pin: electricityPin, idempotency_key: newIdempotencyKey() };
    prepare("Confirm electricity purchase", [`${text(verifiedMeter.customer_name, "Verified customer")}`, `${text(company)} · meter ${body.meter_no} (${meterType})`, `Electricity amount: ${money(amount)}`, "The backend determines and applies any service fee."], () => submit("/bigisub/electricity/purchase", body, "Electricity purchase"));
  }

  function submitExam(event: React.FormEvent) {
    event.preventDefault();
    const product = examProducts.find((row) => text(row.exam_type ?? row.code ?? row.exam_name ?? row.exam).toUpperCase() === exam);
    const unitPrice = Number(product?.amount ?? product?.selling_price ?? product?.price);
    if (!product || !Number.isFinite(unitPrice) || unitPrice <= 0 || !/^\d{4}$/.test(examPin)) { setError("Choose an available exam product with a current price and enter your transaction PIN."); return; }
    const body = { exam, quantity, transaction_pin: examPin, idempotency_key: newIdempotencyKey() };
    prepare("Confirm result-checker purchase", [`${exam} PIN · quantity ${quantity}`, `Unit price: ${money(unitPrice)}`, `Total: ${money(unitPrice * quantity)}`], () => submit("/bigisub/result-checker/purchase", body, "Result-checker purchase"));
  }

  async function requestCryptoExchange(event: React.FormEvent) {
    event.preventDefault();
    if (!fromCurrency || !toCurrency || fromCurrency === toCurrency || Number(fromAmount) <= 0 || destination.trim().length < 10) { setError("Select two different supported currencies and enter a valid amount and destination address."); return; }
    setLoading(true); setError(""); setNotice("");
    try {
      const params = new URLSearchParams({ from_currency: fromCurrency, to_currency: toCurrency });
      const validation = await api<any>(`/changenow/validate?${params.toString()}`, {}, token);
      if (validation?.valid !== true) throw new Error("ChangeNOW does not support this currency pair.");
      const body = { from_currency: fromCurrency, to_currency: toCurrency, from_amount: Number(fromAmount), address: destination.trim(), refund_address: refundAddress.trim() || undefined, flow: "standard", exchange_type: "direct" };
      setConfirm({ title: "Review ChangeNOW exchange", details: [`Send ${fromAmount} ${fromCurrency}`, `Receive: provider quote will be confirmed by ChangeNOW`, `Destination: ${destination.trim()}`, "Creating an exchange returns provider deposit instructions; no wallet debit is performed by this page."], action: async () => {
        setBusy(true); setError("");
        try {
          const created = await api<Row>("/changenow/exchanges", { method: "POST", body: JSON.stringify(body) }, token);
          setCryptoResult(created); setNotice("Exchange instructions were created by ChangeNOW. Review the deposit address and current status before sending funds.");
          setExchanges((rows) => [created, ...rows]);
        } catch (cause: any) { setError(cause?.message || "Unable to create the exchange."); }
        finally { setBusy(false); setConfirm(null); }
      } });
    } catch (cause: any) { setError(cause?.message || "Currency-pair validation failed."); }
    finally { setLoading(false); }
  }

  const planOperators = dataNetworks;
  const filteredPlans = visiblePlans;
  const title = serviceTiles.find((item) => item.id === service)?.title ?? "Services";

  return <section className="customer-services">
    <div className="customer-service-heading"><div><span className="eyebrow">ONTIME SERVICES</span><h2>{title}</h2><p>Products and prices are read from the ONTIME backend. Confirm details before submitting.</p></div></div>
    <div className="panel-head customer-service-tabs" aria-label="Customer services">{serviceTiles.map((item) => <button key={item.id} className={`customer-mini-tab ${service === item.id ? "active" : ""}`} onClick={() => { setService(item.id); setError(""); setNotice(""); }}>{item.title}</button>)}</div>
    {error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="notice" role="status">{notice}</div>}
    {loading && <div className="loading" aria-live="polite">Loading live catalogue…</div>}
    {service === "data" && <>
      <div className="panel customer-service-panel">
        <div className="customer-data-recipient">
          <label className="field"><span>Recipient phone number</span><input inputMode="tel" autoComplete="tel" placeholder="08012345678 or +234 803…" value={dataPhone} onChange={(event) => { const value = event.target.value; setDataPhone(value); setSelectedPlan(null); if (!ported && !manualNetwork) { const detected = detectAirtimeNetwork(value); setSelectedNetwork(detected?.name ?? ""); } }} /></label>
          <label className="customer-check"><input type="checkbox" checked={ported} onChange={(event) => { const next = event.target.checked; setPorted(next); setSelectedPlan(null); if (!manualNetwork) { const detected = next ? null : detectAirtimeNetwork(dataPhone); setSelectedNetwork(detected?.name ?? ""); } }} /> This number has been ported</label>
        </div>
        <div className="customer-network-row">{planOperators.map((operator) => <button key={operator} className={`customer-network-card ${selectedNetwork === operator ? "active" : ""}`} onClick={() => { setSelectedNetwork(selectedNetwork === operator ? "" : operator); setManualNetwork(true); setSelectedPlan(null); }}><span className="operator-logo">{operatorImage(operator) ? <Image src={operatorImage(operator)!} alt="" width={64} height={64} /> : <span aria-hidden="true">◉</span>}</span><span>{operator}</span>{selectedNetwork === operator && <b aria-label="Selected">✓</b>}</button>)}</div>
        <div className="customer-section-title"><h3>Data plans</h3><button className="btn secondary" disabled={loading} onClick={() => void loadDataPlans()}>Refresh prices</button></div>
        <div className="customer-validity-tabs" role="tablist" aria-label="Data validity">{tabs.map((tab) => <button role="tab" aria-selected={validityTab === tab} key={tab} className={validityTab === tab ? "active" : ""} onClick={() => { setValidityTab(tab); setSelectedPlan(null); }}>{tab}</button>)}</div>
        {filteredPlans.length ? <div className="data-plan-grid">{filteredPlans.map((plan, index) => {
          const price = dataPlanSellingPrice(plan); const selected = selectedPlan === plan;
          const key = `${dataPlanNetworkId(plan)}-${dataPlanId(plan)}-${index}`;
          return <button type="button" key={key} className={`data-plan-card ${selected ? "selected" : ""} ${price === null ? "unpriced" : ""}`} disabled={price === null || pending} onClick={() => setSelectedPlan(plan)}>
            <strong>{text(plan.plan_volume ?? plan.size ?? plan.plan_name ?? plan.name, "Data plan")}</strong><span>{text(plan.validity, "Validity not provided")}</span><b>{price === null ? "Price unavailable" : money(price)}</b>{selected && <i aria-label="Selected">✓</i>}
          </button>;
        })}</div> : <div className="empty">{plans.length ? "No packages match this operator and validity period." : "No active data plans were returned by the backend."}</div>}
        <form className="form customer-purchase-form" onSubmit={submitData}>
          <div className="field"><label htmlFor="data-transaction-pin">Transaction PIN</label><input id="data-transaction-pin" type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" maxLength={4} required value={dataPin} onChange={(event) => setDataPin(event.target.value.replace(/\D/g, "").slice(0, 4))} /></div>
          <button className="btn" disabled={busy || pending || !selectedPlan || !phoneIsValid(dataPhone) || !/^\d{4}$/.test(dataPin)} type="submit">{pending ? "Purchase awaiting status" : busy ? "Submitting…" : "Continue"}</button>
        </form>
      </div>
    </>}
    {service === "airtime" && <div className="panel customer-service-panel"><form className="form" onSubmit={submitAirtime}>
      <label className="field"><span>Recipient phone number</span><input autoComplete="tel" inputMode="tel" value={airtimePhone} placeholder="08012345678" onChange={(event) => { const value = event.target.value; setAirtimePhone(value); if (!airtimeManual) { const detected = detectAirtimeNetwork(value); setAirtimeNetwork(detected?.name ?? ""); } }} /></label>
      <div className="customer-network-row">{operators.map((operator) => <button type="button" key={operator.name} className={`customer-network-card ${airtimeNetwork === operator.name ? "active" : ""}`} onClick={() => { setAirtimeNetwork(operator.name); setAirtimeManual(true); }}><span className="operator-logo"><Image src={operator.image} alt="" width={64} height={64} /></span><span>{operator.name}</span>{airtimeNetwork === operator.name && <b>✓</b>}</button>)}</div>
      <label className="field"><span>Amount (₦)</span><input type="number" min="1" step="0.01" inputMode="decimal" value={airtimeAmount} onChange={(event) => setAirtimeAmount(event.target.value)} /></label>
      <label className="field"><span>Transaction PIN</span><input type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" value={airtimePin} onChange={(event) => setAirtimePin(event.target.value.replace(/\D/g, "").slice(0, 4))} /></label>
      <button className="btn" disabled={busy || pending}>{pending ? "Purchase awaiting status" : busy ? "Submitting…" : "Review airtime purchase"}</button>
    </form></div>}
    {service === "electricity" && <div className="panel customer-service-panel"><div className="notice">A successful meter verification is required before purchase. The backend calculates any applicable service fee.</div><form className="form" onSubmit={verifiedMeter ? submitElectricity : verifyMeter}>
      <label className="field"><span>Electricity provider</span><select required value={company} onChange={(event) => { setCompany(event.target.value); setVerifiedMeter(null); }}><option value="">Choose provider</option>{providers.map((provider, index) => <option key={String(provider.code ?? provider.company ?? index)} value={String(provider.code ?? provider.company ?? "")}>{text(provider.name ?? provider.provider_name ?? provider.code ?? provider.company)}</option>)}</select></label>
      <label className="field"><span>Meter number</span><input required minLength={5} value={meterNo} onChange={(event) => { setMeterNo(event.target.value); setVerifiedMeter(null); }} /></label>
      <label className="field"><span>Meter type</span><select value={meterType} onChange={(event) => { setMeterType(event.target.value); setVerifiedMeter(null); }}><option value="prepaid">Prepaid</option><option value="postpaid">Postpaid</option></select></label>
      {!verifiedMeter ? <button className="btn" disabled={loading || busy}>Verify meter</button> : <>
        <div className="customer-verified"><b>Verified customer</b><span>{text(verifiedMeter.customer_name, "Name not returned")}</span><span>{text(verifiedMeter.address, "Address not returned")}</span></div>
        <label className="field"><span>Phone number</span><input required inputMode="tel" value={meterPhone} onChange={(event) => setMeterPhone(event.target.value)} placeholder="08012345678" /></label>
        <label className="field"><span>Electricity amount (₦)</span><input required type="number" min="1" step="0.01" value={electricityAmount} onChange={(event) => setElectricityAmount(event.target.value)} /></label>
        <label className="field"><span>Transaction PIN</span><input required type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" value={electricityPin} onChange={(event) => setElectricityPin(event.target.value.replace(/\D/g, "").slice(0, 4))} /></label>
        <button className="btn" disabled={busy || pending}>{pending ? "Purchase awaiting status" : busy ? "Submitting…" : "Review electricity purchase"}</button>
      </>}
    </form></div>}
    {service === "exam" && <div className="panel customer-service-panel"><form className="form" onSubmit={submitExam}>
      <label className="field"><span>Exam PIN type</span><select required value={exam} onChange={(event) => setExam(event.target.value)}><option value="">Choose exam</option>{examProducts.map((row, index) => { const code = text(row.exam_type ?? row.code ?? row.exam_name ?? row.exam).toUpperCase(); return code && ["WAEC", "NECO", "NABTEB"].includes(code) ? <option key={`${code}-${index}`} value={code}>{code}</option> : null; })}</select></label>
      {exam && <div className="customer-price-note">Unit price: {(() => { const row = examProducts.find((item) => text(item.exam_type ?? item.code ?? item.exam_name ?? item.exam).toUpperCase() === exam); const price = Number(row?.amount ?? row?.selling_price ?? row?.price); return Number.isFinite(price) && price > 0 ? money(price) : "Price unavailable"; })()}</div>}
      <label className="field"><span>Quantity</span><input type="number" min="1" max="20" step="1" value={quantity} onChange={(event) => setQuantity(Math.min(20, Math.max(1, Number(event.target.value) || 1)))} /></label>
      <label className="field"><span>Transaction PIN</span><input type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" value={examPin} onChange={(event) => setExamPin(event.target.value.replace(/\D/g, "").slice(0, 4))} /></label>
      <button className="btn" disabled={busy || pending || !exam}>{pending ? "Purchase awaiting status" : busy ? "Submitting…" : "Review PIN purchase"}</button>
    </form></div>}
    {catalogEndpoints[service] && <div className="panel customer-service-panel"><div className="notice">This backend exposes this service catalogue for browsing, but no customer purchase route is available in the current API. No purchase button is shown.</div>{catalogItems.length ? <div className="catalog-grid">{catalogItems.map((item, index) => <article className="catalog-card" key={String(item.id ?? item.code ?? index)}><strong>{text(item.name ?? item.title ?? item.plan_name ?? item.product_name ?? item.biller_name ?? item.code, "Available option")}</strong><span>{text(item.description ?? item.validity ?? item.plan_volume, "Provider catalogue entry")}</span>{item.selling_price != null && <b>{money(item.selling_price)}</b>}</article>)}</div> : !loading && <div className="empty">No options were returned by this provider catalogue.</div>}</div>}
    {service === "crypto" && <div className="panel customer-service-panel"><div className="notice">The backend validates supported pairs and returns ChangeNOW deposit instructions. Review them before sending any external funds.</div><form className="form" onSubmit={requestCryptoExchange}>
      <label className="field"><span>From currency</span><select value={fromCurrency} onChange={(event) => setFromCurrency(event.target.value)}><option value="">Choose currency</option>{currencies.map((row, index) => <option key={`${currencyCode(row)}-${index}`} value={currencyCode(row)}>{currencyLabel(row)}</option>)}</select></label>
      <label className="field"><span>To currency</span><select value={toCurrency} onChange={(event) => setToCurrency(event.target.value)}><option value="">Choose currency</option>{currencies.map((row, index) => <option key={`${currencyCode(row)}-${index}`} value={currencyCode(row)}>{currencyLabel(row)}</option>)}</select></label>
      <label className="field"><span>Amount to send</span><input type="number" min="0.00000001" step="any" value={fromAmount} onChange={(event) => setFromAmount(event.target.value)} /></label>
      <label className="field"><span>Destination wallet address</span><input autoComplete="off" value={destination} onChange={(event) => setDestination(event.target.value)} /></label>
      <label className="field"><span>Refund address (optional)</span><input autoComplete="off" value={refundAddress} onChange={(event) => setRefundAddress(event.target.value)} /></label>
      <button className="btn" disabled={busy || loading}>{busy ? "Submitting…" : "Validate and review exchange"}</button>
    </form>{cryptoResult && <div className="customer-verified"><b>ChangeNOW exchange created</b><span>Status: {text(cryptoResult.status, "pending")}</span><span>Deposit address: {text(cryptoResult.deposit_address, "Not returned")}</span><span>Exchange reference: {text(cryptoResult.id, "Not returned")}</span></div>}{exchanges.length > 0 && <div className="catalog-grid">{exchanges.map((row, index) => <article className="catalog-card" key={String(row.id ?? index)}><strong>{text(row.from_amount)} {text(row.from_currency)} → {text(row.to_currency)}</strong><span>Status: {text(row.status, "unknown")}</span><span>{text(row.created_at)}</span></article>)}</div>}</div>}
    {confirm && <div className="customer-modal-backdrop" role="presentation"><section className="customer-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="customer-confirm-title"><button className="customer-modal-close" type="button" aria-label="Close confirmation" onClick={() => setConfirm(null)}>×</button><span className="eyebrow">FINAL REVIEW</span><h3 id="customer-confirm-title">{confirm.title}</h3><ul>{confirm.details.map((detail) => <li key={detail}>{detail}</li>)}</ul><p className="muted">The backend verifies the transaction PIN, price and wallet balance. An uncertain result will be left for status review rather than submitted again.</p>{!confirm.title.toLowerCase().includes("changenow") && <TransactionPinReset token={token} onComplete={() => { setDataPin(""); setAirtimePin(""); setElectricityPin(""); setExamPin(""); setConfirm(null); }} />}<div className="inline-actions"><button type="button" className="btn secondary" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button><button type="button" className="btn" disabled={busy} onClick={() => void confirm.action()}>{busy ? "Submitting…" : "Confirm"}</button></div></section></div>}
  </section>;
}

function operatorImage(name: string) {
  const normalized = name.toLowerCase();
  if (normalized.includes("mtn")) return "/operators/mtn.png";
  if (normalized.includes("airtel")) return "/operators/airtel.png";
  if (normalized.includes("glo")) return "/operators/glo.png";
  if (normalized.includes("9mobile") || normalized.includes("etisalat")) return "/operators/9mobile.png";
  return "";
}
function currencyCode(row: Row) { return text(row.ticker ?? row.code ?? row.currency ?? row.symbol ?? row.name).toLowerCase(); }
function currencyLabel(row: Row) { return [text(row.ticker ?? row.code ?? row.currency ?? row.symbol), text(row.name ?? row.network)].filter(Boolean).join(" · "); }
