import { describe, expect, it } from "vitest";
import type { BlindspotFacts } from "@/lib/calc/blindspots";
import { noKeyNames, onlyFactNumbers, parseBlindspots } from "./blindspots";

const facts: BlindspotFacts = {
  household_size: 4, min_area_m2: 43, area_min: null, area_max: 40, redevelopment_interest: false,
  candidates: 1200, priced: 1000, over_budget: 800, old_years: 30, older_than_old_years: 12,
  months: 12, thin_max_deals: 2, thin_trades: 5, semi_industrial: 3,
};

describe("onlyFactNumbers", () => {
  it("facts에 있는 숫자는 단위·쉼표가 붙어도 통과", () => {
    expect(onlyFactNumbers("4인 가구 최소 43㎡인데 상한이 40㎡예요. 후보 1,200곳", facts)).toBe(true);
  });
  it("AI가 계산한 숫자(비율 등)가 있으면 막는다", () => {
    expect(onlyFactNumbers("후보의 80%가 예산을 넘어요", facts)).toBe(false);
  });
});

describe("noKeyNames", () => {
  it("facts 키 이름(영어 변수명)이 글에 있으면 막는다", () => {
    expect(noKeyNames("희망 면적이 household_size 가구의 법정 최소인 min_area_m2 m²보다 작아요.", facts)).toBe(false);
    expect(noKeyNames("4인 가구 법정 최소 43㎡보다 작아요.", facts)).toBe(true);
  });
});

describe("parseBlindspots", () => {
  it("코드 블록·앞말이 있어도 읽고, facts 밖 숫자가 든 항목만 버린다", () => {
    const text = '네\n```json\n{"items":[{"title":"면적이 좁진 않을까요?","body":"4인 가구 법정 최소는 43㎡예요.","stage":2},{"title":"예산","body":"67%가 넘어요","stage":1}]}\n```';
    expect(parseBlindspots(text, facts)).toEqual([{ title: "면적이 좁진 않을까요?", body: "4인 가구 법정 최소는 43㎡예요.", stage: 2 }]);
  });
  it("모르는 stage는 null, 깨진 JSON은 빈 배열", () => {
    expect(parseBlindspots('{"items":[{"title":"t","body":"b","stage":5}]}', facts)).toEqual([{ title: "t", body: "b", stage: null }]);
    expect(parseBlindspots("{oops", facts)).toEqual([]);
  });
});
