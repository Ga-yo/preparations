import { expect, test } from "vitest";
import { runTool } from "../tool";
import { searchComplexes } from "./search-complexes";
import { complex, mk, saved } from "./test-fixtures";

type Data = { candidates: { complex_id: number; fit: { score: number } }[]; total: number; blocking?: string[]; criteria: { months: number } };

test("returns ranked candidates with as_of", async () => {
  const { ctx } = mk({ rows: [complex(1), complex(2, 300), complex(3, 2500)] });
  const r = await searchComplexes.run({ limit: 20 }, ctx);
  const d = r.data as Data;
  expect(d.candidates.map((c) => c.complex_id).sort()).toEqual([1, 3]);
  expect(d.total).toBe(2);
  const s = d.candidates.map((c) => c.fit.score);
  expect(s).toEqual([...s].sort((a, b) => b - a));
  expect(r.as_of["complexes:building_ledger"]).toBeDefined();
});

test("search_complexes returns blocking when no candidates", async () => {
  const { ctx } = mk({ rows: [complex(1, 300)] });
  const d = (await searchComplexes.run({ limit: 20 }, ctx)).data as Data;
  expect(d.candidates).toEqual([]);
  expect(d.blocking).toEqual(["household_count_min"]);
});

test("passes through no_complex_data notice", async () => {
  const { ctx } = mk({ rows: [] });
  expect((await searchComplexes.run({ limit: 20 }, ctx)).notices).toContain("no_complex_data");
});

test("no_location_data only when no row has distance", async () => {
  const none = mk();
  expect((await searchComplexes.run({ limit: 20 }, none.ctx)).notices).toContain("no_location_data");
  const some = mk({ rows: [complex(1), { ...complex(2), nearest_station_m: 400 }] });
  expect((await searchComplexes.run({ limit: 20 }, some.ctx)).notices).not.toContain("no_location_data");
});

test("rejects limit 0", async () => {
  const { ctx } = mk();
  expect(await runTool(searchComplexes, '{"limit":0}', ctx)).toHaveProperty("error");
});

test("지역 미저장 → region_required", async () => {
  const { ctx } = mk({ sets: [saved({ region_codes: [] })] });
  expect((await searchComplexes.run({ limit: 20 }, ctx)).data).toEqual({ error: "region_required" });
});

test("sort invest orders by quadrant, default keeps fit order", async () => {
  const rows = [
    { ...complex(1, 3000), floor_area_ratio: 280, approval_year: 2018 },
    { ...complex(2), floor_area_ratio: 180, approval_year: 1990 },
  ];
  const ids = (r: Awaited<ReturnType<typeof searchComplexes.run>>) => (r.data as Data).candidates.map((c) => c.complex_id);
  expect(ids(await searchComplexes.run({ limit: 20, sort: "invest" }, mk({ rows }).ctx))).toEqual([2, 1]);
  expect(ids(await searchComplexes.run({ limit: 20 }, mk({ rows }).ctx))).toEqual([1, 2]);
});

test("예전 희망 최고가가 단지 중앙값보다 낮아도 후보를 거르지 않는다", async () => {
  const low = mk({ sets: [saved({ price_max: 1, priorities: { household_count_min: "must", price_max: "must" } })], rows: [complex(1), complex(2)] });
  const none = mk({ sets: [saved({ price_max: null, priorities: { household_count_min: "must" } })], rows: [complex(1), complex(2)] });
  const ids = async (m: ReturnType<typeof mk>) =>
    ((await searchComplexes.run({ limit: 20 }, m.ctx)).data as Data).candidates.map((c) => c.complex_id).sort();
  expect(await ids(low)).toEqual(await ids(none));
  expect(await ids(low)).toHaveLength(2);
});

// Regression: ISSUE-003 — 후보가 모두 예산 밖이어도 4단계에 알릴 숫자가 없었다(목록 20곳만 내려옴)
// Found by /qa on 2026-12-02
test("필수 조건을 통과한 후보 전체 중 예산 안 단지 수를 돌려준다", async () => {
  const { ctx } = mk({ rows: [complex(1), { ...complex(3), median_price: 300_000_000 }, complex(2, 300)] });
  const d = (await searchComplexes.run({ limit: 1 }, ctx)).data as Data & { within_budget: number | null };
  expect(d.total).toBe(2);
  expect(d.within_budget).toBe(1);
});
