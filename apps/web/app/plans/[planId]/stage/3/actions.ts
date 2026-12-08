import { z } from "zod";
import { kstToday } from "@/lib/agent/orchestrator";
import type { ToolResult } from "@/lib/agent/tool";
import { checkConditions } from "@/lib/agent/tools/check-conditions";
import type { ConditionKey } from "@/lib/calc/conditions";

// 빈 문자열은 null, 아니면 범위 안의 숫자 (2단계와 같은 규칙)
const num = (min: number, max: number, int = true) =>
  z
    .string()
    .optional()
    .transform((s) => (s?.trim() ? Number(s) : null))
    .pipe((int ? z.number().int() : z.number()).min(min).max(max).nullable());
// 100~2000m, 100m 단위 직선거리(슬라이더). 하한은 DB check(100~5000)와 맞춘다
const dist = num(100, 2000).refine((n) => n === null || n % 100 === 0, { message: "100m 단위로 입력하세요" });
const check = z.string().optional().transform((s) => s === "on");

// 단지 조건(준공·세대수·주차)과 용적률은 입력하면 필수라 우선순위를 받지 않는다(lib/calc/conditions COMPLEX_KEYS)
// 희망 가격대·면적 우선순위는 3단계에서 뺐다(2026-12-02): 가격은 1단계 예산, 면적은 2단계 값이 맡는다
export const PRIORITY_KEYS: ConditionKey[] = ["station_distance_max", "elementary_distance_max"];
const priority = z.enum(["must", "prefer", "ignore"]).optional();

// AI 점검 제안(M7-D5): "priority.<key>:prefer|ignore" 하나만 받아 라디오를 미리 선택한다. 저장은 사용자가
export function parsePrefill(v: string | undefined): { key: string; value: "prefer" | "ignore" } | null {
  const m = /^priority\.([a-z_]+):(prefer|ignore)$/.exec(v ?? "");
  return m && (PRIORITY_KEYS as string[]).includes(m[1]) ? { key: m[1], value: m[2] as "prefer" | "ignore" } : null;
}


export const stage3Schema = z
  .object({
    housing_types: z.array(z.enum(["apartment", "officetel", "row_house"])).default([]),
    rooms_min: num(1, 10),
    baths_min: num(1, 5),
    approval_year_min: num(1950, 2030),
    household_count_min: num(1, 10000),
    parking_required: check,
    parking_per_household_min: num(0, 5, false),
    floor_area_ratio_max: num(0, 2000, false),
    station_distance_max_m: dist,
    elementary_distance_max_m: dist,
    redevelopment_interest: check,
    ...Object.fromEntries(PRIORITY_KEYS.map((k) => [`priority.${k}`, priority])),
  })
  .transform((v) => {
    const out: Record<string, unknown> = {};
    const priorities: Record<string, string> = {};
    for (const [k, val] of Object.entries(v)) {
      if (!k.startsWith("priority.")) { out[k] = val; continue; }
      const key = k.slice("priority.".length) as ConditionKey;
      // 거리 조건은 입력 이름에 _m이 붙는다
      const field = key.endsWith("_distance_max") ? (`${key}_m` as "station_distance_max_m") : (key as keyof typeof v);
      const isSet = v[field as keyof typeof v] !== null;
      if (val && isSet) priorities[key] = String(val); // 값이 없는 조건의 우선순위는 의미가 없다
    }
    // 지운 입력(2026-12-02): stage3Row가 예전 행의 값을 복사하지 않게 null로 덮는다(DB 칸은 남아 있다)
    // 주차 체크를 끄면 칸에 남은 대수는 버린다(숨겨진 칸 값이 필터가 되지 않게)
    if (!v.parking_required) out.parking_per_household_min = null;
    return { ...(out as Omit<typeof v, `priority.${string}`>), price_min: null, price_max: null, floor_pref: null, direction_pref: null, priorities };
  });
export type Stage3Values = z.output<typeof stage3Schema>;

type FieldErrors = Record<string, string[]>;

// condition_sets는 append-only: 최신 행(2단계 값 포함)을 복사하고 3단계 값만 덮는다
export function stage3Row<T extends { id?: unknown; created_at?: unknown }>(latest: T | null, values: Stage3Values, planId: string, userId: string) {
  const { id: _id, created_at: _created, ...prev } = latest ?? {};
  void _id; void _created;
  return { ...prev, ...values, plan_id: planId, user_id: userId };
}

export async function saveStage3Conditions(
  planId: string,
  form: FormData,
): Promise<{ ok: true } | { ok: false; fieldErrors: FieldErrors }> {
  if (!z.uuid().safeParse(planId).success) return { ok: false, fieldErrors: { plan: ["invalid"] } };
  // 여러 값 필드는 Object.fromEntries가 마지막 하나만 남긴다
  const parsed = stage3Schema.safeParse({ ...Object.fromEntries(form), housing_types: form.getAll("housing_types") });
  if (!parsed.success) return { ok: false, fieldErrors: z.flattenError(parsed.error).fieldErrors as FieldErrors };
  const { createClient } = await import("@/lib/supabase/server"); // server-only: 스키마 테스트가 import할 수 있게 지연 로드
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("unauthorized");
  const { data: latest, error: readError } = await supabase
    .from("condition_sets").select("*").eq("plan_id", planId)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (readError) throw new Error(readError.message);
  const { error } = await supabase.from("condition_sets").insert(stage3Row(latest, parsed.data, planId, user.id));
  if (error && ["23503", "42501"].includes(error.code)) return { ok: false, fieldErrors: { plan: ["not_found"] } };
  if (error) throw new Error(error.message);
  const { error: stageError } = await supabase.from("plans").update({ current_stage: 3 }).eq("id", planId).lt("current_stage", 3);
  if (stageError) throw new Error(stageError.message);
  return { ok: true };
}

export async function checkConditionsForPlan(planId: string): Promise<ToolResult> {
  const { createClient } = await import("@/lib/supabase/server"); // server-only: 스키마 테스트가 import할 수 있게 지연 로드
  const supabase = await createClient();
  return checkConditions.run({}, { supabase, planId, today: kstToday() });
}
