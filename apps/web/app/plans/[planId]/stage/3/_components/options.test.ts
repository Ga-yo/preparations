import { expect, test } from "vitest";
import { sliderStart } from "./options";

test("sliderStart: 예전 '이하' 값은 올림, 범위를 넘으면 상관없음(저장해도 조건이 좁아지지 않는다)", () => {
  expect(sliderStart(null, 0, 2000, 100)).toEqual({ v: 2000, any: true });
  expect(sliderStart(750, 0, 2000, 100)).toEqual({ v: 800, any: false });
  expect(sliderStart(700, 0, 2000, 100)).toEqual({ v: 700, any: false });
  expect(sliderStart(3000, 0, 2000, 100)).toEqual({ v: 2000, any: true });
  expect(sliderStart(0, 0, 2000, 100)).toEqual({ v: 0, any: false });
});

test("sliderStart(atLeast): 예전 '이상' 값은 내림, 최소보다 작으면 상관없음, 최대를 넘으면 최대", () => {
  expect(sliderStart(null, 100, 1000, 100, true)).toEqual({ v: 100, any: true });
  expect(sliderStart(250, 100, 1000, 100, true)).toEqual({ v: 200, any: false });
  expect(sliderStart(50, 100, 1000, 100, true)).toEqual({ v: 100, any: true });
  expect(sliderStart(3000, 100, 1000, 100, true)).toEqual({ v: 1000, any: false });
});
