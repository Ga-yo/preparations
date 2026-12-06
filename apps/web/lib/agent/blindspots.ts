// 4단계를 열 때 AI가 사실(facts)과 입력 상태를 보고 사용자가 놓쳤을 점을 골라 말한다. 툴 없이 한 번만 부른다.
// 숫자는 facts에 있는 값만 쓸 수 있다: 다른 숫자가 들어간 항목은 버린다(원칙 1)
import type OpenAI from "openai";
import { z } from "zod";
import type { BlindspotFacts } from "@/lib/calc/blindspots";
import { LLM_MODEL } from "./orchestrator";

export type Blindspot = { title: string; body: string; stage: 1 | 2 | 3 | null };

const PROMPT = `당신은 집을 처음 사는 사람 곁의 조언자입니다. 사용자의 입력 상태와 후보 단지 사실(facts)을 보고, 사용자가 미처 생각하지 못했을 점을 0~2개 고르세요. 뻔하거나 이미 입력에서 고려한 점은 고르지 마세요. 짚을 것이 없으면 빈 배열이 정답입니다.
facts 뜻: min_area_m2는 household_size 가구의 법정 최소 주거면적(최저주거기준), area_min·area_max는 사용자가 정한 희망 전용면적, candidates는 필수 조건을 통과한 후보 수, priced는 그중 시세와 예산을 둘 다 아는 후보 수, over_budget은 시세가 최대 예산을 넘는 후보 수, older_than_old_years는 준공 old_years년 이상 후보 수, thin_trades는 최근 months개월 거래가 thin_max_deals건 이하인 후보 수, semi_industrial은 준공업지역 후보 수.
- facts의 키 이름(household_size, min_area_m2 같은 영어 변수명)은 글에 절대 쓰지 말고 뜻으로 풀어 쓰세요(예: "4인 가구", "최소 43㎡").
- 숫자는 facts의 값을 그대로만 쓰세요. 비율·차이·합계를 직접 계산하지 마세요(예: "절반", "더 많아요"처럼 말로만).
- 면적을 말할 때는 최저주거기준이라는 법정 최소라고 밝히세요.
- title은 15자 안팎 질문형(예: "혹시 면적이 좁진 않을까요?"), body는 '~해요' 말투 1~2문장입니다.
- stage는 그 점을 고칠 단계(1 예산, 2 지역·면적, 3 주택 조건), 고칠 것이 없으면 null.
- 아래 JSON 하나만, 코드 블록 없이 답하세요.
{"items": [{"title": "...", "body": "...", "stage": 2}]}`;

const Reply = z.object({
  items: z.array(z.object({
    title: z.string().trim().min(1).max(40), body: z.string().trim().min(1).max(200),
    stage: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().catch(null),
  })).max(2),
});

// 글 속 숫자가 모두 facts 값인지 본다. "1,234"·"43㎡"처럼 붙은 숫자도 읽는다
export function onlyFactNumbers(text: string, facts: BlindspotFacts): boolean {
  const allowed = new Set(Object.values(facts).filter((v): v is number => typeof v === "number"));
  return (text.match(/\d[\d,]*(\.\d+)?/g) ?? []).every((n) => allowed.has(Number(n.replace(/,/g, ""))));
}

// AI가 facts의 키 이름(영어 변수명)을 그대로 글에 넣으면 사용자에게 변수명이 보인다. 그런 항목은 버린다
export function noKeyNames(text: string, facts: BlindspotFacts): boolean {
  return !/[a-z]+_[a-z0-9_]+/i.test(text) && !Object.keys(facts).some((k) => text.includes(k));
}

// 화면에 보여도 되는 항목인지: facts 밖 숫자도, 변수명도 없어야 한다. 캐시에서 꺼낸 예전 항목에도 쓴다
export const isShowable = (b: Blindspot, facts: BlindspotFacts) =>
  onlyFactNumbers(`${b.title} ${b.body}`, facts) && noKeyNames(`${b.title} ${b.body}`, facts);

export function parseBlindspots(text: string, facts: BlindspotFacts): Blindspot[] {
  const s = text.indexOf("{"), e = text.lastIndexOf("}");
  if (s < 0 || e <= s) return [];
  try {
    const r = Reply.safeParse(JSON.parse(text.slice(s, e + 1)));
    if (!r.success) return [];
    return r.data.items.filter((b) => isShowable(b, facts));
  } catch { return []; }
}

export async function pickBlindspots(p: {
  client: Pick<OpenAI, "chat">; facts: BlindspotFacts; situation: Record<string, unknown>;
}): Promise<Blindspot[]> {
  const res = await p.client.chat.completions.create({
    model: LLM_MODEL,
    messages: [
      { role: "system", content: PROMPT },
      { role: "user", content: `입력 상태: ${JSON.stringify(p.situation)}\nfacts: ${JSON.stringify(p.facts)}` },
    ],
  });
  return parseBlindspots(res.choices[0]?.message?.content ?? "", p.facts);
}
