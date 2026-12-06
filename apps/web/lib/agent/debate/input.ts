// 토론 입력: 관심 단지 2~4곳의 지표 값(코드가 계산)과 전문가별 순위 데이터 조각(AI에 보내는 것, 스펙 6장)
import { DEFAULT_TERM_YEARS, eligibleProducts } from "@/lib/calc/budget";
import type { ComplexRow } from "@/lib/calc/conditions";
import {
  METRICS, METRIC_KEYS, rankSlice, weightsFor, type DebateValues, type ExpertId, type Label, type MetricKey,
} from "@/lib/calc/debate";
import { ownFunds } from "@/lib/calc/funds";
import { monthlyPayment } from "@/lib/calc/loan";
import { avgBankRate, neededLoan, priceTrend, vsNeighborhood } from "@/lib/calc/market";
import { ageYears, classifyQuadrant } from "@/lib/calc/quadrant";
import { buyerTypeOf } from "@/lib/calc/rules";
import type { ToolContext } from "../tool";
import { compareWith } from "../tools/compare-complexes";
import { loadConditionContext, MONTHS, type ConditionContext } from "../tools/condition-context";
import type { ToolResult } from "../tool";
import { budgetInput, DEFAULT_AREA_M2, loadBudgetData } from "../tools/get-budget";

const LABELS: Label[] = ["A", "B", "C", "D"];
const NEW_DATASETS = ["complexes:shop_types", "pois:subway_riders", "complexes:bus_stops", "complexes:zoning"];
const SHOP_KEYS = ["grocery", "daily", "medical", "food", "service"] as const;

export interface DebateInput {
  labels: Label[]; ids: Record<Label, number>; names: Record<Label, string>;
  values: DebateValues; weights: Record<ExpertId, number>; fitScore: Partial<Record<Label, number>>;
  // 시세 흐름은 참고 지표(좋은 방향이 없어 토론 근거가 아님): 비교표에만 쓴다
  trend: Partial<Record<Label, number | null>>;
  rate: { avg: number | null; count: number }; asOf: Record<string, string>;
  // 단지별 필요한 대출액(원): 5단계에서 고른 상품으로 월 상환액을 다시 보여 줄 때만 쓴다(sliceFor가 안 읽어 AI에 안 간다)
  loans?: Partial<Record<Label, number | null>>;
  // 1단계 구매 목적: 비교표가 투자 방향 배지(연식)를 실거주에게 빼는 데만 쓴다(sliceFor가 안 읽어 AI에 안 간다)
  purpose?: "live" | "invest" | "both" | null;
}

type CompareData = {
  error?: string;
  items: { complex_id: number; fit: { score: number } | null; costs: { total: number } | null; redevelopment: { status: string }; risks: string[] }[];
  rows: ComplexRow[];
  criteria: { area_min: number | null; area_max: number | null };
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const must = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const monthsAgo = (today: string, n: number) => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 10);
};

