// 슬라이더의 처음 위치. 예전 값은 더 느슨한 쪽으로 맞추고(저장해도 조건이 좁아지지 않게), 범위를 넘으면 상관없음
// "n 이하"(기본)는 step으로 올림, atLeast("n 이상")는 내림
// 소수 step(세대당 주차 0.1대)은 1.2/0.1 = 11.999…처럼 오차가 나서 아주 작은 여유를 두고 자른 뒤 step 자릿수로 반올림한다
const EPS = 1e-9;
const snap = (n: number, step: number) => {
  const digits = (String(step).split(".")[1] ?? "").length;
  return Number((n * step).toFixed(digits));
};

export function sliderStart(value: number | null, min: number, max: number, step: number, atLeast = false): { v: number; any: boolean } {
  if (atLeast) {
    if (value === null || value < min) return { v: min, any: true };
    return { v: Math.min(max, snap(Math.floor(value / step + EPS), step)), any: false };
  }
  if (value === null || value > max) return { v: max, any: true };
  return { v: Math.max(min, snap(Math.ceil(value / step - EPS), step)), any: false };
}
