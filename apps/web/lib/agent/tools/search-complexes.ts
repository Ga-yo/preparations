import { z } from "zod";
import { findConflicts, noPoiData } from "@/lib/calc/conditions";
import { blindspotFacts } from "@/lib/calc/blindspots";
import { candidatePool, maxBudgetFor, rankComplexes } from "@/lib/calc/fit";
import { defineTool, type ToolContext, type ToolResult } from "../tool";
import { loadConditionContext, MONTHS } from "./condition-context";

const PASSTHROUGH = ["no_data_for_type", "no_complex_data", "truncated", "land_share_is_average", "location_partial", "no_poi_data"];

export const searchComplexes = defineTool({
  name: "search_complexes",
  description:
    "저장된 지역·주택 조건으로 필수 조건을 통과한 후보 단지를 적합도(fit) 순(sort=invest면 투자 사분면 순)으로 돌려준다. fit.score는 선호 조건·2단계 생활 조건·예산 여유를 합친 후보 안 상대 점수, fit.met/unmet/missing이 추천 근거다(data.within_budget은 후보 전체 중 예산 안 단지 수). 후보가 없으면 blocking에 막는 조건이 담긴다. offset 0이면 facts(놓친 점을 찾을 재료: 법정 최소 주거면적, 예산 초과·준공 30년 이상·거래 적은·준공업 후보 수)도 준다.",
  schema: z.object({ limit: z.number().int().min(1).max(50).default(20), offset: z.number().int().min(0).max(3000).default(0),
    sort: z.enum(["fit", "invest"]).default("fit") }),
  async run(args, ctx: ToolContext): Promise<ToolResult> {
    const l = await loadConditionContext(ctx);
    if ("error" in l) return { data: { error: l.error }, as_of: {} };
    const { conflicts, notices, counts } = findConflicts(l.conditions, l.rows, l.truncated);
    const candidates = rankComplexes(l.conditions, l.rows, l.budgets, args.limit ?? 20, args.offset ?? 0,
      args.sort === "invest" ? { by: "invest", todayYear: Number(ctx.today.slice(0, 4)) } : { by: "fit" });
    // 목록은 limit만큼이라 예산 안 단지 수는 후보 전체에서 센다. 예산을 모르면 null
    const pool = candidatePool(l.conditions, l.rows);
    const within_budget = l.budgets.length
      ? pool.filter((x) => {
        const max = maxBudgetFor(l.budgets, x);
        return x.median_price !== null && max !== null && x.median_price <= max;
      }).length
      : null;
    // 첫 쪽에서만 센다(무한 스크롤 다음 쪽은 같은 값이라 다시 보내지 않는다)
    const facts = (args.offset ?? 0) === 0 ? blindspotFacts({
      householdSize: l.householdSize, areaMin: l.conditions.area_min, areaMax: l.areaMaxInput,
      redevelopmentInterest: l.redevelopmentInterest, todayYear: Number(ctx.today.slice(0, 4)), months: MONTHS,
      pool: pool.map((row) => ({ row, maxBudget: maxBudgetFor(l.budgets, row) })),
    }) : undefined;
    const blocking = candidates.length
      ? undefined
      : conflicts.find((c) => c.code === "no_match_for_musts")?.blocking;
    return {
      data: { candidates, total: counts.must, within_budget, ...(blocking && { blocking }), ...(facts && { facts }), criteria: { months: MONTHS } },
      as_of: l.as_of,
      ...(l.stale && { stale: l.stale }),
      notices: [...(l.notices ?? []), ...notices.filter((n) => PASSTHROUGH.includes(n)), ...(noPoiData(l.rows) ? ["no_location_data"] : [])],
    };
  },
});
