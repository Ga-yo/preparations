import { z } from "zod";
import { kstToday } from "@/lib/agent/orchestrator";
import type { ToolResult } from "@/lib/agent/tool";
import { compareWith } from "@/lib/agent/tools/compare-complexes";
import { loadConditionContext } from "@/lib/agent/tools/condition-context";
import { compareConditionChanges } from "@/lib/agent/tools/compare-condition-changes";
import { loadDebateInput } from "@/lib/agent/debate/input";
import { debateKey } from "@/lib/agent/debate/key";
import type { DebateResult } from "@/lib/agent/debate/run-debate";

const MAX_COMPARE = 4;

async function client() {
  const { createClient } = await import("@/lib/supabase/server"); // server-only: 테스트가 import할 수 있게 지연 로드
  return createClient();
}
const ctxOf = async (planId: string) => ({ supabase: await client(), planId, today: kstToday() });

// URL ids(쉼표 목록 또는 반복 파라미터)에서 관심 단지만 골라 최대 4개. 없으면 관심 단지 앞 4개 (M5-D2)
export function parseIds(raw: string | string[] | undefined, favorites: number[]): number[] {
  const parts = (Array.isArray(raw) ? raw : [raw ?? ""]).flatMap((s) => s.split(",")).filter((s) => s.trim() !== "");
  if (!parts.length) return favorites.slice(0, MAX_COMPARE);
  const ids = parts.map(Number).filter((n) => Number.isInteger(n) && n > 0 && favorites.includes(n));
  return [...new Set(ids)].slice(0, MAX_COMPARE);
}

// 비교표 + 토론 지표(debate: 라벨 A~D·값). 조건과 비교는 한 번만 읽어 둘이 같이 쓴다
export async function compareForPlan(planId: string, ids: number[]): Promise<ToolResult> {
  const ctx = await ctxOf(planId);
  const l = await loadConditionContext(ctx);
  if ("error" in l) return { data: { error: l.error }, as_of: {} };
  const cmp = await compareWith(l, ids, ctx);
  if (typeof cmp.data !== "object" || cmp.data === null || "error" in cmp.data) return cmp;
  // 토론 지표가 실패해도 비교표는 보여 준다(새 열·RPC가 원격에 반영되기 전에도)
  const debate = await loadDebateInput(ctx, ids, { l, cmp }).catch((e): null => (console.error("debate input failed", e instanceof Error ? e.message : e), null));
  if (!debate || "error" in debate) return cmp;
  return { ...cmp, data: { ...cmp.data, debate }, as_of: { ...cmp.as_of, ...debate.asOf } };
}

// 같은 입력(관심 단지·1~3단계·오늘)의 저장된 토론. 다시 열면 AI를 부르지 않고 이 결과를 그린다
export async function savedDebateForPlan(planId: string, ids: number[]): Promise<{ status: "partial" | "done"; result: DebateResult } | null> {
  const ctx = await ctxOf(planId);
  const key = await debateKey(ctx.supabase, planId, ids, ctx.today);
  if (key.ids.length < 2) return null;
  const { data, error } = await ctx.supabase.from("debates").select("status, result").eq("plan_id", planId).eq("input_hash", key.hash).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { status: data.status as "partial" | "done", result: data.result as unknown as DebateResult } : null;
}

// 오늘 토론을 몇 번 했는지(채팅과 별도 카운터, RLS로 본인 것만 보인다)
export async function debateUsedToday(): Promise<number> {
  const { data, error } = await (await client()).from("debate_usage").select("count").eq("day", kstToday()).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.count ?? 0;
}

export async function changesForPlan(planId: string): Promise<ToolResult> {
  return compareConditionChanges.run({}, await ctxOf(planId));
}

// 5단계 진입 버튼에서만 부른다(GET 렌더에서 쓰지 않음, M5-D8). 채팅 모델 선택이 current_stage를 따른다
export async function enterStage5(planId: string): Promise<void> {
  z.uuid().parse(planId);
  const { error } = await (await client()).from("plans").update({ current_stage: 5 }).eq("id", planId).lt("current_stage", 5);
  if (error) throw new Error(error.message);
}
