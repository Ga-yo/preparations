// 3단계 버튼 값. 예전에 숫자로 저장한 값은 가장 가까운 버튼으로 켠다
export function nearestOption(value: number | null | undefined, options: number[]): number | null {
  if (value == null) return null;
  return options.reduce((best, o) => {
    const d = Math.abs(o - value), bd = Math.abs(best - value);
    return d < bd || (d === bd && o < best) ? o : best;
  });
}

// 연식 n년 이하 = 준공 연도 올해−n 이후. 40년 넘은 단지만 고르는 버튼은 두지 않는다(상관없음으로 갈음, 2026-12-02)
export const ageOptions = (thisYear: number): [string, string][] =>
  [["", "상관없음"], ...[10, 20, 30, 40].map((n): [string, string] => [String(thisYear - n), `${n}년 이하`])];

export const HOUSEHOLD_OPTIONS: [string, string][] = [
  ["", "상관없음"], ["100", "100세대 이상"], ["200", "200세대 이상"], ["300", "300세대 이상"], ["400", "400세대 이상"], ["500", "500세대+"],
];
