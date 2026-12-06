// AI 전문가 토론 라운드: 1라운드(5명 동시) → 검증 → 반박(5명 동시) → 반박 검증 → 집계·다시 계산 → 요약(1회). 스펙 3·6·7장
// 숫자·판정은 lib/calc/debate가 만들고, 모델 문장은 숫자·금지어가 있으면 버린다
import OpenAI from "openai";
import { z } from "zod";
import {
  alternatives, cleanSentence, EXPERTS, METRICS, tally, tradeoffs, verifyClaim,
  type ClaimCheck, type ExpertId, type ExpertOutcome, type Label, type MetricKey, type TallyResult as Tally,
} from "@/lib/calc/debate";
import { LLM_MODEL } from "../orchestrator";
import { sliceFor, type DebateInput } from "./input";
import { PANEL, rebuttalPrompt, roundOnePrompt, SUMMARY_PROMPT, systemPrompt, type Alias } from "./panel";

const ClaimSchema = z.object({ complex: z.string().max(4), metric: z.string().max(40), direction: z.string().max(10), says: z.string().max(80).catch("") });
export const RoundOne = z.object({
  pick: z.enum(["A", "B", "C", "D"]), say: z.string().max(120).catch(""),
  claims: z.array(ClaimSchema).min(1).max(3), concede: z.string().max(120).catch(""),
});
export const Rebuttal = z.object({
  target: z.enum(["P", "Q", "R", "S"]).nullable(), complex: z.string().max(4).optional(), metric: z.string().max(40).optional(),
  direction: z.string().max(10).optional(), says: z.string().max(80).optional(),
});

export type ExpertResult = ExpertOutcome & { say: string; concede: string; failed?: boolean };
export interface RebuttalResult { targetExpert: ExpertId; complex: string; metric: string; direction: string; says: string; check: ClaimCheck }
export type TallyResult = Tally & { withoutBudget: Label; boosts: { expert: ExpertId; winner: Label }[]; tradeoffs: MetricKey[] };
export type DebateEvent =
  | { type: "pick"; expert: ExpertId; outcome: ExpertResult }
  | { type: "rebuttal"; expert: ExpertId; rebuttal: RebuttalResult | null }
  | { type: "tally"; tally: TallyResult }
  | { type: "summary"; text: string };
export interface DebateResult {
  input: DebateInput;
  experts: Partial<Record<ExpertId, ExpertResult>>;
  rebuttals: Partial<Record<ExpertId, RebuttalResult | null>>;
  tally?: TallyResult; summary?: string;
}

export class DebateQuotaError extends Error {
  constructor(public partial: DebateResult) { super("llm_quota"); }
}

const ALIASES: Alias[] = ["P", "Q", "R", "S"];
const isQuota = (e: unknown) => e instanceof OpenAI.APIError && e.status === 429;
// 첫 { ~ 마지막 } (check.ts parseCheckReply와 같은 방식)
const parseJson = (text: string): unknown => {
  const s = text.indexOf("{"), e = text.lastIndexOf("}");
  if (s < 0 || e <= s) return null;
  try { return JSON.parse(text.slice(s, e + 1)); } catch { return null; }
};
const shuffle = <T,>(xs: T[]) => xs.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
const FAILED = (expert: ExpertId): ExpertResult => ({ expert, pick: null, claims: [], say: "", concede: "", failed: true });

function roundOneResult(expert: ExpertId, text: string, input: DebateInput): ExpertResult {
  const r = RoundOne.safeParse(parseJson(text));
  if (!r.success || !input.labels.includes(r.data.pick)) return FAILED(expert);
  return {
    expert, pick: r.data.pick, say: cleanSentence(r.data.say), concede: cleanSentence(r.data.concede),
    claims: r.data.claims.map((c) => ({ ...c, says: cleanSentence(c.says), check: verifyClaim(expert, c, input.values, input.labels) })),
  };
}

