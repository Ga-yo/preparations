import OpenAI from "openai";
import { describe, expect, it } from "vitest";
import type { ExpertId } from "@/lib/calc/debate";
import type { DebateInput } from "./input";
import { PANEL } from "./panel";
import { DebateQuotaError, runDebate, type DebateEvent } from "./run-debate";

const INPUT: DebateInput = {
  labels: ["A", "B", "C"], ids: { A: 11, B: 12, C: 13 } as DebateInput["ids"], names: { A: "한빛", B: "푸른", C: "새솔" } as DebateInput["names"],
  values: {
    A: { nearest_station_m: 300, total_needed: 5e8, nearest_elementary_m: 400, food: 10, floor_area_ratio: 200, nearest_park_m: 900 },
    B: { nearest_station_m: 500, total_needed: 6e8, nearest_elementary_m: 200, food: 5, floor_area_ratio: 250, nearest_park_m: 100 },
    C: { nearest_station_m: 900, total_needed: 7e8, nearest_elementary_m: 600, food: 30, floor_area_ratio: 150 },
  },
  weights: { transit: 4, budget: 3, school: 3, living: 3, invest: 3 }, fitScore: { A: 80, B: 70, C: 90 }, trend: {},
  rate: { avg: 4, count: 2 }, asOf: {},
};
const ONE = (pick: string, metric: string, says = "가장 좋아요") => JSON.stringify({ pick, say: "제 1순위예요", claims: [{ complex: pick, metric, direction: "best", says }], concede: "아쉬운 점도 있어요" });
const R1: Record<ExpertId, string> = {
  transit: ONE("A", "nearest_station_m"), budget: ONE("A", "total_needed"), school: ONE("B", "nearest_elementary_m"),
  living: ONE("C", "food"), invest: ONE("C", "floor_area_ratio"),
};
const REB = JSON.stringify({ target: "P", complex: "C", metric: "nearest_station_m", direction: "worst", says: "그런데 역이 가장 멀어요" });
const expertOf = (system: string) => (Object.keys(PANEL) as ExpertId[]).find((e) => system.includes(`${PANEL[e].name} 전문가`))!;

type Msg = { role: string; content: string };
function fake(o: { r1?: Partial<Record<ExpertId, string>>; summary?: string; fail429At?: number } = {}) {
  const calls: { expert: ExpertId | "summary"; kind: string; messages: Msg[] }[] = [];
  const client = {
    chat: { completions: { create: async ({ messages }: { messages: Msg[] }) => {
      const last = messages.at(-1)!.content;
      const kind = last.includes("다른 전문가들의 1순위예요") ? "rebuttal" : last.includes("3~5문장") || messages[0].content.includes("3~5문장") ? "summary" : "r1";
      const expert = kind === "summary" ? "summary" : expertOf(messages[0].content);
      calls.push({ expert, kind, messages });
      if (o.fail429At === calls.length) throw Object.assign(Object.create(OpenAI.APIError.prototype), { status: 429 });
      const content = kind === "summary" ? (o.summary ?? "내 우선순위로 보면 A가 앞서요.") : kind === "rebuttal" ? REB : ({ ...R1, ...o.r1 })[expert as ExpertId];
      return { choices: [{ message: { content } }] };
    } } },
  } as unknown as Pick<OpenAI, "chat">;
  return { client, calls };
}

