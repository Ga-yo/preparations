import { expect, it } from "vitest";
import { avgBankRate, neededLoan, priceTrend, vsNeighborhood } from "./market";
import type { LoanProduct } from "./types";

const p = (product_type: string, rate_min: number | null, rate_max: number | null) => ({ product_type, rate_min, rate_max }) as LoanProduct;

it("avgBankRate는 은행 상품만, 상품마다 (최저+최고)/2의 평균", () => {
  expect(avgBankRate([p("bank", 3.8, 4.4), p("bank", 4.0, null), p("policy", 2.0, 2.5)])).toBeCloseTo(4.05);
  expect(avgBankRate([p("policy", 2.0, 2.5)])).toBeNull();
  expect(avgBankRate([p("bank", null, null)])).toBeNull();
});
it("neededLoan", () => { expect(neededLoan(5.3575e8, 3.5e8)).toBe(1.8575e8); expect(neededLoan(3e8, 3.5e8)).toBe(0); });
it("priceTrend는 12개월 3건 미만이면 null", () => {
  expect(priceTrend([6e8], [5e8, 6e8])).toBeNull();
  expect(priceTrend([], [5e8, 6e8, 7e8])).toBeNull();
  expect(priceTrend([6.6e8], [5e8, 6e8, 7e8])).toBeCloseTo(0.1);
});
it("vsNeighborhood", () => { expect(vsNeighborhood(9e6, 1e7)).toBeCloseTo(-0.1); expect(vsNeighborhood(null, 1e7)).toBeNull(); expect(vsNeighborhood(9e6, 0)).toBeNull(); });
