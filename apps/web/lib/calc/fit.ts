// 4단계 후보 단지 적합도·순위·같은 동 가격 비교. 순수 함수 (M4a-D2, D3).
import { activeKeys, meets, priorityOf } from "./conditions";
import type { ComplexRow, ConditionKey, Conditions, RegionBudget } from "./conditions";
import { ageYears, classifyQuadrant, compareInvest } from "./quadrant";
import type { TieBreaker } from "./preferences";

export interface Fit {
  score: number | null; // 선호 조건·2단계 생활 조건·예산 여유 점수(0~100). 셋 다 없으면 null(필수만 있으면 점수로 가르지 않는다)
  must: ConditionKey[]; met: ConditionKey[]; unmet: ConditionKey[]; missing: ConditionKey[];
  within_budget: boolean | null;
}
export type RankedComplex = ComplexRow & { fit: Fit };
export interface NeighborStats { count: number; priced: number; dong_median: number | null; rank: number | null }

// 값 자체가 null이라 판단 못 한 조건. area는 거래 0건이 unmet일 뿐 missing이 아니다
const VALUE: Record<Exclude<ConditionKey, "area">, keyof ComplexRow> = {
  approval_year_min: "approval_year", household_count_min: "household_count",
  parking_per_household_min: "parking_per_household", floor_area_ratio_max: "floor_area_ratio",
  station_distance_max: "nearest_station_m", elementary_distance_max: "nearest_elementary_m",
};
// 좋은 방향: 1 = 작을수록, -1 = 클수록
const BETTER: Record<Exclude<ConditionKey, "area">, 1 | -1> = {
  approval_year_min: -1, household_count_min: -1, parking_per_household_min: -1,
  floor_area_ratio_max: 1, station_distance_max: 1, elementary_distance_max: 1,
};
// 정렬된 배열에서 v보다 작은 값의 수 / v 이하 값의 수
const below = (a: number[], v: number, orEqual: boolean) => {
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v || (orEqual && a[m] === v)) lo = m + 1; else hi = m; }
  return lo;
};

// 적합도(2026-12-01 개편, 2026-12-03 보강): 필수 조건은 후보를 거르는 데만 쓰고 점수에 넣지 않는다. 점수는 세 가지의 가중 평균(0~100):
// 1) 선호 조건: 충족하면 후보 안 순위로 0.5~1점(가장 나쁜 후보 0.5, 가장 좋은 후보 1), 못 채우면 0점. 상관없음은 activeKeys에서 빠진다.
// 2) 2단계 생활 조건(ties: 대중교통→역 거리, 학교·편의 중요도 4~5→초등학교·상가 수): 기준선이 없어 후보 안 순위로 0~1점, 값 없으면 0점.
//    같은 거리를 3단계 선호 조건으로도 넣었으면 두 번 세지 않는다. 값이 2곳 미만이면 가를 수 없어 뺀다.
// 3) 예산 여유(가중치 2): 예산 안이면 예산 대비 비율이 낮을수록 0.5~1점, 초과·가격 미상 0점. 예산을 모르면(1단계 미저장) 뺀다.
// 선호 조건이 면적 하나뿐이면 후보가 모두 100점이 되던 문제(QA 2026-12-02)를 이미 받은 입력으로 가른다. rows는 지역 단지 전체, 순위는 필수 통과 후보 안에서
const BUDGET_WEIGHT = 2;
const TIE_KEY: Record<TieBreaker["field"], ConditionKey | null> = {
  nearest_station_m: "station_distance_max", nearest_elementary_m: "elementary_distance_max", shop_count_500m: null,
};
// 정렬된 값 vs 안에서 v보다 나쁜 후보 비율(0~1). dir 1 = 작을수록 좋음
const rankShare = (vs: number[], v: number, dir: 1 | -1) =>
  vs.length < 2 ? 1 : (dir === 1 ? vs.length - below(vs, v, true) : below(vs, v, false)) / (vs.length - 1);

