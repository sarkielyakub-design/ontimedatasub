const operators = [
  {
    name: "MTN",
    id: 1,
    prefixes: ["0803", "0806", "0703", "0706", "0810", "0813", "0814", "0816", "0903", "0906", "0913", "0916", "07025", "07026", "0704"],
  },
  {
    name: "Airtel",
    id: 2,
    prefixes: ["0802", "0808", "0708", "0812", "0901", "0902", "0907", "0912"],
  },
  {
    name: "Glo",
    id: 3,
    prefixes: ["0805", "0807", "0705", "0811", "0815", "0905"],
  },
  {
    name: "9mobile",
    id: 4,
    prefixes: ["0809", "0817", "0818", "0908", "0909"],
  },
];

export function normalizeNigerianPhone(value) {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("234")) digits = `0${digits.slice(3)}`;
  else if (digits.length === 10) digits = `0${digits}`;
  return digits;
}

export function detectAirtimeNetwork(value) {
  const phone = normalizeNigerianPhone(value);
  if (!/^0[789][01]\d{8}$/.test(phone)) return null;
  return operators.find(({ prefixes }) => prefixes.some((prefix) => phone.startsWith(prefix))) ?? null;
}

export function dataPlanNetworkId(plan) {
  const value = Number(plan?.network_id ?? plan?.network);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function dataPlanId(plan) {
  const value = Number(plan?.plan_id ?? plan?.id ?? plan?.plan);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function dataPlanSellingPrice(plan) {
  const value = Number(plan?.selling_price);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function explicitGroup(plan) {
  for (const key of ["validity_category", "validity_type", "duration_category", "validity_group", "plan_validity_category", "category"]) {
    const value = String(plan?.[key] ?? "").trim().toLowerCase();
    if (!value) continue;
    if (value.includes("night")) return "Night Plans";
    if (/\bdaily\b|^day$/.test(value)) return "Daily";
    if (/\bweekly\b|^week$/.test(value)) return "Weekly";
    if (/\bmonthly\b|^month$/.test(value)) return "Monthly";
    if (/\bother\b/.test(value)) return "Other Plans";
  }
  return null;
}

function durationInDays(plan) {
  for (const key of ["validity_days", "duration_days", "valid_for_days"]) {
    const value = Number(plan?.[key]);
    if (Number.isFinite(value) && value > 0) return value;
  }
  const validity = [plan?.validity, plan?.validity_period, plan?.validity_duration, plan?.duration]
    .map((value) => String(value ?? "").trim())
    .find(Boolean) ?? "";
  const match = validity.match(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|days?|d|weeks?|wks?|w|months?|mos?|mo)\b/i);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const unit = match[2].toLowerCase();
  if (unit.startsWith("h")) return amount / 24;
  if (unit.startsWith("w")) return amount * 7;
  if (unit.startsWith("m")) return amount * 30;
  return amount;
}

export function classifyDataPlan(plan) {
  const explicit = explicitGroup(plan);
  if (explicit) return explicit;
  const text = [plan?.plan_name, plan?.name, plan?.description, plan?.plan_description]
    .map((value) => String(value ?? "").toLowerCase())
    .join(" ");
  if (/\bnight\b/.test(text)) return "Night Plans";
  const days = durationInDays(plan);
  if (days === null) return "Other Plans";
  if (days <= 3) return "Daily";
  if (days <= 14) return "Weekly";
  if (days <= 31) return "Monthly";
  return "Other Plans";
}

export function dataPlanTabs(plans) {
  const groups = new Set((plans ?? []).map(classifyDataPlan));
  return ["Hot Deals", "Daily", "Weekly", "Monthly", ...(groups.has("Night Plans") ? ["Night Plans"] : []), ...(groups.has("Other Plans") ? ["Other Plans"] : [])];
}

function flaggedFeatured(plan) {
  return ["is_featured", "featured", "is_hot_deal", "hot_deal", "is_promotional", "promotional", "is_promo", "promo"]
    .some((key) => plan?.[key] === true || ["true", "1", "yes"].includes(String(plan?.[key] ?? "").toLowerCase()));
}

export function hotDealPlans(plans) {
  const featured = (plans ?? []).filter(flaggedFeatured);
  if (featured.length) return featured;
  const cheapest = new Map();
  for (const plan of plans ?? []) {
    const price = dataPlanSellingPrice(plan);
    if (price === null) continue;
    const group = classifyDataPlan(plan);
    const previous = cheapest.get(group);
    if (!previous || price < dataPlanSellingPrice(previous)) cheapest.set(group, plan);
  }
  return [...cheapest.values()];
}

export function newIdempotencyKey() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  if (globalThis.crypto?.getRandomValues) {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  throw new Error("A secure browser context is required to submit a purchase.");
}
