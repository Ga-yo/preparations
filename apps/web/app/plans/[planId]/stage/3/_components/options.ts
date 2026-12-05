// 슬라이더의 처음 위치. 예전 값은 더 느슨한 쪽으로 맞추고(저장해도 조건이 좁아지지 않게), 범위를 넘으면 상관없음
// "n 이하"(기본)는 step으로 올림, atLeast("n 이상")는 내림
export function sliderStart(value: number | null, min: number, max: number, step: number, atLeast = false): { v: number; any: boolean } {
  if (atLeast) {
    if (value === null || value < min) return { v: min, any: true };
    return { v: Math.min(max, Math.floor(value / step) * step), any: false };
  }
  if (value === null || value > max) return { v: max, any: true };
  return { v: Math.max(min, Math.ceil(value / step) * step), any: false };
}
