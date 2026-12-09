// 리포트 AI 해설. 리포트 스냅숏(코드가 계산한 값)을 읽고 해설만 쓴다. 툴 없이 한 번만 부른다
import type OpenAI from "openai";
import type { ReportPayload } from "@/lib/report/assemble";
import { LLM_MODEL } from "./orchestrator";

const PROMPT = `당신은 부동산 초보의 내 집 마련 리포트에 해설을 붙이는 도우미예요. [리포트]는 코드가 계산한 결과예요.
- 예산(구매 가능 금액·대출·월 상환액)과 관심 단지 비교를 3~6문장으로 정리해요.
- 숫자는 [리포트]에 있는 값만 그대로 인용해요. 새로 계산하거나 지어내지 않아요.
- 단지별 위험(risks: 예산 초과, 거래 적음, 최근 거래 없음, 정비구역 안 등)이 있으면 짚어요.
- 어느 단지를 사라고 정하지 않아요. 계약 전에 더 확인할 점으로 마무리해요.
- 해요체 평문으로만 답해요. 제목·목록·코드 블록 없이.`;

// LLM에 보내는 것: 계산 결과만. 선호 이유(region_reason)와 TIP 본문은 보내지 않는다(원칙 9, 2단계 정의)
export function narrativeInput(p: ReportPayload) {
  const { region_reason: _, ...conditions } = p.conditions ?? { region_reason: null };
  return {
    budget: p.budget.data,
    region_budgets: p.region_budgets?.map((g) => ({ region_names: g.region_names, budget: g.budget.data })),
    conditions: p.conditions ? conditions : null,
    favorites: p.favorites.map((f) => f.name),
    compare: p.compare?.data ?? null,
    as_of: p.as_of,
  };
}

export async function writeNarrative(p: { client: Pick<OpenAI, "chat">; payload: ReportPayload }): Promise<string | null> {
  const res = await p.client.chat.completions.create({
    model: LLM_MODEL,
    messages: [
      { role: "system", content: PROMPT },
      { role: "user", content: `[리포트]\n${JSON.stringify(narrativeInput(p.payload))}` },
    ],
  });
  const text = res.choices[0]?.message?.content?.trim();
  return text ? text.slice(0, 3000) : null;
}
