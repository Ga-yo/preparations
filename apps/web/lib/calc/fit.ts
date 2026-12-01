// 4단계 후보 단지 적합도·순위·같은 동 가격 비교. 순수 함수 (M4a-D2, D3).
import { activeKeys, meets, priorityOf } from "./conditions";
import type { ComplexRow, ConditionKey, Conditions, RegionBudget } from "./conditions";
import { ageYears, classifyQuadrant, compareInvest } from "./quadrant";

export interface Fit {
  score: number | null; // 선호 조건 점수(0~100). 선호 조건이 없으면 null(필수만 있으면 점수로 가르지 않는다)
  must: ConditionKey[]; met: ConditionKey[]; unmet: ConditionKey[]; missing: ConditionKey[];
  within_budget: boolean | null;
}
export type RankedComplex = ComplexRow & { fit: Fit };
export interface NeighborStats { count: number; priced: number; dong_median: number | null; rank: number | null }

// 값 자체가 null이라 판단 못 한 조건. area는 거래 0건이 unmet일 뿐 missing이 아니다
const VALUE: Record<Exclude<ConditionKey, "area">, keyof ComplexRow> = {
  price_max: "median_price", approval_year_min: "approval_year", household_count_min: "household_count",
  parking_per_household_min: "parking_per_household", floor_area_ratio_max: "floor_area_ratio",
  station_distance_max: "nearest_station_m", elementary_distance_max: "nearest_elementary_m",
};
// 좋은 방향: 1 = 작을수록, -1 = 클수록
const BETTER: Record<Exclude<ConditionKey, "area">, 1 | -1> = {
  price_max: 1, approval_year_min: -1, household_count_min: -1, parking_per_household_min: -1,
  floor_area_ratio_max: 1, station_distance_max: 1, elementary_distance_max: 1,
};
// 정렬된 배열에서 v보다 작은 값의 수 / v 이하 값의 수
const below = (a: number[], v: number, orEqual: boolean) => {
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v || (orEqual && a[m] === v)) lo = m + 1; else hi = m; }
  return lo;
};

// 적합도(2026-12-01 개편): 필수 조건은 후보를 거르는 데만 쓰고 점수에 넣지 않는다. 점수는 선호 조건만으로,
// 충족한 조건은 후보 안 순위로 0.5~1점(가장 나쁜 후보 0.5, 가장 좋은 후보 1), 못 채우면 0점. 상관없음은 activeKeys에서 빠진다.
// rows는 지역 단지 전체. 순위는 필수 조건을 통과한 후보 안에서 매긴다
export function fitScorer(c: Conditions, rows: ComplexRow[]): (x: ComplexRow, maxBudget: number | null) => Fit {
  const active = activeKeys(c, rows);
  const must = active.filter((k) => priorityOf(c, k) === "must");
  const prefer = active.filter((k) => priorityOf(c, k) === "prefer");
  const pool = candidatePool(c, rows);
  const sorted = new Map<ConditionKey, number[]>(prefer.filter((k) => k !== "area").map((k) => {
    const f = VALUE[k as Exclude<ConditionKey, "area">];
    return [k, pool.map((x) => x[f] as number | null).filter((v): v is number => v !== null).sort((a, b) => a - b)];
  }));
  const credit = (k: ConditionKey, x: ComplexRow) => {
    if (!meets(c, k, x)) return 0;
    const vs = sorted.get(k);
    if (k === "area" || !vs || vs.length < 2) return 1;
    const v = x[VALUE[k as Exclude<ConditionKey, "area">]] as number;
    const worse = BETTER[k as Exclude<ConditionKey, "area">] === 1 ? vs.length - below(vs, v, true) : below(vs, v, false);
    return 0.5 + 0.5 * Math.min(1, worse / (vs.length - 1));
  };
  const w = (k: ConditionKey) => c.weights?.[k] ?? 1;
  const total = prefer.reduce((s, k) => s + w(k), 0);
  return (x, maxBudget) => {
    const met = active.filter((k) => meets(c, k, x));
    const unmet = active.filter((k) => !met.includes(k));
    return {
      score: prefer.length ? Math.round((100 * prefer.reduce((s, k) => s + w(k) * credit(k, x), 0)) / total) : null,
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
  const fit = fitScorer(c, rows);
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
