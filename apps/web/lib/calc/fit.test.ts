import { describe, expect, it } from "vitest";
import { priorityOf, type ComplexRow, type Conditions, type RegionBudget } from "./conditions";
import { fitScorer, fitText, neighborStats, rankComplexes } from "./fit";
const fitScore = (c: Conditions, x: ComplexRow, b: number | null, rows = [x]) => fitScorer(c, rows)(x, b);

const C: Conditions = {
  housing_types: [], area_min: null, area_max: null,
  approval_year_min: null, household_count_min: null, parking_per_household_min: null,
  floor_area_ratio_max: null, station_distance_max_m: null, elementary_distance_max_m: null, rooms_min: null, baths_min: null,
  priorities: {},
};
const X = (id: number, o: Partial<ComplexRow> = {}): ComplexRow => ({
  complex_id: id, name: `c${id}`, region_code: "1168010100", approval_year: 2000, household_count: 500,
  parking_per_household: 1, floor_area_ratio: 200, building_coverage_ratio: 20, land_share_m2: 30,
  median_price: 500_000_000, deal_count: 3,
  nearest_station_name: null, nearest_station_m: null, nearest_elementary_m: null, nearest_park_m: null, nearest_park_name: null, shop_count_500m: null, commute_m: null, semi_industrial: null, jibun_address: null, ...o,
});
const B = (max: number | null): RegionBudget[] => [{ sigungu_code: "11680", max_budget: max, median_price: 0 }];

describe("fitScore", () => {
  it("단지 조건은 필수라 점수에 넣지 않고, 점수는 선호 조건만 센다", () => {
    const c = { ...C, station_distance_max_m: 600, approval_year_min: 1990, household_count_min: 300, parking_per_household_min: 2 };
    const f = fitScore(c, X(1, { nearest_station_m: 100 }), null);
    expect(f.score).toBe(100);
    expect(f.must).toEqual(["approval_year_min", "household_count_min", "parking_per_household_min"]);
    expect(fitText(f)).toBe("필수 조건 1개 미충족");
    expect(f.met).toEqual(["approval_year_min", "household_count_min", "station_distance_max"]);
    expect(f.unmet).toEqual(["parking_per_household_min"]);
    expect(f.within_budget).toBeNull();
  });
  it("조건이 없으면 점수가 없다", () => {
    const f = fitScore(C, X(1), null);
    expect(f.score).toBeNull();
    expect(fitText(f)).toBe("조건 없음");
  });
  it("필수만 있으면 점수 대신 '필수 조건 모두 충족'", () => {
    const f = fitScore({ ...C, household_count_min: 300 }, X(1), null);
    expect(f.score).toBeNull();
    expect(fitText(f)).toBe("필수 조건 모두 충족");
  });
  it("충족한 선호 조건은 후보 안 순위로 0.5~1점, 못 채우면 0점", () => {
    const c = { ...C, station_distance_max_m: 600 };
    const rows = [100, 300, 500, 900].map((m, i) => X(i + 1, { nearest_station_m: m }));
    const fit = fitScorer(c, rows);
    expect(rows.map((x) => fit(x, null).score)).toEqual([100, 83, 67, 0]);
    expect(fitText(fit(rows[0], null))).toBe("100점");
  });
  it("필수 점수와 함께 보여 준다", () => {
    const c = { ...C, household_count_min: 300, station_distance_max_m: 600 };
    expect(fitText(fitScore(c, X(1, { nearest_station_m: 100 }), null))).toBe("100점 · 필수 1개 충족");
  });
  it("상관없음 조건은 거르지도 점수에 넣지도 않는다", () => {
    const c = { ...C, station_distance_max_m: 100, priorities: { station_distance_max: "ignore" as const } };
    const f = fitScore(c, X(1), null);
    expect(f.unmet).toEqual([]);
    expect(f.score).toBeNull();
  });
  it("예전에 저장한 단지 조건 우선순위보다 필수가 앞서고, 2단계 자동 주차 조건만 선호다", () => {
    const c = { ...C, household_count_min: 300, priorities: { household_count_min: "prefer" as const } };
    expect(priorityOf(c, "household_count_min")).toBe("must");
    expect(priorityOf({ ...C, parking_per_household_min: 1, soft: ["parking_per_household_min"] }, "parking_per_household_min")).toBe("prefer");
  });
  it("missing is separate from unmet", () => {
    const f = fitScore({ ...C, household_count_min: 300 }, X(1, { household_count: null }), null);
    expect(f.unmet).toEqual(["household_count_min"]);
    expect(f.missing).toEqual(["household_count_min"]);
  });
  it("area has no missing", () => {
    const f = fitScore({ ...C, area_min: 60 }, X(1, { deal_count: 0 }), null);
    expect(f.unmet).toEqual(["area"]);
    expect(f.missing).toEqual([]);
  });
});

