import { describe, expect, it } from "vitest";
import { complex, mk, saved } from "../tools/test-fixtures";
import { loadDebateInput, sliceFor, type DebateInput } from "./input";

const row = (id: number, o: Record<string, unknown> = {}) => ({ ...complex(id), name: `한빛${id}차`, jibun_address: `서울 강남구 역삼동 ${id}`, nearest_station_name: `역${id}`, ...o });
const ROWS = [row(1, { nearest_station_m: 350 }), row(2, { nearest_station_m: 600 }), row(3, { nearest_station_m: 900, floor_area_ratio: null })];
const db = (rows = ROWS) => mk({
  rows,
  complexes: [
    { id: 1, region_code: "1168010300", shop_counts: { grocery: 3, daily: 9, medical: 4, food: 30, service: 5, academy: 7 }, bus_stop_count_500m: 6, semi_industrial: false },
    { id: 2, region_code: "1168010300", shop_counts: null, bus_stop_count_500m: null, semi_industrial: null },
    { id: 3, region_code: "1168010300", shop_counts: { grocery: 1, daily: 2, medical: 0, food: 5, service: 1, academy: 0 }, bus_stop_count_500m: 2, semi_industrial: true },
  ],
  tables: {
    pois: [
      { category: "subway_station", name: "역1", attrs: { line: "2호선", line_count: 2, daily_riders: 42000 } },
      { category: "subway_station", name: "역2", attrs: { line: "9호선", line_count: 1, daily_riders: 30000 } },
      { category: "subway_station", name: "역3", attrs: { line: "신분당선", line_count: 1 } },
    ],
  },
});

describe("loadDebateInput", () => {
  it("관심 단지 1곳이면 need_two_or_more", async () => {
    expect(await loadDebateInput(db().ctx, [1])).toEqual({ error: "need_two_or_more" });
  });
  it("ids 순서대로 A~D, 새 지표는 complexes·pois에서 읽는다", async () => {
    const d = (await loadDebateInput(db().ctx, [2, 1, 3])) as DebateInput;
    expect(d.labels).toEqual(["A", "B", "C"]);
    expect(d.ids).toEqual({ A: 2, B: 1, C: 3 });
    expect(d.values.B).toMatchObject({ station_daily_riders: 42000, station_lines: 2, bus_stops_500m: 6, academies_500m: 7, grocery: 3 });
    expect(d.values.A).toMatchObject({ station_daily_riders: 30000, bus_stops_500m: null, grocery: null });
    expect(d.values.C).toMatchObject({ station_daily_riders: null, floor_area_ratio: null, quadrant: null }); // 준공업은 용적률 기준이 달라 비교 안 함
    expect(d.weights.transit).toBe(3);
    expect(d.purpose).toBeNull(); // 1단계 목적 미저장. 목적은 비교표 배지용이라 AI 조각에는 없다
    expect(JSON.stringify(sliceFor("invest", d))).not.toContain("purpose");
  });
});

it("예전에 저장한 희망 최고가 우선순위(must)는 예산 발언권에 반영하지 않는다", async () => {
  const custom = mk({ rows: ROWS, sets: [saved({ priorities: { household_count_min: "must", price_max: "must" } })], complexes: [
    { id: 1, region_code: "1168010300", shop_counts: null, bus_stop_count_500m: null, semi_industrial: false },
    { id: 2, region_code: "1168010300", shop_counts: null, bus_stop_count_500m: null, semi_industrial: false },
  ] });
  const d = (await loadDebateInput(custom.ctx, [1, 2])) as DebateInput;
  expect(d.weights.budget).toBe(3);
});

describe("sliceFor", () => {
  it("순위만 담고 값·이름·주소는 없다", async () => {
    const d = (await loadDebateInput(db().ctx, [1, 2, 3])) as DebateInput;
    const s = sliceFor("transit", d);
    const json = JSON.stringify(s);
    expect(s.complexes).toEqual(["A", "B", "C"]);
    expect(s.metrics.station_daily_riders.rank).toEqual({ A: 1, B: 2 });
    expect(s.metrics.nearest_station_m).toMatchObject({ better: "낮을수록", rank: { A: 1, B: 2, C: 3 } });
    for (const raw of ["42000", "30000", "350", "600", "한빛", "역삼동", "역1"]) expect(json).not.toContain(raw);
    expect(s.missing).toContain("C의 가까운 역 하루 승하차(데이터 없음)");
  });

  // Regression: ISSUE-004 — 셋 다 대출 가능액 초과면 순위가 모두 1이라 AI가 "모두 초과하지 않아요"라고 썼다
  it("0/1 지표는 순위와 함께 상태를 담는다", async () => {
    const d = (await loadDebateInput(db().ctx, [1, 2, 3])) as DebateInput;
    const s = sliceFor("budget", { ...d, values: { A: { over_budget: 1 }, B: { over_budget: 1 }, C: { over_budget: 0 } } });
    expect(s.metrics.over_budget).toMatchObject({ rank: { A: 2, B: 2, C: 1 }, state: { A: "초과", B: "초과", C: "예산 안" } });
    expect(s.metrics.monthly_payment).toBeUndefined();
  });
});