// pre: 5단계 비교표가 이미 읽은 조건·비교 결과(같은 조회를 두 번 하지 않게)
export async function loadDebateInput(ctx: ToolContext, ids: number[], pre?: { l: ConditionContext; cmp: ToolResult }): Promise<DebateInput | { error: "need_two_or_more" | "conditions_required" }> {
  const uniq = [...new Set(ids)].slice(0, 4);
  if (uniq.length < 2) return { error: "need_two_or_more" };
  const l = pre?.l ?? await loadConditionContext(ctx);
  if ("error" in l) return { error: "conditions_required" };
  const cmp = pre?.cmp ?? await compareWith(l, uniq, ctx);
  const d = cmp.data as CompareData;
  if (d.error) return { error: d.error === "need_two_or_more" ? "need_two_or_more" : "conditions_required" };
  const rowById = new Map(d.rows.map((r) => [r.complex_id, r]));
  const found = uniq.filter((id) => rowById.has(id));
  const labels = LABELS.slice(0, found.length);
  const { area_min, area_max } = d.criteria;

  const stations = [...new Set(d.rows.map((r) => r.nearest_station_name).filter((n): n is string => !!n))];
  const [extra, pois, deals, fresh, budget] = await Promise.all([
    ctx.supabase.from("complexes").select("id, shop_counts, bus_stop_count_500m, semi_industrial").in("id", found),
    stations.length ? ctx.supabase.from("pois").select("name, attrs").eq("category", "subway_station").in("name", stations) : { data: [], error: null },
    ctx.supabase.from("transactions").select("complex_id, deal_amount, exclusive_area, deal_date, cancel_date, deal_type")
      .in("complex_id", found).gte("deal_date", monthsAgo(ctx.today, MONTHS)),
    ctx.supabase.from("data_freshness").select("dataset, as_of").in("dataset", NEW_DATASETS),
    loadBudgetData(ctx.supabase, ctx.planId, ctx.today),
  ]);
  const extraById = new Map((must(extra) ?? []).map((x) => [x.id, x]));
  // 환승역은 노선마다 행이 있다: 같은 이름 중 가장 큰 값
  const station = new Map<string, { lines: number | null; riders: number | null }>();
  for (const p of (must(pois) ?? []) as { name: string; attrs: Record<string, unknown> | null }[]) {
    const cur = station.get(p.name);
    const max = (a: number | null | undefined, b: unknown) => (num(b) === null ? a ?? null : Math.max(a ?? -Infinity, num(b)!));
    station.set(p.name, { lines: max(cur?.lines, p.attrs?.line_count), riders: max(cur?.riders, p.attrs?.daily_riders) });
  }
  // 거래 필터는 complexes_for_conditions와 같다(해제 신고·직거래 제외, 희망 면적)
  const dealsOf = (id: number) => ((must(deals) ?? []) as { complex_id: number; deal_amount: number; exclusive_area: number; deal_date: string; cancel_date: string | null; deal_type: string | null }[])
    .filter((t) => t.complex_id === id && t.cancel_date === null && t.deal_type !== "직거래" && t.exclusive_area > 0
      && (area_min === null || t.exclusive_area >= area_min) && (area_max === null || t.exclusive_area <= area_max));
  const areaPrice = await Promise.all(found.map(async (id) => {
    const r = await ctx.supabase.rpc("area_price_per_m2", { p_region_code: rowById.get(id)!.region_code, months: MONTHS,
      ...(area_min !== null && { area_min }), ...(area_max !== null && { area_max }) });
    return num(must(r));
  }));

  // 예산: 1단계와 같은 조건으로 고른 은행 상품 금리 평균, 1단계 대출 가능액
  const area = area_max ?? DEFAULT_AREA_M2;
  const input = budget ? budgetInput(budget, ctx.today, null, area) : null;
  const own = budget ? ownFunds(budget.profile.cash_assets, budget.profile.extra_funds) : null;
  const topPrice = Math.max(...found.map((id) => rowById.get(id)!.median_price ?? 0));
  const products = input && own !== null ? eligibleProducts(input.products, {
    date: ctx.today, price: topPrice, annualIncome: input.annualIncome, buyerType: buyerTypeOf(input),
    isNewlywed: input.isNewlywed, hasNewborn: input.hasNewborn, exclusiveAreaM2: area, ownFunds: own,
  }).filter((x) => x.product_type === "bank") : [];
  const rate = avgBankRate(products);

  const year = Number(ctx.today.slice(0, 4));
  const values: DebateValues = {}, trend: DebateInput["trend"] = {}, fitScore: DebateInput["fitScore"] = {};
  const idsBy = {} as Record<Label, number>, names = {} as Record<Label, string>, loans: NonNullable<DebateInput["loans"]> = {};
  found.forEach((id, i) => {
    const l = labels[i], r = rowById.get(id)!, x = extraById.get(id), item = d.items.find((it) => it.complex_id === id);
    const st = r.nearest_station_name ? station.get(r.nearest_station_name) : undefined;
    const shops = (x?.shop_counts ?? null) as Record<string, unknown> | null;
    const semi = x?.semi_industrial === true;
    const age = ageYears(r.approval_year, year);
    const q = classifyQuadrant(r.floor_area_ratio, age, x?.semi_industrial ?? null);
    const total = item?.costs && r.median_price !== null ? r.median_price + item.costs.total : null;
    const loan = total !== null && own !== null ? neededLoan(total, own) : null;
    const ds = dealsOf(id), since3 = monthsAgo(ctx.today, 3);
    const perM2 = median(ds.map((t) => t.deal_amount / t.exclusive_area));
    const status = item?.redevelopment.status;
    idsBy[l] = id; names[l] = r.name; loans[l] = loan; fitScore[l] = item?.fit?.score ?? undefined;
    trend[l] = priceTrend(ds.filter((t) => t.deal_date >= since3).map((t) => t.deal_amount), ds.map((t) => t.deal_amount));
    values[l] = {
      station_daily_riders: st?.riders ?? null, nearest_station_m: r.nearest_station_m, station_lines: st?.lines ?? null,
      bus_stops_500m: num(x?.bus_stop_count_500m),
      // 비교표 위험 요소와 같은 기준(단지 지역 규제를 반영한 예산 대비 중위가). 비규제 기준 대출액과 비교하면 규제지역 단지가 예산 안으로 보였다
      over_budget: !item || r.median_price === null || item.risks.includes("budget_unknown") ? null : Number(item.risks.includes("over_budget")),
      monthly_payment: loan !== null && rate !== null ? Math.round(monthlyPayment(loan, rate, DEFAULT_TERM_YEARS)) : null,
      total_needed: total, vs_neighborhood: vsNeighborhood(perM2, areaPrice[i]),
      nearest_elementary_m: r.nearest_elementary_m, academies_500m: num(shops?.academy),
      ...Object.fromEntries(SHOP_KEYS.map((k) => [k, num(shops?.[k])])),
      nearest_park_m: r.nearest_park_m, parking_per_household: r.parking_per_household,
      // 준공업지역은 용적률 상한이 달라 용적률·사분면으로 비교하지 않는다(스펙 4장)
      quadrant: q === null ? null : Number(q === 2), floor_area_ratio: semi ? null : r.floor_area_ratio,
      age_years: age, land_share_m2: r.land_share_m2,
      redevelopment: status === "in_zone" ? 1 : status === "none" || status === "near" ? 0 : null,
    };
  });
  const w = budget?.profile.purpose;
  const purpose = w === "live" || w === "invest" || w === "both" ? w : null;
  const weights = weightsFor({
    usesTransit: l.prefs.uses_transit, schoolImportance: l.prefs.school_importance, infraImportance: l.prefs.infra_importance,
    purpose, redevelopmentInterest: l.redevelopmentInterest,
  });
  return {
    labels, ids: idsBy, names, values, weights, fitScore, trend, loans, purpose, rate: { avg: rate, count: products.length },
    asOf: { ...cmp.as_of, ...(budget?.as_of ?? {}), ...Object.fromEntries((must(fresh) ?? []).map((f) => [f.dataset, f.as_of])) },
  };
}