describe("rankComplexes", () => {
  it("excludes must failures", () => {
    const c = { ...C, household_count_min: 300, priorities: { household_count_min: "must" as const } };
    const r = rankComplexes(c, [X(1, { household_count: 100 }), X(2)], B(null), 10);
    expect(r.map((x) => x.complex_id)).toEqual([2]);
  });
  it("ranks by score then budget then price", () => {
    const rows = [
      X(1, { median_price: 900_000_000 }), // 예산 초과
      X(2, { median_price: 700_000_000 }), // 예산 내, 비쌈
      X(3, { median_price: 400_000_000 }), // 예산 내, 쌈
    ];
    const r = rankComplexes(C, rows, B(800_000_000), 10);
    expect(r.map((x) => x.complex_id)).toEqual([3, 2, 1]);
    expect(r.map((x) => x.fit.within_budget)).toEqual([true, true, false]);
  });
  it("예산은 점수에 들어간다(가중치 2): 역 조건만 채운 예산 초과 단지보다 예산 안 단지가 앞선다", () => {
    const c = { ...C, station_distance_max_m: 500 };
    const rows = [X(1, { nearest_station_m: 900, median_price: 1 }), X(2, { nearest_station_m: 300, median_price: 900_000_000 })];
    const r = rankComplexes(c, rows, B(800_000_000), 10);
    expect(r.map((x) => x.complex_id)).toEqual([1, 2]);
    expect(r.map((x) => x.fit.score)).toEqual([67, 33]); // (0×1 + 1×2)/3, (1×1 + 0×2)/3
  });
  it("ranks null median last", () => {
    const r = rankComplexes(C, [X(1, { median_price: null }), X(2, { median_price: 900_000_000 })], B(null), 10);
    expect(r.map((x) => x.complex_id)).toEqual([2, 1]);
    expect(r[1].fit.within_budget).toBeNull();
    const r2 = rankComplexes(C, [X(1, { median_price: null }), X(2)], B(800_000_000), 10);
    expect(r2[1].fit.within_budget).toBeNull();
  });
  it("respects limit", () => {
    expect(rankComplexes(C, [X(1), X(2), X(3)], B(null), 2)).toHaveLength(2);
  });
  it("pages with offset in the same order", () => {
    const rows = [X(1), X(2), X(3)];
    const all = rankComplexes(C, rows, B(null), 10).map((x) => x.complex_id);
    expect(rankComplexes(C, rows, B(null), 2, 2).map((x) => x.complex_id)).toEqual(all.slice(2));
  });
});

describe("neighborStats", () => {
  const rows = [3, 5, 4, null].map((m, i) => X(i + 1, { median_price: m === null ? null : m * 100_000_000 }));
  it("ranks target", () => {
    expect(neighborStats(2, rows)).toEqual({ count: 4, priced: 3, dong_median: 400_000_000, rank: 3 });
  });
  it("null target has no rank", () => expect(neighborStats(4, rows).rank).toBeNull());
});

describe("distance conditions", () => {
  const c = { ...C, station_distance_max_m: 1000 };
  it("distance missing when no location", () => {
    expect(fitScore(c, X(1), null, [X(1), X(2, { nearest_station_m: 500 })]).missing).toEqual(["station_distance_max"]);
    expect(fitScore(c, X(1, { nearest_station_m: 500 }), null).met).toEqual(["station_distance_max"]);
  });
  it("rankComplexes drops distance must when no row has poi data", () => {
    const m = { ...c, priorities: { station_distance_max: "must" as const } };
    const r = rankComplexes(m, [X(1), X(2)], [], 10);
    expect(r).toHaveLength(2);
    expect(r[0].fit.score).toBeNull();
  });
});

it("per-key: only elementary missing drops elementary must, station must still filters", () => {
  const m = { ...C, station_distance_max_m: 1000, elementary_distance_max_m: 500,
    priorities: { station_distance_max: "must" as const, elementary_distance_max: "must" as const } };
  const r = rankComplexes(m, [X(1, { nearest_station_m: 400 }), X(2, { nearest_station_m: 2000 })], [], 10);
  expect(r.map((x) => x.complex_id)).toEqual([1]);
  expect(r[0].fit.score).toBeNull();
});

