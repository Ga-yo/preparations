// Regression: ISSUE-005 — 토론 예산 전문가의 '예산·대출 가능액 초과'가 지역 규제를 빼고(비규제 기준) 계산돼
// 비교표에서 '예산 초과'인 규제지역 단지를 '예산 안'으로 보던 문제
// Found by /qa on 2026-12-06
// Report: .gstack/qa-reports/run-20261206T143000Z/qa-report-localhost-2026-12-06.md
import { expect, it } from "vitest";
import { complex, mk, rule } from "../tools/test-fixtures";
import { compareWith } from "../tools/compare-complexes";
import { loadConditionContext } from "../tools/condition-context";
import { loadDebateInput, type DebateInput } from "./input";

it("규제지역(LTV 40%) 단지의 토론 예산 초과 여부는 비교표의 예산 초과와 같다", async () => {
  const rows = [{ ...complex(1), median_price: 500_000_000 }, { ...complex(2), median_price: 250_000_000 }];
  const { ctx } = mk({
    rows,
    complexes: [1, 2].map((id) => ({ id, region_code: "1168010300", shop_counts: null, bus_stop_count_500m: null, semi_industrial: false })),
    tables: {
      loan_rules: [rule("ltv", 70), { ...rule("ltv", 40), id: 2, area_type: "regulated" }, rule("dsr", 40), rule("stress_rate", 1.5)],
      regulated_areas: [{ region_code: "1168000000", area_type: "adjustment_target", effective_date: "2025-01-01", end_date: null }],
    },
  });
  const l = await loadConditionContext(ctx);
  if ("error" in l) throw new Error(l.error);
  const cmp = await compareWith(l, [1, 2], ctx);
  const items = (cmp.data as { items: { complex_id: number; risks: string[] }[] }).items;
  const tableOver = (id: number) => Number(items.find((i) => i.complex_id === id)!.risks.includes("over_budget"));
  expect(tableOver(1)).toBe(1); // 강남 예산(약 3.2억) < 5억
  expect(tableOver(2)).toBe(0);

  const d = (await loadDebateInput(ctx, [1, 2], { l, cmp })) as DebateInput;
  expect(d.values.A?.over_budget).toBe(tableOver(1));
  expect(d.values.B?.over_budget).toBe(tableOver(2));
});
