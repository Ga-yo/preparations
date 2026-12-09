import { expect, test } from "vitest";
import { readStage3 } from "./readStage3";

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const parking = (o: Record<string, string>) => readStage3(form(o), null).conds.filter((c) => c.text.startsWith("세대당 주차"));

test("주차: 슬라이더 값이 있으면 필수 조건, 상관없음(값 없음)이면 세지 않는다", () => {
  expect(parking({ parking_per_household_min: "1.2" })).toEqual([{ text: "세대당 주차 1.2대 이상", priority: "must" }]);
  expect(parking({})).toEqual([]);
});