describe("M6 weights and ties", () => {
  it("weight counts met condition twice", () => {
    const c = { ...C, station_distance_max_m: 500, elementary_distance_max_m: 500, weights: { station_distance_max: 2 } };
    expect(fitScore(c, X(1, { nearest_station_m: 300, nearest_elementary_m: 900 }), null).score).toBe(67); // 2 / 3
    expect(fitScore(c, X(1, { nearest_station_m: 900, nearest_elementary_m: 100 }), null).score).toBe(33); // 1 / 3
  });
  it("ties sort within same score", () => {
    const c = { ...C, ties: [{ field: "nearest_station_m" as const, dir: 1 as const }] };
    const r = rankComplexes(c, [X(1, { nearest_station_m: 900 }), X(2, { nearest_station_m: null }), X(3, { nearest_station_m: 100 })], B(null), 10);
    expect(r.map((x) => x.complex_id)).toEqual([3, 1, 2]); // null은 뒤로
  });
  it("descending tie for shop count", () => {
    const c = { ...C, ties: [{ field: "shop_count_500m" as const, dir: -1 as const }] };
    const r = rankComplexes(c, [X(1, { shop_count_500m: 5 }), X(2, { shop_count_500m: 50 })], B(null), 10);
    expect(r.map((x) => x.complex_id)).toEqual([2, 1]);
  });
});

// 2026-12-03 점수 개편: 적합도가 후보 모두 100점이 되던 문제(선호 조건이 면적 하나뿐이면 0/1). 이미 받은 2단계 생활 조건과 예산 여유를 점수에 넣는다
describe("생활 조건·예산 여유 점수", () => {
  const area = { ...C, area_min: 59 };
  it("2단계 생활 조건(ties)은 후보 안 순위로 0~1점", () => {
    const c = { ...area, ties: [{ field: "nearest_station_m" as const, dir: 1 as const }] };
    const rows = [100, 500, 900].map((m, i) => X(i + 1, { nearest_station_m: m }));
    const fit = fitScorer(c, rows);
    expect(rows.map((x) => fit(x, null).score)).toEqual([100, 75, 50]); // 면적 1 + 역 1·0.5·0
  });
  it("값이 없는 단지는 생활 조건 0점, 값이 하나뿐이면 생활 조건은 점수에 넣지 않는다", () => {
    const c = { ...area, ties: [{ field: "shop_count_500m" as const, dir: -1 as const }] };
    const rows = [X(1, { shop_count_500m: 40 }), X(2, { shop_count_500m: 10 }), X(3)];
    expect(rows.map((x) => fitScorer(c, rows)(x, null).score)).toEqual([100, 50, 50]);
    expect(fitScorer(c, [X(1, { shop_count_500m: 40 }), X(2)])(X(2), null).score).toBe(100);
  });
  it("3단계 선호 거리 조건과 같은 값이면 생활 조건으로 두 번 세지 않는다", () => {
    const c = { ...C, station_distance_max_m: 600, ties: [{ field: "nearest_station_m" as const, dir: 1 as const }] };
    const rows = [100, 300, 500, 900].map((m, i) => X(i + 1, { nearest_station_m: m }));
    expect(rows.map((x) => fitScorer(c, rows)(x, null).score)).toEqual([100, 83, 67, 0]);
  });
  it("예산 여유: 예산 안이면 0.5~1점(예산 대비 비율이 낮을수록), 초과·가격 미상은 0점", () => {
    const rows = [X(1, { median_price: 300_000_000 }), X(2, { median_price: 400_000_000 }), X(3, { median_price: 900_000_000 }), X(4, { median_price: null })];
    const b = B(800_000_000);
    const fit = fitScorer(area, rows, b);
    expect(rows.map((x) => fit(x, 800_000_000).score)).toEqual([100, 67, 33, 33]); // (1 + 2×{1, 0.5, 0, 0})/3
  });
  it("예산을 모르면(1단계 미저장) 예산 여유는 점수에 넣지 않는다", () => {
    expect(fitScorer(area, [X(1)], B(null))(X(1), null).score).toBe(100);
  });
});

describe("rankComplexes invest order", () => {
  // 1: 4사분면이지만 fit 100, 2: 2사분면(fit 0), 3: 3사분면, 4: 1사분면
  const c = { ...C, station_distance_max_m: 500 };
  const rows = [
    X(1, { nearest_station_m: 300, floor_area_ratio: 280, approval_year: 2018 }),
    X(2, { floor_area_ratio: 180, approval_year: 1990 }),
    X(3, { floor_area_ratio: 190, approval_year: 2010 }),
    X(4, { floor_area_ratio: 250, approval_year: 1985 }),
  ];
  it("2사분면을 fit 점수와 무관하게 먼저 준다", () => {
    expect(rankComplexes(c, rows, B(null), 2).map((x) => x.complex_id)[0]).toBe(1);
    expect(rankComplexes(c, rows, B(null), 2, 0, { by: "invest", todayYear: 2026 }).map((x) => x.complex_id)).toEqual([2, 3]);
  });
  it("offset은 다음 순서를 준다", () =>
    expect(rankComplexes(c, rows, B(null), 2, 2, { by: "invest", todayYear: 2026 }).map((x) => x.complex_id)).toEqual([4, 1]));
});
