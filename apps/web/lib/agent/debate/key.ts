// 토론 캐시 키: 지금 관심 단지인 ids(요청 순서 = A~D)와 1~3단계 입력·날짜의 해시. /api/debate와 5단계 화면이 같이 쓴다
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@repo/db-types";
import { inputHash } from "../check";

export async function debateKey(supabase: SupabaseClient<Database>, planId: string, requested: number[], today: string): Promise<{ ids: number[]; hash: string }> {
  const [profile, cond, favs] = await Promise.all([
    supabase.from("financial_profiles").select("*").eq("plan_id", planId).maybeSingle(),
    supabase.from("condition_sets").select("*").eq("plan_id", planId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("candidates").select("complex_id, condition_sets!inner(plan_id)").eq("condition_sets.plan_id", planId).eq("is_favorite", true),
  ]);
  for (const r of [profile, cond, favs]) if (r.error) throw new Error(r.error.message);
  const favIds = new Set((favs.data ?? []).map((f) => f.complex_id));
  // 조건 변경 등으로 관심 단지에서 빠진 단지는 토론하지 않는다
  const ids = [...new Set(requested)].filter((id) => favIds.has(id)).slice(0, 4);
  // 라벨 A~D가 요청 순서를 따르므로 순서도 해시에 넣는다
  return { ids, hash: inputHash({ profile: profile.data, cond: { ...cond.data, debate_order: ids }, favoriteIds: ids, today }) };
}
