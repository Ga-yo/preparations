import { expect, test } from "vitest";
import { ageOptions, HOUSEHOLD_OPTIONS, looserOption, sliderStart } from "./options";

test("looserOption: 예전 값은 더 느슨한 버튼(값 이하 중 가장 큰 것)으로 켜서 저장해도 후보가 줄지 않는다", () => {
  expect(looserOption(null, [1, 2])).toBeNull();
  expect(looserOption(2003, [2016, 2006, 1996, 1986])).toBe(1996); // 30년 이하
  expect(looserOption(2006, [2016, 2006, 1996, 1986])).toBe(2006);
  expect(looserOption(1980, [2016, 2006, 1996, 1986])).toBeNull(); // 40년 넘음 → 상관없음
  expect(looserOption(1000, [100, 200, 300, 400, 500])).toBe(500);
  expect(looserOption(150, [100, 200])).toBe(100);
  expect(looserOption(50, [100, 200])).toBeNull();
});

test("sliderStart: 예전 '이하' 값은 올림, 범위를 넘으면 상관없음(저장해도 조건이 좁아지지 않는다)", () => {
  expect(sliderStart(null, 0, 2000, 100)).toEqual({ v: 2000, any: true });
  expect(sliderStart(750, 0, 2000, 100)).toEqual({ v: 800, any: false });
  expect(sliderStart(700, 0, 2000, 100)).toEqual({ v: 700, any: false });
  expect(sliderStart(3000, 0, 2000, 100)).toEqual({ v: 2000, any: true });
  expect(sliderStart(0, 0, 2000, 100)).toEqual({ v: 0, any: false });
});

test("ageOptions: 상관없음 + 10·20·30·40년 이하를 올해 기준 연도로", () => {
  expect(ageOptions(2026)).toEqual([["", "상관없음"], ["2016", "10년 이하"], ["2006", "20년 이하"], ["1996", "30년 이하"], ["1986", "40년 이하"]]);
});

test("세대수 버튼: 상관없음 + 100~500+", () => {
  expect(HOUSEHOLD_OPTIONS.map(([v]) => v)).toEqual(["", "100", "200", "300", "400", "500"]);
  expect(HOUSEHOLD_OPTIONS.at(-1)?.[1]).toBe("500세대+");
});
