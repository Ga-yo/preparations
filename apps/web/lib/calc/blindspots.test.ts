import { describe, expect, it } from "vitest";
import { blindspotFacts } from "./blindspots";
import type { ComplexRow } from "./conditions";

const X = (o: Partial<ComplexRow> = {}): ComplexRow => ({
  complex_id: 1, name: "c", region_code: "1168010100", approval_year: 2015, household_count: 500,
  parking_per_household: 1, floor_area_ratio: 200, building_coverage_ratio: 20, land_share_m2: 30,
  median_price: 500_000_000, deal_count: 10,
  nearest_station_name: null, nearest_station_m: null, nearest_elementary_m: null, nearest_park_m: null, nearest_park_name: null,
  shop_count_500m: null, commute_m: null, semi_industrial: null, jibun_address: null, ...o,
});
const base = { householdSize: null, areaMin: null, areaMax: null, redevelopmentInterest: false, pool: [], todayYear: 2026, months: 12 };

describe("blindspotFacts", () => {
  it("가구원 수로 법정 최소 주거면적을 찾는다, 7인 이상은 6인 값", () => {
    expect(blindspotFacts({ ...base, householdSize: 4 }).min_area_m2).toBe(43);
    expect(blindspotFacts({ ...base, householdSize: 8 }).min_area_m2).toBe(55);
    expect(blindspotFacts({ ...base, householdSize: 0 })).toMatchObject({ household_size: null, min_area_m2: null });
  });
  it("후보를 판단 없이 센다: 예산 초과는 시세·예산을 아는 단지만", () => {
    const pool = [
      { row: X({ median_price: 9e8, approval_year: 1990, deal_count: 1, semi_industrial: true }), maxBudget: 8e8 },
      { row: X({ median_price: 4e8, deal_count: 2 }), maxBudget: 8e8 },
      { row: X({ median_price: null }), maxBudget: 8e8 },
      { row: X(), maxBudget: null },
    ];
    expect(blindspotFacts({ ...base, pool })).toMatchObject({
      candidates: 4, priced: 2, over_budget: 1, older_than_old_years: 1, thin_trades: 2, semi_industrial: 1,
    });
  });
});
