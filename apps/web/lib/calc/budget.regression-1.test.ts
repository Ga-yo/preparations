// Regression: ISSUE-002 — 자기자본이 50억을 넘으면 예산이 50억에서 잘려 "살 수 있는 집값 50억원"으로 줄어 보이던 문제
// Found by /qa on 2026-12-06
// Report: .gstack/qa-reports/run-20261206T143000Z/qa-report-localhost-2026-12-06.md
import { expect, test } from "vitest";
import { computeBudget, type BudgetInput } from "./budget";

const base: BudgetInput = {
  date: "2026-11-03", cashAssets: 0, extraFunds: 0, annualIncome: null,
  existingDebt: 0, existingAnnualPayment: 0, ownedHouseCount: 0, isFirstTime: false, isNewlywed: false,
  hasNewborn: false, regionCode: null, exclusiveAreaM2: 59, rules: [], areas: [], products: [],
};

test("대출 없이 자기자본 100억이면 예산은 100억에서 부대비용을 뺀 값이다(50억에서 자르지 않는다)", () => {
  const r = computeBudget({ ...base, cashAssets: 10_000_000_000 });
  expect(r.maxPrice).toBeGreaterThan(9_000_000_000);
  expect(r.maxPrice + r.costs.total).toBeLessThanOrEqual(10_000_000_000);
});