describe("runDebate", () => {
  it("이벤트 순서와 집계", async () => {
    const events: DebateEvent[] = [];
    const r = await runDebate({ client: fake().client, input: INPUT, onEvent: (e) => events.push(e) });
    const types = events.map((e) => e.type);
    expect(types.slice(0, 5)).toEqual(Array(5).fill("pick"));
    expect(types.slice(-2)).toEqual(["tally", "summary"]);
    expect(types.filter((t) => t === "rebuttal")).toHaveLength(5);
    expect(r.tally?.scores).toEqual({ A: 7, B: 3, C: 6 });
    expect(r.tally?.ranking).toEqual(["A", "C", "B"]);
    expect(r.tally?.withoutBudget).toBe("C");
    expect(r.summary).toBe("내 우선순위로 보면 A가 앞서요.");
    expect(r.experts.transit?.claims[0].check).toEqual({ ok: true });
  });
  it("깨진 JSON 전문가는 0점, 나머지는 정상", async () => {
    const r = await runDebate({ client: fake({ r1: { school: "not json" } }).client, input: INPUT, onEvent: () => {} });
    expect(r.experts.school).toMatchObject({ pick: null, failed: true });
    expect(r.tally?.scores).toEqual({ A: 7, B: 0, C: 6 });
  });
  it("비교 대상에 없는 단지·허용 안 된 지표는 ✗, 근거가 없으면 0점", async () => {
    const r = await runDebate({ client: fake({ r1: { school: ONE("E", "nearest_elementary_m"), living: ONE("C", "total_needed") } }).client, input: INPUT, onEvent: () => {} });
    expect(r.experts.school?.pick).toBeNull();
    expect(r.experts.living?.claims[0].check).toEqual({ ok: false, reason: "metric_not_allowed" });
    expect(r.tally?.scores).toEqual({ A: 7, B: 0, C: 3 });
  });
  it("숫자가 든 문장은 지우고, 요약에 숫자가 있으면 템플릿으로", async () => {
    const r = await runDebate({ client: fake({ r1: { transit: JSON.stringify({ pick: "A", say: "역까지 300m예요", claims: [{ complex: "A", metric: "nearest_station_m", direction: "best", says: "가장 가까워요" }], concede: "" }) }, summary: "A가 7점으로 1위예요" }).client, input: INPUT, onEvent: () => {} });
    expect(r.experts.transit?.say).toBe("");
    expect(r.summary).toBe("내 우선순위로 보면 A가 앞서요. 다만 공원 거리에서는 비교한 단지 중 가장 아쉬워요.");
    expect(r.summary).not.toMatch(/[0-9]/);
  });
  it("반박 프롬프트에는 실제 전문가 이름 대신 P/Q만 있다", async () => {
    const f = fake();
    await runDebate({ client: f.client, input: INPUT, onEvent: () => {} });
    const reb = f.calls.find((c) => c.kind === "rebuttal" && c.expert === "school")!;
    const text = reb.messages.at(-1)!.content;
    expect(text).toContain("전문가 P");
    for (const e of Object.values(PANEL)) expect(text).not.toContain(`${e.name} 전문가`);
    expect(text).not.toMatch(/한빛|푸른|새솔/);
  });
  // Regression: ISSUE-007 — 반박이 상대 1순위(A)가 아닌 다른 단지(C)의 값을 ✓로 보여 "A가 예산 초과"처럼 읽혔다
  // Found by /qa on 2026-12-02
  it("상대 전문가의 1순위가 아닌 단지에 대한 반박은 버린다", async () => {
    const r1 = { living: ONE("A", "food"), invest: ONE("A", "floor_area_ratio") }; // 1순위는 A·B뿐, 가짜 반박은 늘 C
    const r = await runDebate({ client: fake({ r1 }).client, input: INPUT, onEvent: () => {} });
    expect(Object.values(r.rebuttals)).toEqual(Array(5).fill(null));
  });
  it("1라운드 중 429면 끝난 전문가만 partial, resume은 남은 전문가만 부른다", async () => {
    const f = fake({ fail429At: 3 });
    const err = await runDebate({ client: f.client, input: INPUT, onEvent: () => {} }).catch((e) => e);
    expect(err).toBeInstanceOf(DebateQuotaError);
    const done = Object.keys(err.partial.experts);
    expect(done).toHaveLength(4);
    expect(done).not.toContain(f.calls[2].expert);
    const g = fake();
    const r = await runDebate({ client: g.client, input: INPUT, resume: err.partial, onEvent: () => {} });
    expect(g.calls.filter((c) => c.kind === "r1").map((c) => c.expert)).toEqual([f.calls[2].expert]);
    expect(r.tally?.scores).toEqual({ A: 7, B: 3, C: 6 });
  });
});

// Regression: ISSUE-007 — 요약 재료가 '1위의 아쉬운 점'이라고만 적어, AI가 '예산을 빼고 본 1위'(다른 단지)의 약점으로 썼던 문제
// Found by /qa on 2026-12-06
it("요약 재료의 아쉬운 점에는 1위 단지 라벨이 붙는다", async () => {
  const f = fake();
  await runDebate({ client: f.client, input: INPUT, onEvent: () => {} });
  const facts = f.calls.find((c) => c.kind === "summary")!.messages.at(-1)!.content;
  expect(facts).toContain("1위 A의 아쉬운 점:");
  expect(facts).not.toContain("1위의 아쉬운 점");
});
