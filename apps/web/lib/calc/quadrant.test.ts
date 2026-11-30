import { describe, expect, it } from "vitest";
import { ageYears, classifyQuadrant, compareInvest, yAxisMax } from "./quadrant";

describe("classifyQuadrant", () => {
  it.each([
    [199.99, 30, 2], [200, 30, 2], [200.01, 30, 1], [200, 29, 3], [200.01, 29, 4], [150, 31, 2],
  ])("far %s age %s -> %s", (far, age, q) => expect(classifyQuadrant(far, age, false)).toBe(q));
  it("준공업은 사분면을 매기지 않는다", () => expect(classifyQuadrant(150, 35, true)).toBeNull());
  it("준공업 미수집(null)은 일반 단지로 본다", () => expect(classifyQuadrant(150, 35, null)).toBe(2));
  it("축 값이 없으면 null", () => {
    expect(classifyQuadrant(null, 35, false)).toBeNull();
    expect(classifyQuadrant(150, null, false)).toBeNull();
  });
});
it("ageYears", () => { expect(ageYears(1991, 2026)).toBe(35); expect(ageYears(null, 2026)).toBeNull(); });
it("yAxisMax는 30년 기준선을 항상 담는다", () => { expect(yAxisMax([8, 12])).toBe(35); expect(yAxisMax([40])).toBe(45); expect(yAxisMax([])).toBe(35); });
it("투자성 순서", () => {
  const k = (quadrant: 1 | 2 | 3 | 4 | null, far: number | null, age: number | null, semi = false) => ({ quadrant, semi, far, age });
  const sorted = [k(4, 280, 8), k(null, 350, 31, true), k(2, 189, 35), k(null, null, 20), k(3, 185, 28), k(2, 140, 40), k(1, 225, 38)].sort(compareInvest);
  expect(sorted.map((x) => x.far)).toEqual([140, 189, 185, 225, 280, 350, null]);
});
