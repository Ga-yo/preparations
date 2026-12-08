import { expect, test } from "vitest";
import { readStage3 } from "./readStage3";

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const parking = (o: Record<string, string>) => readStage3(form(o), null).conds.filter((c) => c.text.startsWith("세대당 주차"));

test("주차: 체크 안 하면 칸에 숫자가 있어도 세지 않는다", () => {
  expect(parking({ parking_per_household_min: "1.2" })).toEqual([]);
});
test("주차: 체크만 하면 1대 이상 선호, 숫자를 넣으면 필수", () => {
  expect(parking({ parking_required: "on" })).toEqual([{ text: "세대당 주차 1대 이상", priority: "prefer" }]);
  expect(parking({ parking_required: "on", parking_per_household_min: "1.2" })).toEqual([{ text: "세대당 주차 1.2대 이상", priority: "must" }]);
});
