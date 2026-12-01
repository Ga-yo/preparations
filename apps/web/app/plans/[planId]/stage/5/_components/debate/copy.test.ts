import { expect, it } from "vitest";
import { claimChip, formatMetric, isBest } from "./copy";

it("formatMetric: 지표마다 사람이 읽는 값", () => {
  expect(formatMetric("nearest_station_m", 350)).toBe("350m");
  expect(formatMetric("nearest_park_m", 1250)).toBe("1.3km");
  expect(formatMetric("station_daily_riders", 42000)).toBe("4.2만 명");
  expect(formatMetric("station_daily_riders", 8300)).toBe("8,300명");
  expect(formatMetric("monthly_payment", 891000)).toBe("89만원");
  expect(formatMetric("vs_neighborhood", -0.04)).toBe("4% 낮아요");
  expect(formatMetric("vs_neighborhood", 0.02)).toBe("2% 높아요");
  expect(formatMetric("over_budget", 0)).toBe("예산 안");
  expect(formatMetric("quadrant", 1)).toBe("2사분면");
  expect(formatMetric("floor_area_ratio", 189.4)).toBe("189%");
  expect(formatMetric("age_years", 35)).toBe("35년");
  expect(formatMetric("land_share_m2", 41.23)).toBe("41.2㎡");
  expect(formatMetric("redevelopment", 1)).toBe("정비구역");
  expect(formatMetric("academies_500m", 7)).toBe("7곳");
  expect(formatMetric("food", null)).toBe("데이터 없음");
});

it("claimChip: ✓면 그 단지 값, ✗면 실제 1위와 값", () => {
  const values = { A: { total_needed: 5e8 }, B: { total_needed: 6e8 } };
  expect(claimChip({ complex: "A", metric: "total_needed", direction: "best", says: "", check: { ok: true } }, values, ["A", "B"])).toBe("✓ 5억원");
  expect(claimChip({ complex: "B", metric: "total_needed", direction: "best", says: "", check: { ok: false, reason: "rank_mismatch" } }, values, ["A", "B"]))
    .toBe("✗ 가장 나은 곳은 A예요(5억원)");
  expect(claimChip({ complex: "B", metric: "food", direction: "best", says: "", check: { ok: false, reason: "no_data" } }, values, ["A", "B"])).toBe("✗ 데이터가 없어요");
  // Regression: ISSUE-003 — 모두 같은 값(둘 다 예산 초과)이면 "가장 나은 곳은 A"라고 하지 않는다
  expect(claimChip({ complex: "B", metric: "over_budget", direction: "best", says: "", check: { ok: false, reason: "rank_mismatch" } },
    { A: { over_budget: 1 }, B: { over_budget: 1 } }, ["A", "B"])).toBe("✗ 데이터와 달라요");
});

it("isBest: 값이 모두 같으면 아무도 가장 유리가 아니다", () => {
  const v = { A: { station_lines: 1, total_needed: 5e8 }, B: { station_lines: 1, total_needed: 6e8 } };
  expect(isBest(v, ["A", "B"], "station_lines", "A")).toBe(false);
  expect(isBest(v, ["A", "B"], "total_needed", "A")).toBe(true);
  expect(isBest(v, ["A", "B"], "total_needed", "B")).toBe(false);
});
