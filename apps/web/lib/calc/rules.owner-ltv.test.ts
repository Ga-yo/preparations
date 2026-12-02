// 1주택·다주택 LTV 행(supabase/migrations/20261202000100_owner_ltv_rules.sql)을 그대로 읽어 지역별로 고르는 값을 확인한다
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { selectRule } from "./rules";
import type { AreaType, BuyerType, LoanRule } from "./types";

const SQL = new URL("../../../../supabase/migrations/20261202000100_owner_ltv_rules.sql", import.meta.url);
// 행 모양: ('ltv', '<area_type>', <'prefix'|null>, '<buyer>', 'bank', <value>, 'percent', '<effective_date>',
const rows = (): LoanRule[] =>
  [...readFileSync(SQL, "utf8").matchAll(/\('ltv', '(\w+)', (?:'(\d+)'|null), '(\w+)', 'bank', (\d+), 'percent', '([\d-]+)'/g)]
    .map(([, area_type, prefix, buyer_type, value, effective_date], i) => ({
      id: i, rule_type: "ltv", area_type, region_prefix: prefix ?? null, buyer_type, lender_type: "bank",
      price_min: null, price_max: null, value: Number(value), unit: "percent", effective_date, end_date: null,
      source: "", source_url: null, note: null,
    }));
const ltv = (buyerType: BuyerType, regionCode: string | null, areaTypes: AreaType[]) =>
  selectRule(rows(), "ltv", { date: "2026-12-02", price: 900_000_000, buyerType, areaTypes, regionCode, lenderType: "bank" })?.value;

test("1주택·다주택: 규제지역(서울)과 수도권 비규제(인천·경기)는 LTV 0%", () => {
  for (const b of ["one_house", "multi_house"] as const) {
    expect(ltv(b, "1168000000", ["adjustment_target"])).toBe(0);
    expect(ltv(b, "2826000000", [])).toBe(0);
    expect(ltv(b, "4128100000", [])).toBe(0);
  }
});

test("1주택·다주택: 지방 비규제와 지역 미지정(1단계)은 LTV 60%", () => {
  for (const b of ["one_house", "multi_house"] as const) {
    expect(ltv(b, "2611000000", [])).toBe(60);
    expect(ltv(b, null, [])).toBe(60);
  }
});
