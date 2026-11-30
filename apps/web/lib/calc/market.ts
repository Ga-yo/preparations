// 토론 예산 지표: 상품 평균 금리·필요 대출·시세 흐름·동네 시세 대비. 순수 함수 (스펙 5장 예산)
import type { LoanProduct } from "./types";

// 1단계에는 금리 한 값이 없어 새로 정한 기준: 내게 맞는 은행 상품마다 (최저+최고)/2(한쪽만 있으면 그 값)의 평균
export function avgBankRate(products: LoanProduct[]): number | null {
  const mids = products.filter((x) => x.product_type === "bank").flatMap((x) => {
    const v = [x.rate_min, x.rate_max].filter((r): r is number => r !== null);
    return v.length ? [v.reduce((a, b) => a + b, 0) / v.length] : [];
  });
  return mids.length ? mids.reduce((a, b) => a + b, 0) / mids.length : null;
}

export const neededLoan = (totalNeeded: number, own: number): number => Math.max(0, totalNeeded - own);

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// 참고 지표: 거래가 3건 미만이면 "거래가 적어 비교 안 함"
export function priceTrend(dealsRecent3m: number[], deals12m: number[]): number | null {
  if (deals12m.length < 3 || !dealsRecent3m.length) return null;
  return median(dealsRecent3m) / median(deals12m) - 1;
}

export const vsNeighborhood = (complexPerM2: number | null, areaPerM2: number | null): number | null =>
  complexPerM2 === null || !areaPerM2 ? null : complexPerM2 / areaPerM2 - 1;
