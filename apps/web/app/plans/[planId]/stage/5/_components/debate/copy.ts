// 토론 화면 문구(스펙 8·10장, Figma 09 Stage5 Redesign)와 지표 값 표기. 화면의 숫자는 모두 여기서 코드가 만든다
import { rankSlice, type Claim, type ClaimCheck, type DebateValues, type ExpertId, type Label, type MetricKey } from "@/lib/calc/debate";
import { formatWon } from "../../../../_components/format";

export const LEGEND = { ok: "데이터로 확인한 주장", bad: "데이터와 다른 주장", okNote: "실제 값", badNote: "점수에서 빼요" };
export const rebuttalHeadline = (from: string, to: string) => `${from} 전문가가 ${to} 전문가의 선택에 반박했어요`;
export const ERROR_COPY = {
  need_two_or_more: { title: "비교하려면 관심 단지가 2곳 이상 필요해요", body: "4단계 후보 목록에서 ☆를 눌러 관심 단지를 담아 주세요. 최대 4곳까지 토론할 수 있어요.", cta: "관심 단지 고르러 가기" },
  debate_limited: { body: "오늘 토론 3번을 모두 썼어요. 내일 다시 할 수 있고, 마지막 결과는 지금도 볼 수 있어요.", cta: "마지막 결과 보기" },
  llm_quota: { body: "지금 AI 사용량이 많아서 토론을 마치지 못했어요. 먼저 끝난 전문가의 의견은 남겨 뒀어요.", cta: "남은 전문가만 다시 부르기", note: "다시 불러도 오늘 횟수는 줄지 않아요." },
  llm_unavailable: { body: "AI 응답을 받지 못했어요. 잠시 뒤 다시 시도해 주세요.", cta: "다시 시도" },
} as const;
export const allWrongCopy = (expert: string, weight: number) => `${expert} 전문가의 주장이 모두 데이터와 달라서, 이번에는 ${expert} 전문가 점수 ${weight}점을 뺐어요.`;
export const remainingCopy = (n: number) => (n > 0 ? `오늘 ${n}번 더 할 수 있어요. 조건이 같으면 저장된 결과를 보여 드려요.` : "오늘 토론 횟수를 모두 썼어요. 조건이 같으면 저장된 결과를 보여 드려요.");
export const WEIGHT_SOURCE: Record<ExpertId, string> = {
  transit: "2단계 대중교통 이용 여부", budget: "모든 계획에 보통", school: "2단계 학교 중요도",
  living: "2단계 편의시설 중요도", invest: "1단계 구매 목적 · 정비사업 관심",
};
export const STEPS = ["① 전문가마다 1순위를 하나씩 골라요. 반박을 들어도 바꾸지 않아요.", "② 다른 전문가의 선택을 자기 분야 데이터로 반박해요", "③ 주장을 실제 데이터와 맞춰 보고, 틀린 주장은 빼고 점수를 매겨요"];
// AI 상담은 토론 결과를 모른다: "1위 단지"처럼 쓰면 후보 검색 1위로 읽는다. 질문에 단지 이름을 넣어 보낸다
export function askChips(names: string[], winner: string, budgetPick: string | null): string[] {
  const among = `(비교 단지: ${names.join(", ")})`;
  return [
    `${winner}의 아쉬운 점을 더 알려 주세요 ${among}`,
    budgetPick ? `예산 전문가가 왜 ${budgetPick}을(를) 골랐나요? ${among}` : `예산 기준으로는 어느 단지가 나은가요? ${among}`,
    `조건을 바꾸면 순위가 어떻게 달라지나요? ${among}`,
  ];
}

const pct = (v: number) => `${Math.abs(Math.round(v * 100))}%`;
const dist = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)}km` : `${Math.round(m)}m`);

export function formatMetric(m: MetricKey, v: number | null | undefined): string {
  if (v === null || v === undefined) return "데이터 없음";
  switch (m) {
    case "nearest_station_m": case "nearest_elementary_m": case "nearest_park_m": return dist(v);
    case "station_daily_riders": return v >= 10_000 ? `${(v / 10_000).toFixed(1)}만 명` : `${v.toLocaleString("ko-KR")}명`;
    case "station_lines": return `${v}개`;
    case "over_budget": return v ? "대출 가능액 초과" : "예산 안";
    case "monthly_payment": case "total_needed": return formatWon(v);
    case "vs_neighborhood": return v === 0 ? "비슷해요" : `${pct(v)} ${v < 0 ? "낮아요" : "높아요"}`;
    case "parking_per_household": return `${v.toFixed(2)}대`;
    case "quadrant": return v ? "2사분면" : "2사분면 아님";
    case "floor_area_ratio": return `${Math.round(v)}%`;
    case "age_years": return `${v}년`;
    case "land_share_m2": return `${v.toFixed(1)}㎡`;
    case "redevelopment": return v ? "정비구역" : "해당 없음";
    default: return `${v.toLocaleString("ko-KR")}곳`; // 정류장·학원·상가 유형 수
  }
}

const REASON: Partial<Record<Exclude<ClaimCheck, { ok: true }>["reason"], string>> = {
  no_data: "데이터가 없어요", metric_not_allowed: "이 분야 지표가 아니에요", unknown_complex: "비교한 단지가 아니에요",
  has_number: "문장 규칙을 어겼어요", banned_word: "문장 규칙을 어겼어요",
};

// 가장 나은 값(동점은 모두). 모든 단지 값이 같으면 아무도 표시하지 않는다
export function isBest(values: DebateValues, labels: Label[], m: MetricKey, l: Label): boolean {
  const r = rankSlice(values, labels, m);
  return !!r && r.rank[l] === 1 && Object.values(r.rank).some((v) => v !== 1);
}

// 근거 옆 값 칩: ✓면 그 단지 실제 값, 순위가 틀리면 실제로 가장 나은 단지와 값
export function claimChip(c: Claim & { check: ClaimCheck }, values: DebateValues, labels: Label[]): string {
  const m = c.metric as MetricKey;
  if (c.check.ok) return `✓ ${formatMetric(m, values[c.complex as Label]?.[m])}`;
  if (c.check.reason !== "rank_mismatch") return `✗ ${REASON[c.check.reason]}`;
  const best = labels.find((l) => isBest(values, labels, m, l));
  return best ? `✗ 가장 나은 곳은 ${best}예요(${formatMetric(m, values[best]?.[m])})` : "✗ 데이터와 달라요";
}
