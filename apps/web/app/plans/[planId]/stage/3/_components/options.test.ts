import { expect, test } from "vitest";
import { ageOptions, HOUSEHOLD_OPTIONS, nearestOption } from "./options";

test("nearestOption: 비면 null, 아니면 가장 가까운 값(동률이면 작은 값)", () => {
  expect(nearestOption(null, [1, 2])).toBeNull();
  expect(nearestOption(2003, [2016, 2006, 1996, 1986])).toBe(2006);
  expect(nearestOption(1000, [100, 200, 300, 400, 500])).toBe(500);
  expect(nearestOption(150, [100, 200])).toBe(100);
});

test("ageOptions: 상관없음 + 10·20·30·40년 이하를 올해 기준 연도로", () => {
  expect(ageOptions(2026)).toEqual([["", "상관없음"], ["2016", "10년 이하"], ["2006", "20년 이하"], ["1996", "30년 이하"], ["1986", "40년 이하"]]);
});

test("세대수 버튼: 상관없음 + 100~500+", () => {
  expect(HOUSEHOLD_OPTIONS.map(([v]) => v)).toEqual(["", "100", "200", "300", "400", "500"]);
  expect(HOUSEHOLD_OPTIONS.at(-1)?.[1]).toBe("500세대+");
});
