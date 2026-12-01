import { describe, expect, it } from "vitest";
import { groupByQuadrant } from "@/lib/calc/quadrant";
import { plotX, plotY } from "../../../_components/InvestMap";

describe("plotX / plotY", () => {
  it("500% 넘는 용적률은 상한에 붙인다", () => expect(plotX(600, 1000)).toBe(plotX(500, 1000)));
  it("여백 없이 비율로 그린다", () => { expect(plotX(200, 1000)).toBe(400); expect(plotX(0, 1000)).toBe(0); });
  it("연식은 위로 갈수록 크다", () => { expect(plotY(0, 35, 350)).toBe(350); expect(plotY(35, 35, 350)).toBe(0); expect(plotY(50, 35, 350)).toBe(0); });
});

describe("groupByQuadrant", () => {
  it("2,3,1,4,준공업,데이터 없음 순이고 빈 묶음은 뺀다", () => {
    const x = (id: number, quadrant: 1 | 2 | 3 | 4 | null, semi = false) => ({ id, quadrant, semi });
    const g = groupByQuadrant([x(1, 4), x(2, null), x(3, null, true), x(4, 2), x(5, 1), x(6, 2)]);
    expect(g.map((y) => y.key)).toEqual([2, 1, 4, "semi", "none"]);
    expect(g[0].items.map((y) => y.id)).toEqual([4, 6]);
  });
});