const BETTER: Partial<Record<MetricKey, string>> = { over_budget: "초과하지 않을수록", quadrant: "2사분면일수록", redevelopment: "정비구역일수록" };
// 0/1 지표는 순위만으로는 "모두 초과"와 "모두 예산 안"을 구분할 수 없어 상태 글자를 함께 보낸다([0일 때, 1일 때])
const STATE: Partial<Record<MetricKey, [string, string]>> = { over_budget: ["예산 안", "초과"], quadrant: ["2사분면 아님", "2사분면"], redevelopment: ["정비구역 아님", "정비구역"] };

// AI에 보내는 데이터 조각: 순위와 차이 정도만. 값·이름·주소는 넣지 않는다(원칙 1·9)
export function sliceFor(expert: ExpertId, input: DebateInput) {
  const metrics: Record<string, { label: string; better: string; rank: Partial<Record<Label, number>>; gap: string; state?: Partial<Record<Label, string>> }> = {};
  const missing: string[] = [];
  for (const m of METRIC_KEYS.filter((k) => METRICS[k].expert === expert)) {
    const { label, better } = METRICS[m];
    const r = rankSlice(input.values, input.labels, m);
    const st = STATE[m];
    if (r) metrics[m] = {
      label, better: BETTER[m] ?? (better === "high" ? "높을수록" : "낮을수록"), rank: r.rank, gap: r.gap,
      ...(st && { state: Object.fromEntries(Object.keys(r.rank).map((l) => [l, st[input.values[l as Label]?.[m] ? 1 : 0]])) }),
    };
    for (const l of input.labels) if (r?.rank[l] === undefined) missing.push(`${l}의 ${label}(데이터 없음)`);
  }
  return { complexes: input.labels, metrics, missing };
}
