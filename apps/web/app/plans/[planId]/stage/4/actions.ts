import { z } from "zod";
import { kstToday } from "@/lib/agent/orchestrator";
import type { ToolResult } from "@/lib/agent/tool";
import { loadComplexDetail, PAGE_TRADES_PER_AREA } from "@/lib/agent/tools/get-complex-detail";
import { loadConditionContext } from "@/lib/agent/tools/condition-context";
import { searchComplexes } from "@/lib/agent/tools/search-complexes";
import { activeKeys } from "@/lib/calc/conditions";
import { nearestPois } from "../../nearest-pois";
import { commuteForPlan } from "../../commute-target";
import { fitScore, maxBudgetFor, rankComplexes } from "@/lib/calc/fit";
import { ageYears, classifyQuadrant, groupByQuadrant, investPoints, type GroupKey, type InvestPoint } from "@/lib/calc/quadrant";
import type { RankedComplex } from "@/lib/calc/fit";

type Result = { ok: true } | { ok: false; error: "invalid" | "not_found" | "conditions_required" };

async function client() {
  const { createClient } = await import("@/lib/supabase/server"); // server-only: 테스트가 import할 수 있게 지연 로드
  return createClient();
}
const ctxOf = async (planId: string) => ({ supabase: await client(), planId, today: kstToday() });

export async function setFavorite(planId: string, complexId: number, favorite: boolean): Promise<Result> {
  if (!z.uuid().safeParse(planId).success || !z.number().int().positive().safeParse(complexId).success) {
    return { ok: false, error: "invalid" };
  }
  const ctx = await ctxOf(planId);
  const { supabase } = ctx;
  if (!favorite) {
    const { data: sets, error: setErr } = await supabase.from("condition_sets").select("id").eq("plan_id", planId);
    if (setErr) throw new Error(setErr.message);
    const { error } = await supabase.from("candidates").update({ is_favorite: false })
      .eq("complex_id", complexId).in("condition_set_id", (sets ?? []).map((s) => s.id));
    if (error) throw new Error(error.message);
    return { ok: true };
  }
  const l = await loadConditionContext(ctx);
  if ("error" in l) {
    // 조건이 없는 것과 남의 계획(RLS로 안 보임)을 구분한다
    const { data: plan, error } = await supabase.from("plans").select("id").eq("id", planId).maybeSingle();
    if (error) throw new Error(error.message);
    return { ok: false, error: plan ? "conditions_required" : "not_found" };
  }
  const x = l.rows.find((r) => r.complex_id === complexId);
  const fit = x ? fitScore(l.conditions, x, maxBudgetFor(l.budgets, x), activeKeys(l.conditions, l.rows)) : null;
  const { error } = await supabase.from("candidates").upsert({
    condition_set_id: l.conditionSetId, complex_id: complexId, is_favorite: true,
    fit_score: fit?.score ?? null, pros: fit?.met ?? [], cons: fit?.unmet ?? [],
  }, { onConflict: "condition_set_id,complex_id" });
  if (error && ["23503", "42501"].includes(error.code)) return { ok: false, error: "not_found" };
  if (error) throw new Error(error.message);
  const { error: stageError } = await supabase.from("plans").update({ current_stage: 4 }).eq("id", planId).lt("current_stage", 4);
  if (stageError) throw new Error(stageError.message);
  return { ok: true };
}

export async function favoriteComplexIds(planId: string): Promise<{ complex_id: number; name: string }[]> {
  const supabase = await client();
  const { data, error } = await supabase.from("candidates").select("complex_id, complexes(name), condition_sets!inner(plan_id)")
    .eq("condition_sets.plan_id", planId).eq("is_favorite", true);
  if (error) throw new Error(error.message);
  const byId = new Map((data ?? []).map((r) => [r.complex_id, r.complexes?.name ?? `단지 ${r.complex_id}`]));
  return [...byId].map(([complex_id, name]) => ({ complex_id, name }));
}

export async function searchForPlan(planId: string, offset = 0, sort: "fit" | "invest" = "fit"): Promise<ToolResult> {
  return searchComplexes.run({ offset, sort }, await ctxOf(planId));
}

export interface InvestGroup { key: GroupKey; count: number; start: number; next: number; items: RankedComplex[] }
export type InvestMap = { points: InvestPoint[]; excluded: number; total: number; groups: InvestGroup[] };

// 투자 관점 지도: 필수 조건을 통과한 후보 전체를 찍는다. 목록은 투자성 순서로 묶어 묶음마다 처음 2곳과 관심 단지만 싣고,
// 나머지는 묶음이 투자 순서에서 이어져 있으므로 searchForPlan(next, "invest")로 이어 받는다
export async function investMapForPlan(planId: string, favoriteIds: number[] = []): Promise<InvestMap | { error: string }> {
  const ctx = await ctxOf(planId);
  const l = await loadConditionContext(ctx);
  if ("error" in l) return { error: l.error };
  const year = Number(ctx.today.slice(0, 4));
  const ordered = rankComplexes(l.conditions, l.rows, l.budgets, Infinity, 0, { by: "invest", todayYear: year });
  const keyed = ordered.map((x) => ({ x, semi: x.semi_industrial === true,
    quadrant: classifyQuadrant(x.floor_area_ratio, ageYears(x.approval_year, year), x.semi_industrial) }));
  let start = 0;
  const groups = groupByQuadrant(keyed).map(({ key, items }) => {
    const heads = items.slice(0, 2).map((k) => k.x);
    const favs = items.filter((k) => favoriteIds.includes(k.x.complex_id) && !heads.includes(k.x)).map((k) => k.x);
    const sorted = [...heads, ...favs].sort((a, b) => Number(favoriteIds.includes(b.complex_id)) - Number(favoriteIds.includes(a.complex_id)));
    const g = { key, count: items.length, start, next: start + heads.length, items: sorted };
    start += items.length;
    return g;
  });
  return { ...investPoints(ordered, year), total: ordered.length, groups };
}

export async function detailForPlan(planId: string, complexId: number): Promise<ToolResult> {
  const r = await loadComplexDetail(complexId, await ctxOf(planId), PAGE_TRADES_PER_AREA);
  // 출퇴근지는 화면 경로 계산용이라 LLM 툴 결과에는 넣지 않고 여기서만 붙인다(원칙 9)
  if (typeof r.data !== "object" || r.data === null) return r;
  const [commute, nearest] = await Promise.all([commuteForPlan(planId), nearestPois([complexId])]);
  return { ...r, data: { ...r.data, commute, nearest: nearest[complexId] ?? [] } };
}
