import { describe, expect, it } from "vitest";
import type { ComplexRow } from "./conditions";
import { ageYears, classifyQuadrant, compareInvest, investPoints, yAxisMax } from "./quadrant";

describe("classifyQuadrant", () => {
  it.each([
    [199.99, 30, 2], [200, 30, 2], [200.01, 30, 1], [200, 29, 3], [200.01, 29, 4], [150, 31, 2],
  ])("far %s age %s -> %s", (far, age, q) => expect(classifyQuadrant(far, age, false)).toBe(q));
  it("준공업은 사분면을 매기지 않는다", () => expect(classifyQuadrant(150, 35, true)).toBeNull());
  it("준공업 미수집(null)은 일반 단지로 본다", () => expect(classifyQuadrant(150, 35, null)).toBe(2));
  it("축 값이 없으면 null", () => {
    expect(classifyQuadrant(null, 35, false)).toBeNull();
    expect(classifyQuadrant(150, null, false)).toBeNull();
  });
});
it("ageYears", () => { expect(ageYears(1991, 2026)).toBe(35); expect(ageYears(null, 2026)).toBeNull(); });
it("yAxisMax는 30년 기준선을 항상 담는다", () => { expect(yAxisMax([8, 12])).toBe(35); expect(yAxisMax([40])).toBe(45); expect(yAxisMax([])).toBe(35); });
it("투자성 순서", () => {
  const k = (quadrant: 1 | 2 | 3 | 4 | null, far: number | null, age: number | null, semi = false) => ({ quadrant, semi, far, age });
  const sorted = [k(4, 280, 8), k(null, 350, 31, true), k(2, 189, 35), k(null, null, 20), k(3, 185, 28), k(2, 140, 40), k(1, 225, 38)].sort(compareInvest);
  expect(sorted.map((x) => x.far)).toEqual([140, 189, 185, 225, 280, 350, null]);
});

describe("investPoints", () => {
  const row = (complex_id: number, o: Partial<ComplexRow> = {}): ComplexRow => ({
    complex_id, name: `c${complex_id}`, region_code: "1168010100", approval_year: 1990, household_count: 500,
    parking_per_household: 1, floor_area_ratio: 180, building_coverage_ratio: 20, land_share_m2: 30,
    median_price: 5e8, deal_count: 3, nearest_station_name: null, nearest_station_m: null, nearest_elementary_m: null,
    nearest_park_m: null, nearest_park_name: null, shop_count_500m: null, commute_m: null, semi_industrial: null, jibun_address: null, ...o,
  });
  it("축 값이 없으면 빼고 세며, 준공업 점은 마지막", () => {
    const r = investPoints([row(1, { semi_industrial: true, floor_area_ratio: 350 }), row(2, { floor_area_ratio: null }),
      row(3, { approval_year: null }), row(4), row(5, { floor_area_ratio: 250, approval_year: 2015, semi_industrial: false })], 2026);
    expect(r.excluded).toBe(2);
    expect(r.points.map((p) => p.complex_id)).toEqual([4, 5, 1]);
    expect(r.points[0]).toEqual({ complex_id: 4, name: "c4", far: 180, age: 36, quadrant: 2, semi: false });
    expect(r.points[2]).toMatchObject({ quadrant: null, semi: true });
  });
});