export function fitScorer(c: Conditions, rows: ComplexRow[], budgets: RegionBudget[] = []): (x: ComplexRow, maxBudget: number | null) => Fit {
  const active = activeKeys(c, rows);
  const must = active.filter((k) => priorityOf(c, k) === "must");
  const prefer = active.filter((k) => priorityOf(c, k) === "prefer");
  const pool = candidatePool(c, rows);
  const sortedOf = (f: keyof ComplexRow) => pool.map((x) => x[f] as number | null).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const sorted = new Map<ConditionKey, number[]>(prefer.filter((k) => k !== "area").map((k) => [k, sortedOf(VALUE[k as Exclude<ConditionKey, "area">])]));
  const credit = (k: ConditionKey, x: ComplexRow) => {
    if (!meets(c, k, x)) return 0;
    const vs = sorted.get(k);
    if (k === "area" || !vs || vs.length < 2) return 1;
    return 0.5 + 0.5 * Math.min(1, rankShare(vs, x[VALUE[k as Exclude<ConditionKey, "area">]] as number, BETTER[k as Exclude<ConditionKey, "area">]));
  };
  const ties = (c.ties ?? []).filter((t) => !(TIE_KEY[t.field] && prefer.includes(TIE_KEY[t.field]!)))
    .map((t) => ({ ...t, vs: sortedOf(t.field) })).filter((t) => t.vs.length >= 2);
  const tieCredit = (t: (typeof ties)[number], x: ComplexRow) => (x[t.field] === null ? 0 : rankShare(t.vs, x[t.field]!, t.dir));
  const ratio = (x: ComplexRow) => {
    const max = maxBudgetFor(budgets, x);
    return x.median_price === null || !max ? null : x.median_price / max;
  };
  const withinRatios = budgets.some((b) => b.max_budget) ? pool.map(ratio).filter((r): r is number => r !== null && r <= 1).sort((a, b) => a - b) : null;
  const budgetCredit = (x: ComplexRow) => {
    const r = ratio(x);
    return r === null || r > 1 ? 0 : 0.5 + 0.5 * rankShare(withinRatios!, r, 1);
  };
  const w = (k: ConditionKey) => c.weights?.[k] ?? 1;
  const total = prefer.reduce((s, k) => s + w(k), 0) + ties.length + (withinRatios ? BUDGET_WEIGHT : 0);
  return (x, maxBudget) => {
    const met = active.filter((k) => meets(c, k, x));
    const unmet = active.filter((k) => !met.includes(k));
    const sum = prefer.reduce((s, k) => s + w(k) * credit(k, x), 0) + ties.reduce((s, t) => s + tieCredit(t, x), 0)
      + (withinRatios ? BUDGET_WEIGHT * budgetCredit(x) : 0);
    return {
      score: total ? Math.round((100 * sum) / total) : null,
      must, met, unmet,
      missing: unmet.filter((k) => k !== "area" && x[VALUE[k]] === null),
      within_budget: x.median_price === null || maxBudget === null ? null : x.median_price <= maxBudget,
    };
  };
}

// 필수 조건을 통과한 후보 단지 전체
export function candidatePool(c: Conditions, rows: ComplexRow[]): ComplexRow[] {
  const must = activeKeys(c, rows).filter((k) => priorityOf(c, k) === "must");
  return rows.filter((x) => must.every((k) => meets(c, k, x)));
}

// 화면용 적합도 문구
export function fitText(f: Fit): string {
  const missed = f.must.filter((k) => f.unmet.includes(k)).length;
  if (missed) return `필수 조건 ${missed}개 미충족`;
  const must = f.must.length ? `필수 ${f.must.length}개 충족` : "";
  if (f.score !== null) return must ? `${f.score}점 · ${must}` : `${f.score}점`;
  return must ? "필수 조건 모두 충족" : "조건 없음";
}

// 2단계 생활 조건 정렬(M6-D3). 값이 없는 단지는 뒤로
const tie = (c: Conditions, a: ComplexRow, b: ComplexRow) => {
  for (const t of c.ties ?? []) {
    const x = a[t.field], y = b[t.field];
    if (x !== y) return x === null ? 1 : y === null ? -1 : (x - y) * t.dir;
  }
  return 0;
};

const budgetOrder = (b: boolean | null) => (b === true ? 0 : b === null ? 1 : 2);

export const maxBudgetFor = (budgets: RegionBudget[], x: ComplexRow) =>
  budgets.find((b) => b.sigungu_code === x.region_code.slice(0, 5))?.max_budget ?? null;

export type RankOrder = { by: "fit" } | { by: "invest"; todayYear: number };

const investKey = (x: ComplexRow, todayYear: number) => {
  const age = ageYears(x.approval_year, todayYear);
  return { quadrant: classifyQuadrant(x.floor_area_ratio, age, x.semi_industrial), semi: x.semi_industrial === true, far: x.floor_area_ratio, age };
};

export function rankComplexes(c: Conditions, rows: ComplexRow[], budgets: RegionBudget[], limit: number, offset = 0,
  order: RankOrder = { by: "fit" }): RankedComplex[] {
  const fit = fitScorer(c, rows, budgets);
  return rows
    .map((x) => ({ ...x, fit: fit(x, maxBudgetFor(budgets, x)) }))
    .filter((x) => x.fit.must.every((k) => x.fit.met.includes(k)))
    .sort((a, b) => (b.fit.score ?? -1) - (a.fit.score ?? -1)
      || tie(c, a, b)
      || budgetOrder(a.fit.within_budget) - budgetOrder(b.fit.within_budget)
      || (a.median_price ?? Infinity) - (b.median_price ?? Infinity)
      || a.complex_id - b.complex_id)
    // invest: 안정 정렬이라 같은 투자 순서 안에서는 위 fit 순서가 남는다
    .sort((a, b) => order.by === "invest" ? compareInvest(investKey(a, order.todayYear), investKey(b, order.todayYear)) : 0)
    .slice(offset, offset + limit);
}

export function neighborStats(targetId: number, rows: ComplexRow[]): NeighborStats {
  const prices = rows.map((r) => r.median_price).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const mid = prices.length >> 1;
  const dong_median = !prices.length ? null : prices.length % 2 ? prices[mid] : Math.round((prices[mid - 1] + prices[mid]) / 2);
  const t = rows.find((r) => r.complex_id === targetId)?.median_price ?? null;
  return { count: rows.length, priced: prices.length, dong_median, rank: t === null ? null : 1 + prices.filter((p) => p < t).length };
}