export async function runDebate(p: {
  client: Pick<OpenAI, "chat">; input: DebateInput; resume?: DebateResult; onEvent: (e: DebateEvent) => void;
}): Promise<DebateResult> {
  const { client, input, onEvent } = p;
  const result: DebateResult = { input, experts: { ...p.resume?.experts }, rebuttals: { ...p.resume?.rebuttals } };
  const ask = async (messages: OpenAI.Chat.ChatCompletionMessageParam[]) =>
    (await client.chat.completions.create({ model: LLM_MODEL, messages })).choices[0]?.message?.content ?? "";
  const r1Messages = (e: ExpertId): OpenAI.Chat.ChatCompletionMessageParam[] =>
    [{ role: "system", content: systemPrompt(e) }, { role: "user", content: roundOnePrompt(sliceFor(e, input)) }];
  const quota = (settled: PromiseSettledResult<unknown>[]) => settled.some((s) => s.status === "rejected" && isQuota(s.reason));

  // 이어 하기면 끝난 전문가 결과를 먼저 다시 보낸다
  for (const e of EXPERTS) { const o = result.experts[e]; if (o) onEvent({ type: "pick", expert: e, outcome: o }); }

  // ② 1라운드: 끝난 전문가부터 화면에 보낸다. 429가 아닌 실패는 그 전문가만 "의견을 받지 못했어요"
  const todo = EXPERTS.filter((e) => !result.experts[e]);
  const settled = await Promise.allSettled(todo.map(async (e) => {
    try {
      const o = roundOneResult(e, await ask(r1Messages(e)), input);
      result.experts[e] = o;
      onEvent({ type: "pick", expert: e, outcome: o });
    } catch (err) {
      if (isQuota(err)) throw err;
      result.experts[e] = FAILED(e);
      onEvent({ type: "pick", expert: e, outcome: FAILED(e) });
    }
  }));
  if (quota(settled)) throw new DebateQuotaError(result);

  // ④ 반박: 다른 전문가 1순위를 익명으로 받는다. 모두 같은 단지면 부르지 않는다
  for (const e of EXPERTS) { if (e in result.rebuttals) onEvent({ type: "rebuttal", expert: e, rebuttal: result.rebuttals[e] ?? null }); }
  const settled2 = await Promise.allSettled(EXPERTS.filter((e) => !(e in result.rebuttals)).map(async (e) => {
    const mine = result.experts[e]!;
    const others = shuffle(EXPERTS.filter((o) => o !== e && result.experts[o]?.pick)).map((o, i) => {
      const x = result.experts[o]!;
      const claim = x.claims.find((c) => c.complex === x.pick && c.check.ok)?.says ?? "";
      return { alias: ALIASES[i], expert: o, pick: x.pick!, claim };
    });
    let rebuttal: RebuttalResult | null = null;
    if (mine.pick && others.some((o) => o.pick !== mine.pick)) {
      try {
        const text = await ask([...r1Messages(e), { role: "assistant", content: JSON.stringify({ pick: mine.pick, claims: mine.claims.map((c) => ({ complex: c.complex, metric: c.metric, direction: c.direction, says: c.says })) }) },
          { role: "user", content: rebuttalPrompt(others.map(({ alias, pick, claim }) => ({ alias, pick, claim }))) }]);
        const r = Rebuttal.safeParse(parseJson(text));
        const target = r.success && r.data.target ? others.find((o) => o.alias === r.data.target) : undefined;
        // 반박은 상대의 1순위 단지에 대한 것만 받는다. 다른 단지 값이면 화면에서 상대 단지의 약점으로 읽힌다
        if (r.success && target && r.data.complex === target.pick && r.data.metric && r.data.direction) {
          const claim = { complex: r.data.complex, metric: r.data.metric, direction: r.data.direction, says: r.data.says ?? "" };
          rebuttal = { targetExpert: target.expert, ...claim, says: cleanSentence(claim.says), check: verifyClaim(e, claim, input.values, input.labels) };
        }
      } catch (err) {
        if (isQuota(err)) throw err;
      }
    }
    result.rebuttals[e] = rebuttal;
    onEvent({ type: "rebuttal", expert: e, rebuttal });
  }));
  if (quota(settled2)) throw new DebateQuotaError(result);

  // ⑥·⑦ 집계와 다시 계산(코드)
  const outcomes = EXPERTS.map((e) => result.experts[e]!);
  const t = tally(outcomes, input.weights, input.fitScore, input.labels);
  const tallyResult: TallyResult = { ...t, ...alternatives(outcomes, input.weights, input.fitScore, input.labels), tradeoffs: tradeoffs(t.ranking[0], input.values, input.labels) };
  result.tally = tallyResult;
  onEvent({ type: "tally", tally: tallyResult });

  // ⑧ 요약 1회. 숫자·금지어가 있거나 실패(429 포함)하면 템플릿 문장
  const winner = t.ranking[0];
  const weak = tallyResult.tradeoffs.map((m) => METRICS[m].label).join("·");
  // 지표 이름 받침과 상관없게 "~에서는"으로 쓴다
  const template = `내 우선순위로 보면 ${winner}가 앞서요. 다만 ${weak ? `${weak}에서는 비교한 단지 중 가장 아쉬워요` : "데이터로 보이지 않는 부분은 직접 확인해 보세요"}.`;
  const facts = [
    `점수 순위: ${t.ranking.join(" > ")}`,
    ...input.labels.map((l) => `${l}를 1순위로 고르고 근거가 확인된 전문가: ${t.breakdown[l].map((e) => PANEL[e].name).join(", ") || "없음"}`),
    `예산을 빼고 보면 1위: ${tallyResult.withoutBudget}`,
    `1위 ${winner}의 아쉬운 점: ${weak || "없음"}`, // 단지를 밝힌다: "1위"만 쓰면 바로 위 '예산을 빼고 보면 1위' 단지의 약점으로 읽었다
    ...outcomes.flatMap((o) => o.claims.filter((c) => c.check.ok && c.says).map((c) => `${PANEL[o.expert].name} 전문가 확인된 주장(${c.complex}): ${c.says}`)),
  ].join("\n");
  let summary = "";
  try {
    summary = cleanSentence((await ask([{ role: "system", content: SUMMARY_PROMPT }, { role: "user", content: facts }])).trim());
  } catch { /* 템플릿으로 */ }
  result.summary = summary.startsWith("내 우선순위로 보면") ? summary : template;
  onEvent({ type: "summary", text: result.summary });
  return result;
}
