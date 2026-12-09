import type OpenAI from "openai";
import { expect, test } from "vitest";
import type { ReportPayload } from "@/lib/report/assemble";
import { narrativeInput, writeNarrative } from "./report-narrative";

const payload = {
  version: 1, generated_on: "2026-12-06", budget: { data: { maxPrice: 6 }, as_of: {} },
  conditions: { region_names: ["서울특별시 강남구"], region_reason: "부모님 댁 근처", commute_region_name: null, area_min: 59, area_max: 85, price_max: null, redevelopment_interest: false },
  favorites: [{ complex_id: 1, name: "가단지" }], compare: null,
  checklist: [{ field_key: "checklist", title: "t", body: "긴 본문", caution: null }], as_of: { loan_rules: "2025-10-16" }, notices: [],
} as unknown as ReportPayload;

test("선호 이유와 TIP 본문은 LLM에 보내지 않는다", () => {
  const s = JSON.stringify(narrativeInput(payload));
  expect(s).not.toContain("부모님");
  expect(s).not.toContain("긴 본문");
  expect(s).toContain("가단지");
});

test("응답 문장을 그대로 해설로, 빈 응답은 null", async () => {
  const client = (content: string | null) => ({ chat: { completions: { create: async () => ({ choices: [{ message: { content } }] }) } } }) as unknown as Pick<OpenAI, "chat">;
  expect(await writeNarrative({ client: client(" 예산은 6억이에요. "), payload })).toBe("예산은 6억이에요.");
  expect(await writeNarrative({ client: client(""), payload })).toBeNull();
});
