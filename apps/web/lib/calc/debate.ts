// AI 전문가 토론의 발언권·순위·주장 검증·집계·다시 계산. 순수 함수 (스펙 4·6·7장)
// 숫자·판정·순위는 전부 여기서 만든다. AI는 순위만 받은 데이터로 1순위·근거 문장만 쓴다.

export type ExpertId = "transit" | "budget" | "school" | "living" | "invest";
export type Label = "A" | "B" | "C" | "D";
export const EXPERTS: ExpertId[] = ["transit", "budget", "school", "living", "invest"];

// 선언 순서 = 스펙 4장 "보는 지표(순서)". tradeoffs가 이 순서로 고른다
export const METRICS = {
  station_daily_riders: { expert: "transit", better: "high", label: "가까운 역 하루 승하차" },
  nearest_station_m: { expert: "transit", better: "low", label: "역까지 거리" },
  station_lines: { expert: "transit", better: "high", label: "환승 노선 수" },
  bus_stops_500m: { expert: "transit", better: "high", label: "500m 버스 정류장" },
  over_budget: { expert: "budget", better: "low", label: "예산·대출 가능액 초과" }, // 초과 = 1
  monthly_payment: { expert: "budget", better: "low", label: "월 상환액" },
  total_needed: { expert: "budget", better: "low", label: "총 필요 금액" },
  vs_neighborhood: { expert: "budget", better: "low", label: "동네 시세 대비" },
  nearest_elementary_m: { expert: "school", better: "low", label: "초등학교 거리" },
  academies_500m: { expert: "school", better: "high", label: "500m 입시·교과학원" },
  grocery: { expert: "living", better: "high", label: "500m 식료품" },
  daily: { expert: "living", better: "high", label: "500m 편의시설" },
  medical: { expert: "living", better: "high", label: "500m 의료" },
  food: { expert: "living", better: "high", label: "500m 외식" },
  service: { expert: "living", better: "high", label: "500m 생활서비스" },
  nearest_park_m: { expert: "living", better: "low", label: "공원 거리" },
  parking_per_household: { expert: "living", better: "high", label: "세대당 주차" },
  quadrant: { expert: "invest", better: "high", label: "투자 사분면(2사분면)" }, // 2사분면 = 1, 그 외 0
  floor_area_ratio: { expert: "invest", better: "low", label: "용적률" },
  age_years: { expert: "invest", better: "high", label: "연식" }, // 투자 관점: 재건축 연한에 가까울수록
  land_share_m2: { expert: "invest", better: "high", label: "대지지분" },
  redevelopment: { expert: "invest", better: "high", label: "정비구역" }, // 정비구역 = 1
} as const satisfies Record<string, { expert: ExpertId; better: "high" | "low"; label: string }>;
export type MetricKey = keyof typeof METRICS;
export const METRIC_KEYS = Object.keys(METRICS) as MetricKey[];

export type DebateValues = Partial<Record<Label, Partial<Record<MetricKey, number | null>>>>;

export interface WeightInput {
  usesTransit: boolean | null; schoolImportance: number | null; infraImportance: number | null;
  purpose: "live" | "invest" | "both" | null; redevelopmentInterest: boolean | null;
}

// 발언권 1~5: 사용자가 중요하다고 고른 만큼. 대중교통 이용 예 4 · 아니오 1 · 입력 없음 3(스펙 11장 결정)
export function weightsFor(w: WeightInput): Record<ExpertId, number> {
  const invest = w.purpose === "invest" ? 5 : w.purpose === "both" ? 3 : 1;
  return {
    transit: w.usesTransit === true ? 4 : w.usesTransit === false ? 1 : 3,
    budget: 3, // 희망 최고가 우선순위로 정하던 값. 3단계에서 가격 입력을 뺀 뒤(2026-12-02) 늘 보통
    school: w.schoolImportance ?? 3,
    living: w.infraImportance ?? 3,
    invest: w.redevelopmentInterest ? Math.max(invest, 3) : invest,
  };
}

