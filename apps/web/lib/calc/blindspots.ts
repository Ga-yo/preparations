// 4단계 '놓친 점 짚기'의 재료. 코드는 판단 없이 사실(개수·법정 최소 면적)만 센다(원칙 1).
// 무엇이 놓친 점인지 고르고 말하는 것은 AI(lib/agent/blindspots.ts)이고, AI는 이 값만 인용한다.
import type { ComplexRow } from "./conditions";

// 최저주거기준 가구구성별 최소 주거면적(㎡, 1~6인). 국토해양부 2011-05-26 개정·공고(공고 제2011-490호).
// 2026-11 국토교통부가 15년 만의 개정을 논의 중이라 개정 공고가 나오면 이 표를 바꾼다
export const MIN_AREA_M2 = [14, 26, 36, 43, 46, 55] as const;
export const MIN_AREA_SOURCE = "최저주거기준(국토해양부 2011-05-26 공고, korea.kr 정책브리핑 '최소 주거면적 29㎡→36㎡')";

// 세는 기준(판단 기준이 아니다): 재건축 논의에 자주 쓰이는 준공 30년, 시세가 흔들리는 거래 2건 이하
export const OLD_YEARS = 30;
export const THIN_DEALS = 2;

export type BlindspotFacts = {
  household_size: number | null; min_area_m2: number | null; // 7인 이상은 표의 6인 값
  area_min: number | null; area_max: number | null; // 사용자가 입력한 값(넓히기 전)
  redevelopment_interest: boolean;
  candidates: number; priced: number; over_budget: number; // priced: 시세와 예산을 둘 다 아는 후보
  old_years: number; older_than_old_years: number;
  months: number; thin_max_deals: number; thin_trades: number;
  semi_industrial: number;
};

export function blindspotFacts(i: {
  householdSize: number | null; areaMin: number | null; areaMax: number | null; redevelopmentInterest: boolean;
  pool: { row: ComplexRow; maxBudget: number | null }[]; // 필수 조건을 통과한 후보 전체
  todayYear: number; months: number;
}): BlindspotFacts {
  const size = i.householdSize !== null && i.householdSize >= 1 ? i.householdSize : null;
  const priced = i.pool.filter((p) => p.row.median_price !== null && p.maxBudget !== null);
  return {
    household_size: size, min_area_m2: size === null ? null : MIN_AREA_M2[Math.min(size, MIN_AREA_M2.length) - 1],
    area_min: i.areaMin, area_max: i.areaMax, redevelopment_interest: i.redevelopmentInterest,
    candidates: i.pool.length, priced: priced.length,
    over_budget: priced.filter((p) => p.row.median_price! > p.maxBudget!).length,
    old_years: OLD_YEARS,
    older_than_old_years: i.pool.filter((p) => p.row.approval_year !== null && i.todayYear - p.row.approval_year >= OLD_YEARS).length,
    months: i.months, thin_max_deals: THIN_DEALS, thin_trades: i.pool.filter((p) => p.row.deal_count <= THIN_DEALS).length,
    semi_industrial: i.pool.filter((p) => p.row.semi_industrial === true).length,
  };
}
