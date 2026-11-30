import type { ComplexRow } from "./conditions";

// 투자 관점 지도: 용적률 × 연식 사분면 판정과 투자성 순서. 순수 함수 (스펙 9장).
// 200%: 이보다 낮으면 재건축 때 더 지을 여유가 크다고 본다.
// 30년: 재건축을 검토할 수 있는 최소 연한.
// 400%: 준공업지역 용적률 상한(200% 기준으로 판단하면 안 됨).
export const FAR_LINE = 200, AGE_LINE = 30, FAR_AXIS_MAX = 500, SEMI_INDUSTRIAL_FAR_CAP = 400;

export type Quadrant = 1 | 2 | 3 | 4;
export interface InvestKey { quadrant: Quadrant | null; semi: boolean; far: number | null; age: number | null }

// ComplexRow에는 approval_year만 있어 연 단위로 센다
export const ageYears = (approvalYear: number | null, todayYear: number): number | null =>
  approvalYear === null ? null : todayYear - approvalYear;

// 경계: 용적률 <= 200이면 저용적, 연식 >= 30이면 노후. 준공업 미수집(null)은 일반 단지로 본다
export function classifyQuadrant(far: number | null, age: number | null, semiIndustrial: boolean | null): Quadrant | null {
  if (semiIndustrial === true || far === null || age === null) return null;
  const low = far <= FAR_LINE, old = age >= AGE_LINE;
  return old ? (low ? 2 : 1) : low ? 3 : 4;
}

export const INVEST_ORDER: Quadrant[] = [2, 3, 1, 4];

// 2 → 3 → 1 → 4 → 준공업 → 데이터 없음
const rank = (k: InvestKey) => (k.quadrant !== null ? INVEST_ORDER.indexOf(k.quadrant) : k.semi ? 4 : 5);

export function compareInvest(a: InvestKey, b: InvestKey): number {
  return rank(a) - rank(b)
    || (a.far ?? Infinity) - (b.far ?? Infinity)
    || (b.age ?? -Infinity) - (a.age ?? -Infinity) || 0;
}

export const yAxisMax = (ages: number[]): number => Math.ceil((Math.max(...ages, AGE_LINE) + 4) / 5) * 5;

export interface InvestPoint { complex_id: number; name: string; far: number; age: number; quadrant: Quadrant | null; semi: boolean }

// 축 값이 없는 단지는 지도에서 빼고 센다. 준공업 점은 맨 위에 그리도록 배열 끝에 둔다
export function investPoints(rows: ComplexRow[], todayYear: number): { points: InvestPoint[]; excluded: number } {
  const points: InvestPoint[] = [];
  for (const x of rows) {
    const age = ageYears(x.approval_year, todayYear), far = x.floor_area_ratio;
    if (far === null || age === null) continue;
    points.push({ complex_id: x.complex_id, name: x.name, far, age, quadrant: classifyQuadrant(far, age, x.semi_industrial), semi: x.semi_industrial === true });
  }
  points.sort((a, b) => Number(a.semi) - Number(b.semi));
  return { points, excluded: rows.length - points.length };
}

export type GroupKey = Quadrant | "semi" | "none";
const GROUP_ORDER: GroupKey[] = [...INVEST_ORDER, "semi", "none"];
export const groupKey = (x: { quadrant: Quadrant | null; semi: boolean }): GroupKey => x.quadrant ?? (x.semi ? "semi" : "none");

// 투자성 순서(2 → 3 → 1 → 4 → 준공업 → 데이터 없음)로 묶는다. 빈 묶음은 뺀다
export function groupByQuadrant<T extends { quadrant: Quadrant | null; semi: boolean }>(items: T[]): { key: GroupKey; items: T[] }[] {
  return GROUP_ORDER.map((key) => ({ key, items: items.filter((x) => groupKey(x) === key) })).filter((g) => g.items.length);
}
