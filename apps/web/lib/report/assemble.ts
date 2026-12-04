// M6b 구매 검토 리포트 스냅숏. 숫자는 툴 결과를 그대로 담고 새로 계산하지 않는다(원칙 1). 순수 함수.
import { stationLabel } from "@/lib/agent/region";
import type { ToolResult } from "@/lib/agent/tool";

export interface ReportConditions {
  region_names: string[]; region_reason: string | null; commute_region_name: string | null;
  area_min: number | null; area_max: number | null; redevelopment_interest: boolean;
  house_conditions?: string[]; // 3단계 단지·거리 조건 문구. 2026-12-02 전 리포트에는 없다
}
export interface ReportChecklistItem { field_key: string | null; title: string; body: string; caution: string | null }
export interface ReportPayload {
  version: 1; generated_on: string;
  budget: ToolResult; conditions: ReportConditions | null;
  // 희망 지역별 예산(규제가 같은 지역끼리 묶음). 없으면(지역 미저장·이전 리포트) budget 하나만 보인다
  region_budgets?: { region_names: string[]; budget: ToolResult }[];
  favorites: { complex_id: number; name: string }[];
  compare: ToolResult | null; // 관심 단지가 2개 이상일 때만
  checklist: ReportChecklistItem[];
  as_of: Record<string, string>; notices: string[];
}

export function assembleReport(p: Omit<ReportPayload, "version" | "as_of" | "notices">): ReportPayload {
  const notices = [...(p.budget.notices ?? []), ...(p.compare?.notices ?? []), ...(p.favorites.length < 2 ? ["need_two_favorites"] : [])];
  return { version: 1, ...p, as_of: { ...p.budget.as_of, ...p.compare?.as_of }, notices: [...new Set(notices)] };
}

type ConditionRow = {
  region_codes: string[]; region_reason: string | null; commute_region_code: string | null; commute_station: string | null;
  area_min: number | null; area_max: number | null; redevelopment_interest: boolean | null;
  approval_year_min?: number | null; household_count_min?: number | null; parking_per_household_min?: number | null;
  floor_area_ratio_max?: number | null; station_distance_max_m?: number | null; elementary_distance_max_m?: number | null;
};

const n = (v: number) => v.toLocaleString("ko-KR");
function houseConditions(r: ConditionRow): string[] {
  const out: (string | false)[] = [
    r.approval_year_min != null && `${r.approval_year_min}년 이후 준공`,
    r.household_count_min != null && `${n(r.household_count_min)}세대 이상`,
    r.parking_per_household_min != null && `세대당 주차 ${r.parking_per_household_min}대 이상`,
    r.floor_area_ratio_max != null && `용적률 ${n(r.floor_area_ratio_max)}% 이하`,
    r.station_distance_max_m != null && `지하철역 ${n(r.station_distance_max_m)}m 이내`,
    r.elementary_distance_max_m != null && `초등학교 ${n(r.elementary_distance_max_m)}m 이내`,
  ];
  return out.filter((x): x is string => !!x);
}

export function conditionsSummary(row: ConditionRow | null, names: Record<string, string>): ReportConditions | null {
  if (!row) return null;
  return {
    region_names: row.region_codes.map((c) => names[c] ?? c), region_reason: row.region_reason,
    commute_region_name: row.commute_station ? stationLabel(row.commute_station)
      : row.commute_region_code ? names[row.commute_region_code] ?? row.commute_region_code : null,
    area_min: row.area_min, area_max: row.area_max, redevelopment_interest: !!row.redevelopment_interest,
    house_conditions: houseConditions(row),
  };
}

// 리포트의 "구매 전 확인과 다음 절차". 정비구역 안내는 비교한 관심 단지 중 정비구역 안 단지가 있을 때만 담는다
export function pickChecklist<T extends { field_key: string | null }>(tips: T[], compare: Pick<ToolResult, "data"> | null): T[] {
  const items = (compare?.data as { items?: { risks?: string[] }[] } | undefined)?.items ?? [];
  const inZone = items.some((i) => i.risks?.includes("redevelopment_in_zone"));
  return tips.filter((t) => t.field_key !== "redevelopment" || inZone);
}