const valueOf = (values: DebateValues, l: Label, m: MetricKey): number | null => {
  const v = values[l]?.[m];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

// 경쟁 순위(동점은 같은 순위, 다음은 건너뜀). 값이 2곳 미만이면 비교하지 않는다
export function rankSlice(values: DebateValues, labels: Label[], metric: MetricKey):
  { rank: Partial<Record<Label, number>>; gap: "큰 차이" | "작은 차이" } | null {
  const have = labels.flatMap((l) => { const v = valueOf(values, l, metric); return v === null ? [] : [[l, v] as const]; });
  if (have.length < 2) return null;
  const sign = METRICS[metric].better === "high" ? -1 : 1;
  const rank: Partial<Record<Label, number>> = {};
  for (const [l, v] of have) rank[l] = 1 + have.filter(([, u]) => sign * u < sign * v).length;
  const xs = have.map(([, v]) => v), max = Math.max(...xs), min = Math.min(...xs);
  const scale = Math.max(Math.abs(max), Math.abs(min));
  return { rank, gap: scale > 0 && (max - min) / scale >= 0.2 ? "큰 차이" : "작은 차이" };
}

// 숫자는 코드만 만든다(원칙 1): AI가 지어낸 값(350m, 5억, 세 곳)이 든 문장은 버린다.
// 값이 아닌 숫자는 먼저 지우고 본다: 단지 이름(○○4단지), 노선 이름(7호선), 순위(1순위·1위), 비교 단지 수("두 곳 중")
const NOT_VALUES = [/\d+\s*단지/g, /\d+\s*호선/g, /[1-4]\s*(?:순위|위)/g, /(?:^|\s)(?:두|세|네)\s*(?:곳|단지)\s*중/g];
const DIGIT = /[0-9０-９]/;
const KOREAN_NUMBER = /(?:[일이삼사오육칠팔구십백천만억]+)\s*(?:원|명|곳|분|년|퍼센트|미터|평|층|세대|개|노선|정거장)/;
// 고유어 수("세 곳", "두 노선"). 앞에 띄어쓰기를 요구해 "세대당"·"한눈에" 같은 낱말은 거르지 않는다
const NATIVE_NUMBER = /(?:^|\s)(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*(?:곳|개|명|노선|정거장|분|층|번|가지)/;
export const hasNumber = (text: string): boolean => {
  const t = NOT_VALUES.reduce((s, re) => s.replace(re, " "), text);
  return DIGIT.test(t) || KOREAN_NUMBER.test(t) || NATIVE_NUMBER.test(t);
};
// 데이터에 없는 것(학군 수준, 개발 호재, 앞으로의 시세·조망)을 말하는 문장은 버린다.
// BANNED는 늘 버린다. SOFT는 "학군 정보는 없지만", "오를지는 알 수 없어요"처럼 모른다고 밝히는 문장이면 둔다
export const BANNED = ["호재", "수익률", "투자 수익"];
const SOFT = ["학군", "전망", "오를", "상승할", "떨어질"];
const SAYS_UNKNOWN = /(?:정보|자료|데이터)[은는이가]?\s*없|알\s*수\s*없|모르|모릅/;
const hasBanned = (text: string) => BANNED.some((w) => text.includes(w)) || (SOFT.some((w) => text.includes(w)) && !SAYS_UNKNOWN.test(text));
export const cleanSentence = (text: string): string => (hasNumber(text) || hasBanned(text) ? "" : text);

export interface Claim { complex: string; metric: string; direction: string; says: string }
export type ClaimCheck = { ok: true } | { ok: false; reason: "metric_not_allowed" | "unknown_complex" | "no_data" | "rank_mismatch" | "has_number" | "banned_word" };

export function verifyClaim(expert: ExpertId, claim: Claim, values: DebateValues, labels: Label[]): ClaimCheck {
  const metric = claim.metric as MetricKey;
  if (!(claim.metric in METRICS) || METRICS[metric].expert !== expert) return { ok: false, reason: "metric_not_allowed" };
  const l = claim.complex as Label;
  if (!labels.includes(l)) return { ok: false, reason: "unknown_complex" };
  const r = rankSlice(values, labels, metric);
  const mine = r?.rank[l];
  if (!r || mine === undefined) return { ok: false, reason: "no_data" };
  const worst = Math.max(...Object.values(r.rank));
  // 모두 같은 값이면(예: 셋 다 대출 가능액 초과) 누구도 가장 낫거나 못하지 않다. tradeoffs도 이 경우를 뺀다
  if (worst === 1) return { ok: false, reason: "rank_mismatch" };
  const fits = claim.direction === "best" ? mine === 1 : claim.direction === "worst" ? mine === worst : claim.direction === "not_best" ? mine !== 1 : false;
  if (!fits) return { ok: false, reason: "rank_mismatch" };
  if (hasNumber(claim.says)) return { ok: false, reason: "has_number" };
  if (hasBanned(claim.says)) return { ok: false, reason: "banned_word" };
  return { ok: true };
}

export interface ExpertOutcome { expert: ExpertId; pick: Label | null; claims: (Claim & { check: ClaimCheck })[] }

// 1순위는 그 단지를 받치는 best 근거가 하나 이상 ✓일 때만 센다
export const countedPick = (o: ExpertOutcome): Label | null =>
  o.pick && o.claims.some((c) => c.complex === o.pick && c.direction === "best" && c.check.ok) ? o.pick : null;

export interface TallyResult { scores: Record<Label, number>; ranking: Label[]; breakdown: Record<Label, ExpertId[]> }

export function tally(outcomes: ExpertOutcome[], weights: Record<ExpertId, number>, fitScore: Partial<Record<Label, number>>, labels: Label[]): TallyResult {
  const scores = Object.fromEntries(labels.map((l) => [l, 0])) as Record<Label, number>;
  const breakdown = Object.fromEntries(labels.map((l) => [l, [] as ExpertId[]])) as Record<Label, ExpertId[]>;
  for (const o of outcomes) {
    const p = countedPick(o);
    if (!p || !labels.includes(p) || !weights[o.expert]) continue;
    scores[p] += weights[o.expert];
    breakdown[p].push(o.expert);
  }
  // 동점이면 적합도 점수, 그래도 같으면 라벨 순
  const ranking = [...labels].sort((a, b) => scores[b] - scores[a] || (fitScore[b] ?? -1) - (fitScore[a] ?? -1) || a.localeCompare(b));
  return { scores, ranking, breakdown };
}

export function alternatives(outcomes: ExpertOutcome[], weights: Record<ExpertId, number>, fitScore: Partial<Record<Label, number>>, labels: Label[]):
  { withoutBudget: Label; boosts: { expert: ExpertId; winner: Label }[] } {
  const winner = (w: Record<ExpertId, number>) => tally(outcomes, w, fitScore, labels).ranking[0];
  const base = winner(weights);
  const boosts = EXPERTS.filter((e) => weights[e] < 5)
    .map((expert) => ({ expert, winner: winner({ ...weights, [expert]: 5 }) }))
    .filter((b) => b.winner !== base);
  return { withoutBudget: winner({ ...weights, budget: 0 }), boosts };
}

// 대신 아쉬운 점: 1위 단지가 꼴찌인 지표(모두 같은 값이면 제외), 최대 2개
export function tradeoffs(winner: Label, values: DebateValues, labels: Label[]): MetricKey[] {
  return METRIC_KEYS.filter((m) => {
    const r = rankSlice(values, labels, m);
    const ranks = r ? Object.values(r.rank) : [];
    return r?.rank[winner] !== undefined && Math.max(...ranks) > 1 && r.rank[winner] === Math.max(...ranks);
  }).slice(0, 2);
}
