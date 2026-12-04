// 전문가 패널 설정과 프롬프트(스펙 4장 표, 6장 원문). 같은 모델을 5번 부르고 역할 블록과 데이터 조각만 바꾼다
import { METRICS, METRIC_KEYS, type ExpertId } from "@/lib/calc/debate";
import type { sliceFor } from "./input";

export type Slice = ReturnType<typeof sliceFor>;
export type Alias = "P" | "Q" | "R" | "S";

export const PANEL: Record<ExpertId, { name: string; view: string; order: string; dont: string }> = {
  transit: {
    name: "교통", view: "매일 타는 대중교통이 편하고 활발한 역인가",
    order: "역 하루 승하차↑ → 역 거리↓ → 환승 노선 수↑ → 500m 버스 정류장↑", dont: "통근 시간을 근거로 쓰기(누구나 아는 값)",
  },
  budget: {
    name: "예산", view: "싼 곳보다 매달 감당할 수 있는 곳",
    order: "예산·대출 가능액 초과(위험) → 월 상환액↓ → 총 필요 금액↓ → 동네 시세 대비↓", dont: "시세 흐름을 근거로 쓰기. 모두 예산 안이면 아쉬운 점에 인정",
  },
  school: {
    name: "교육", view: "아이가 걸어서 다니기 좋은가",
    order: "초등학교 거리↓ → 500m 입시·교과학원↑", dont: "학교 수준·학군·통학로 안전",
  },
  living: {
    name: "생활", view: "걸어서 일상이 해결되는가",
    order: "500m 시설 유형별 수↑(식료품·편의·의료·외식·생활서비스) → 공원 거리↓ → 세대당 주차↑", dont: "상권 분위기 같은 인상 평가",
  },
  invest: {
    name: "투자", view: "재건축 투자 관점에서 여유가 있는가",
    order: "투자 사분면(2사분면 저용적/노후가 가장 유리) → 용적률↓ → 연식↑(재건축 연한 30년에 가까울수록) → 대지지분↑ → 정비구역(서울만)",
    dont: "수익률·시세 전망, 재건축 가능성 단정(연식·용적률만으로 확정 아님). 준공업지역 단지에는 \"용적률 여유\" 주장 금지(기준이 다름)",
  },
};

// 스펙 6장 공통 규칙 원문. {분야}만 바꾼다
export const COMMON_RULES = `당신은 아파트 단지 비교 토론에 나온 {분야} 전문가예요. 사용자가 고른 관심 단지 중 당신 분야에서 가장 나은 한 곳을 1순위로 고르고 근거를 대요.
규칙
1. [데이터]에 있는 지표만 근거로 써요. 없는 것(학군 수준, 개발 호재, 단지 안 시설, 앞으로의 시세)은 말하지 않아요. missing에 있는 값으로는 주장하지 않아요.
2. 숫자를 쓰지 않아요. 값은 화면이 데이터로 보여 줘요. "가장 가까워요", "가장 적어요"처럼 순위로만 말해요.
3. 단지는 A, B, C, D로만 불러요.
4. 사라, 사지 마라 같은 구매 권유를 하지 않아요.
5. 해요체로, 한 문장은 40자 안으로 써요.
6. JSON 하나만, 코드 블록 없이 답해요.`;

export function systemPrompt(expert: ExpertId): string {
  const p = PANEL[expert];
  const keys = METRIC_KEYS.filter((k) => METRICS[k].expert === expert).join(", ");
  return `${COMMON_RULES.replace("{분야}", p.name)}

역할
- 분야: ${p.name}
- 관점: ${p.view}
- 보는 지표(순서): ${p.order}
- 하지 말 것: ${p.dont}
- 허용 지표 키: ${keys}`;
}

// 스펙 6장 1라운드 출력 원문
const ROUND_ONE_FORMAT = `{"pick":"A",
 "say":"한마디. 숫자 없이 60자 안",
 "claims":[{"complex":"A","metric":"<허용 지표 키>","direction":"best|worst","says":"30자 안"}],
 "concede":"내 1순위의 아쉬운 점 한 줄, 숫자 없이"}
- claims는 1~3개. 그중 하나 이상은 1순위 단지의 \`best\` 주장이어야 한다.`;

export const roundOnePrompt = (slice: Slice): string => `[데이터]
${JSON.stringify(slice)}

[출력 형식]
${ROUND_ONE_FORMAT}`;

// 스펙 6장 반박 라운드 원문. 다른 전문가는 익명 라벨로만 보여 준다
export const rebuttalPrompt = (others: { alias: Alias; pick: string; claim: string }[]): string => `다른 전문가들의 1순위예요(누구인지는 가려요).
${others.map((o) => `- 전문가 ${o.alias}: 1순위 ${o.pick}, 확인된 근거: "${o.claim}"`).join("\n")}
당신 1순위와 다른 단지를 고른 전문가 한 명을 골라, 그 전문가의 1순위 단지를 당신 분야 지표로 반박해요. complex는 그 1순위 단지여야 해요.
{"target":"P","complex":"<P의 1순위 단지>","metric":"<내 허용 지표 키>","direction":"worst|not_best","says":"'그런데'로 시작, 숫자 없이 40자 안"}
모두 당신과 같은 단지를 골랐으면 {"target":null}`;

// 스펙 6장 요약 원문
export const SUMMARY_PROMPT = `아래는 데이터로 확인된 주장과 코드가 매긴 점수예요. 3~5문장으로 정리해요.
- 숫자를 쓰지 않아요. 1위, 아쉬운 점, '예산을 빼고 보면' 결과가 다르면 그것도 말해요.
- 사라고 권하지 않아요. "내 우선순위로 보면"으로 시작해요.`;
