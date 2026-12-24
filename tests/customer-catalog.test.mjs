import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyDataPlan,
  dataPlanId,
  dataPlanNetworkId,
  dataPlanSellingPrice,
  dataPlanTabs,
  detectAirtimeNetwork,
  hotDealPlans,
  normalizeNigerianPhone,
} from "../lib/customer-catalog.mjs";

test("Nigerian local and international numbers normalize and detect the Flutter operator mapping", () => {
  assert.equal(normalizeNigerianPhone("+234 803 123 4567"), "08031234567");
  assert.equal(detectAirtimeNetwork("08031234567")?.id, 1);
  assert.equal(detectAirtimeNetwork("08021234567")?.id, 2);
  assert.equal(detectAirtimeNetwork("08051234567")?.id, 3);
  assert.equal(detectAirtimeNetwork("08091234567")?.id, 4);
  assert.equal(detectAirtimeNetwork("08001234567"), null);
});

test("validity categories cover day/week/month boundaries, month text, night and unknown validity", () => {
  assert.equal(classifyDataPlan({ validity: "24 Hours" }), "Daily");
  assert.equal(classifyDataPlan({ validity: "3 Days" }), "Daily");
  assert.equal(classifyDataPlan({ validity: "4 Days" }), "Weekly");
  assert.equal(classifyDataPlan({ validity: "14 Days" }), "Weekly");
  assert.equal(classifyDataPlan({ validity: "15 Days" }), "Monthly");
  assert.equal(classifyDataPlan({ validity: "31 Days" }), "Monthly");
  assert.equal(classifyDataPlan({ validity: "1 Month" }), "Monthly");
  assert.equal(classifyDataPlan({ validity: "32 Days" }), "Other Plans");
  assert.equal(classifyDataPlan({ validity: "Unknown" }), "Other Plans");
  assert.equal(classifyDataPlan({ plan_name: "Night Bundle", validity: "12 Hours" }), "Night Plans");
  assert.equal(classifyDataPlan({ validity_category: "Weekly", validity: "1 Day" }), "Weekly");
});

test("plan tabs only add Night and Other when the returned plans need them", () => {
  assert.deepEqual(dataPlanTabs([{ validity: "1 Day" }, { validity: "30 Days" }]), ["Hot Deals", "Daily", "Weekly", "Monthly"]);
  assert.deepEqual(dataPlanTabs([{ validity: "Unknown" }, { name: "Night plan" }]), ["Hot Deals", "Daily", "Weekly", "Monthly", "Night Plans", "Other Plans"]);
});

test("selling price never falls back to supplier or legacy amount fields and IDs remain provider values", () => {
  assert.equal(dataPlanSellingPrice({ plan_amount: 200, amount: 300, price: 400 }), null);
  assert.equal(dataPlanSellingPrice({ selling_price: "500.00", plan_amount: 200 }), 500);
  assert.equal(dataPlanId({ plan_id: 28, id: 900 }), 28);
  assert.equal(dataPlanNetworkId({ network_id: 3, network: 99 }), 3);
});

test("Hot Deals uses backend featured markers or the cheapest available plan per validity group", () => {
  const daily = [{ name: "daily low", validity: "1 Day", selling_price: 100 }, { name: "daily featured", validity: "2 Days", selling_price: 300, is_featured: true }];
  assert.deepEqual(hotDealPlans(daily).map((plan) => plan.name), ["daily featured"]);
  const fallback = [...daily, { name: "weekly low", validity: "7 Days", selling_price: 150 }];
  delete fallback[1].is_featured;
  assert.deepEqual(hotDealPlans(fallback).map((plan) => plan.name), ["daily low", "weekly low"]);
});
