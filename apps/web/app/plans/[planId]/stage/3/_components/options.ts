// 3단계 버튼 값. 예전에 숫자로 저장한 값은 그 값 이하 중 가장 큰 버튼(더 느슨한 쪽)으로 켠다:
// 그대로 저장해도 후보가 줄지 않게. 맞는 버튼이 없으면 상관없음(null)
export function looserOption(value: number | null | undefined, options: number[]): number | null {
  if (value == null) return null;
  const ok = options.filter((o) => o <= value);
  return ok.length ? Math.max(...ok) : null;
}

// "n 이하" 슬라이더의 처음 위치. 예전 값은 step으로 올리고, 범위를 넘으면 상관없음(조건이 좁아지지 않게)
export function sliderStart(value: number | null, min: number, max: number, step: number): { v: number; any: boolean } {
  if (value === null || value > max) return { v: max, any: true };
  return { v: Math.max(min, Math.ceil(value / step) * step), any: false };
}

// 연식 n년 이하 = 준공 연도 올해−n 이후. 40년 넘은 단지만 고르는 버튼은 두지 않는다(상관없음으로 갈음, 2026-12-02)
export const ageOptions = (thisYear: number): [string, string][] =>
  [["", "상관없음"], ...[10, 20, 30, 40].map((n): [string, string] => [String(thisYear - n), `${n}년 이하`])];

export const HOUSEHOLD_OPTIONS: [string, string][] = [
  ["", "상관없음"], ["100", "100세대"], ["200", "200세대"], ["300", "300세대"], ["400", "400세대"], ["500", "500세대+"],
];
