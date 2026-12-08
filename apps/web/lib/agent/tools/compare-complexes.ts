import { z } from "zod";
import { costsAt } from "@/lib/calc/budget";
import { compareComplexes, type CompareInput } from "@/lib/calc/compare";
import type { ComplexRow } from "@/lib/calc/conditions";
import { fitScorer, maxBudgetFor } from "@/lib/calc/fit";
import { loadRedevelopment } from "../redevelopment";
import { defineTool, type ToolContext, type ToolResult } from "../tool";
import { loadConditionContext, MONTHS, type ConditionContext } from "./condition-context";
import { budgetInput, DEFAULT_AREA_M2, loadBudgetData } from "./get-budget";

export const compareComplexesTool = defineTool({
  name: "compare_complexes",
  description:
    "관심 단지 2~4개를 결정론적으로 비교한다. complex_ids를 비우면 사용자가 저장한 관심 단지(최대 4곳)를 비교한다. 단지별 적합도(fit), 중위가에 살 때 부대비용(costs: 취득세·중개보수, 1단계 미저장이면 null), 위험 요소 코드(risks), 최저가 대비 가격 차이(price_gap_from_min), 예산 대비 비율(budget_ratio), 지표별 유리한 단지(best), 정비사업 정보(redevelopment)를 돌려준다. 현재 조건 밖 단지는 fit이 null이다.",
  schema: z.object({ complex_ids: z.array(z.number().int().positive()).min(1).max(4).optional() }),
  async run(args, ctx: ToolContext): Promise<ToolResult> {
    const l = await loadConditionContext(ctx);
    if ("error" in l) return { data: { error: l.error }, as_of: {} };
    return compareWith(l, args.complex_ids ?? ctx.complexIds ?? await favoriteIds(ctx), ctx);
  },
});

// 에이전트는 관심 단지 id를 따로 받지 않는다(5단계 AI 점검). 5단계 화면처럼 앞의 4곳만
async function favoriteIds(ctx: ToolContext): Promise<number[]> {
  const { data, error } = await ctx.supabase.from("candidates").select("complex_id, condition_sets!inner(plan_id)")
    .eq("condition_sets.plan_id", ctx.planId).eq("is_favorite", true);
  if (error) throw new Error(error.message);
  return [...new Set((data ?? []).map((r) => r.complex_id))].slice(0, 4);
}

// 토론 입력(lib/agent/debate/input.ts)이 같은 조건 컨텍스트로 다시 쓴다
export async function compareWith(l: ConditionContext, complexIds: number[], ctx: ToolContext): Promise<ToolResult> {
    const ids = [...new Set(complexIds)];
    const { area_min, area_max } = l.conditions;
    const fit = fitScorer(l.conditions, l.rows, l.budgets);

    const inside = new Map(l.rows.filter((r) => ids.includes(r.complex_id)).map((r) => [r.complex_id, r]));
    const missing = ids.filter((id) => !inside.has(id));
    const outside = new Map<number, ComplexRow>();
    if (missing.length) {
      // 조건을 바꾼 뒤 남은 관심 단지: 그 단지 법정동으로 같은 면적 범위 행을 다시 읽는다
      const { data: cs, error } = await ctx.supabase.from("complexes").select("id, region_code").in("id", missing);
      if (error) throw new Error(error.message);
      const codes = [...new Set((cs ?? []).map((c) => c.region_code))];
      if (codes.length) {
        const rpc = await ctx.supabase.rpc("complexes_for_conditions", {
          region_codes: codes, months: MONTHS,
          ...(area_min !== null && { area_min }), ...(area_max !== null && { area_max }),
          ...l.commute,
        });
        if (rpc.error) throw new Error(rpc.error.message);
        for (const r of (rpc.data ?? []) as ComplexRow[]) if (missing.includes(r.complex_id)) outside.set(r.complex_id, r);
      }
    }

    const inputs: CompareInput[] = ids.flatMap((id): CompareInput[] => {
      const r = inside.get(id);
      if (r) return [{ row: r, fit: fit(r, maxBudgetFor(l.budgets, r)), max_budget: maxBudgetFor(l.budgets, r), in_conditions: true }];
      const o = outside.get(id);
      return o ? [{ row: o, fit: null, max_budget: maxBudgetFor(l.budgets, o), in_conditions: false }] : [];
    });
    const notices = [...(l.notices ?? []), ...(inputs.length < ids.length ? ["complex_not_found"] : []), "land_share_is_average"];
    if (inputs.length < 2) return { data: { error: "need_two_or_more" }, as_of: l.as_of, ...(l.stale && { stale: l.stale }), notices };
    const [redev, budgetData] = await Promise.all([
      loadRedevelopment(ctx.supabase, inputs.map((i) => ({ id: i.row.complex_id, region_code: i.row.region_code }))),
      loadBudgetData(ctx.supabase, ctx.planId, ctx.today),
    ]);
    const rowById = new Map(inputs.map((i) => [i.row.complex_id, i.row]));
    // 면적은 지역별 예산(budgetsByRegion)과 같이 희망 최대 면적, 없으면 84㎡
    const costsOf = (id: number) => {
      const r = rowById.get(id)!;
      if (!budgetData || r.median_price === null) return null;
      const { heavyTax, ...c } = costsAt(budgetInput(budgetData, ctx.today, r.region_code, area_max ?? DEFAULT_AREA_M2), r.median_price);
      return { ...c, heavy_tax: heavyTax };
    };
    const result = compareComplexes(inputs, Number(ctx.today.slice(0, 4)));
    const items = result.items.map((i) => {
      const redevelopment = redev.byId[i.complex_id];
      return { ...i, redevelopment, costs: costsOf(i.complex_id), risks: redevelopment.status === "in_zone" ? [...i.risks, "redevelopment_in_zone" as const] : i.risks };
    });
    // 3단계 "정비사업 관심"이면 정비구역 단지를 앞으로 (안정 정렬이라 나머지는 요청 순서)
    if (l.redevelopmentInterest) items.sort((a, b) => Number(b.redevelopment.status === "in_zone") - Number(a.redevelopment.status === "in_zone"));
    return {
      data: { ...result, items, rows: inputs.map((i) => i.row), criteria: { months: MONTHS, area_min, area_max } },
      as_of: { ...l.as_of, ...redev.as_of },
      ...(l.stale && { stale: l.stale }),
      notices: [...notices, ...(items.some((i) => i.redevelopment.status === "not_covered") ? ["redevelopment_not_covered"] : [])],
    };
}
