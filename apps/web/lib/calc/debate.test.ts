import { describe, expect, it } from "vitest";
import {
  alternatives, cleanSentence, countedPick, hasNumber, rankSlice, tally, tradeoffs, verifyClaim, weightsFor,
  type DebateValues, type ExpertId, type ExpertOutcome, type Label,
} from "./debate";

const L: Label[] = ["A", "B", "C"];
const W = weightsFor({ usesTransit: true, schoolImportance: 3, infraImportance: 3, purpose: "both", redevelopmentInterest: false });
const ok = { ok: true } as const;
const out = (expert: ExpertId, pick: Label | null, good = true): ExpertOutcome => ({
  expert, pick, claims: pick ? [{ complex: pick, metric: "x", direction: "best", says: "", check: good ? ok : { ok: false, reason: "rank_mismatch" } }] : [],
});
const FIVE = [out("transit", "A"), out("budget", "A"), out("school", "B"), out("living", "C"), out("invest", "C")];
const FIT = { A: 80, B: 70, C: 90 };

describe("weightsFor", () => {
  it("스펙 예시", () => expect(W).toEqual({ transit: 4, budget: 3, school: 3, living: 3, invest: 3 }));
  it("입력이 없을 때와 극단값", () => {
    expect(weightsFor({ usesTransit: null, schoolImportance: null, infraImportance: null, purpose: null, redevelopmentInterest: null }))
      .toEqual({ transit: 3, budget: 3, school: 3, living: 3, invest: 1 });
    expect(weightsFor({ usesTransit: false, schoolImportance: 5, infraImportance: 1, purpose: "invest", redevelopmentInterest: null }))
      .toEqual({ transit: 1, budget: 3, school: 5, living: 1, invest: 5 }); // 예산 발언권은 희망 최고가 우선순위가 없어져 늘 3
    expect(weightsFor({ usesTransit: true, schoolImportance: 2, infraImportance: 2, purpose: "live", redevelopmentInterest: true }))
      .toEqual({ transit: 4, budget: 3, school: 2, living: 2, invest: 3 });
  });
});

describe("tally·alternatives", () => {
  it("스펙 예시 점수와 순위", () => {
    const t = tally(FIVE, W, FIT, L);
    expect(t.scores).toEqual({ A: 7, B: 3, C: 6 });
    expect(t.ranking).toEqual(["A", "C", "B"]);
    expect(t.breakdown.A).toEqual(["transit", "budget"]);
  });
  it("예산을 빼고 보면 C, 투자 발언권 5면 C", () => {
    const a = alternatives(FIVE, W, FIT, L);
    expect(a.withoutBudget).toBe("C");
    expect(a.boosts).toContainEqual({ expert: "invest", winner: "C" });
    expect(a.boosts.find((b) => b.expert === "transit")).toBeUndefined(); // 1위가 안 바뀌면 안 보인다
  });
  it("근거가 모두 ✗인 전문가는 0점", () => {
    const o = out("budget", "A", false);
    expect(countedPick(o)).toBeNull();
    expect(tally([out("transit", "A"), o, out("living", "C"), out("invest", "C")], W, FIT, L).scores).toEqual({ A: 4, B: 0, C: 6 });
  });
  it("pick 단지가 아닌 주장만 ✓면 세지 않는다", () => {
    const o: ExpertOutcome = { expert: "transit", pick: "A", claims: [{ complex: "B", metric: "x", direction: "worst", says: "", check: ok }] };
    expect(countedPick(o)).toBeNull();
  });
  it("동점이면 적합도 점수가 높은 쪽이 앞", () => {
    const t = tally([out("transit", "A"), out("budget", "C"), out("living", "C"), out("school", "A")], { ...W, school: 2 }, FIT, L);
    expect(t.scores.A).toBe(t.scores.C);
    expect(t.ranking.slice(0, 2)).toEqual(["C", "A"]);
  });
});

const V: DebateValues = {
  A: { total_needed: 5e8, nearest_station_m: 300, station_daily_riders: 42000, floor_area_ratio: 180 },
  B: { total_needed: 6e8, nearest_station_m: 350, station_daily_riders: null, floor_area_ratio: 250 },
  C: { total_needed: 7e8, nearest_station_m: 900, floor_area_ratio: 180 },
};

describe("verifyClaim", () => {
  const c = (complex: string, metric: string, direction: string, says = "가장 싸요") => ({ complex, metric, direction, says });
  it.each([
    ["budget", c("A", "total_needed", "best"), { ok: true }],
    ["budget", c("C", "total_needed", "best"), { ok: false, reason: "rank_mismatch" }],
    ["budget", c("C", "total_needed", "worst"), { ok: true }],
    ["budget", c("B", "total_needed", "not_best"), { ok: true }],
    ["budget", c("A", "nearest_station_m", "best"), { ok: false, reason: "metric_not_allowed" }],
    ["budget", c("E", "total_needed", "best"), { ok: false, reason: "unknown_complex" }],
    ["transit", c("A", "station_daily_riders", "best"), { ok: false, reason: "no_data" }],
    ["transit", c("A", "nearest_station_m", "best", "350m 거리예요"), { ok: false, reason: "has_number" }],
    ["school", c("A", "nearest_elementary_m", "best"), { ok: false, reason: "no_data" }],
    ["budget", c("A", "total_needed", "best", "학군이 좋아요"), { ok: false, reason: "banned_word" }],
    ["invest", c("A", "floor_area_ratio", "best"), { ok: true }], // 동점은 모두 best
    ["budget", c("A", "total_needed", "sideways"), { ok: false, reason: "rank_mismatch" }],
  ] as const)("%s %o", (expert, claim, want) => expect(verifyClaim(expert, claim, V, L)).toEqual(want));
});

describe("rankSlice", () => {
  it("값이 높을수록/낮을수록 순위와 차이 정도", () => {
    expect(rankSlice(V, L, "nearest_station_m")).toEqual({ rank: { A: 1, B: 2, C: 3 }, gap: "큰 차이" });
    expect(rankSlice(V, ["A", "B"], "nearest_station_m")).toEqual({ rank: { A: 1, B: 2 }, gap: "작은 차이" });
    expect(rankSlice(V, L, "station_daily_riders")).toBeNull();
  });
});

it("tradeoffs: 1위가 꼴찌인 지표 최대 2개, 모두 같으면 빼기", () => {
  expect(tradeoffs("C", V, L)).toEqual(["nearest_station_m", "total_needed"]);
  expect(tradeoffs("A", V, L)).toEqual([]);
});

it("hasNumber·cleanSentence", () => {
  expect(hasNumber("일상 시설이 많아요")).toBe(false);
  expect(hasNumber("삼백 미터")).toBe(true);
  expect(hasNumber("２곳")).toBe(true);
  expect(hasNumber("세 곳이 가까워요")).toBe(true);
  expect(hasNumber("두 노선이 지나요")).toBe(true);
  expect(hasNumber("한 정거장 거리예요")).toBe(true);
  expect(hasNumber("세대당 주차가 가장 많아요")).toBe(false);
  expect(hasNumber("한눈에 보면 가장 가까워요")).toBe(false);
  expect(cleanSentence("역이 가장 가까워요")).toBe("역이 가장 가까워요");
  expect(cleanSentence("앞으로 오를 거예요")).toBe("");
});

// 지우는 선: 지어낸 값·데이터에 없는 판단은 지우고, 이름·노선·순위·비교 단지 수·'모른다'는 문장은 둔다
it.each([
  ["마곡엠밸리4단지가 역에서 가장 가까워요", true],
  ["천왕 이펜하우스 1단지는 주차가 가장 많아요", true],
  ["7호선 역이 가장 가까워요", true],
  ["1순위로 고른 이유는 월 상환액이에요", true],
  ["두 곳 중 가장 저렴해요", true],
  ["세 단지 중 학원이 가장 많아요", true],
  ["학군 정보는 없지만 초등학교가 가장 가까워요", true],
  ["오를 가능성은 모르지만 용적률이 가장 낮아요", true],
  ["역까지 350m라 가까워요", false],
  ["학원이 세 곳 있어요", false],
  ["환승 노선이 두 노선이에요", false],
  ["월 상환액이 이백만원대예요", false],
  ["한강 전망이 좋아요", false],
  ["학군이 좋아요", false],
  ["학군 걱정 없는 단지예요", false],
  ["앞으로 시세가 오를 거예요", false],
  ["개발 호재가 있어요", false],
  ["호재는 알 수 없어요", false],
])("cleanSentence %s → 남김 %s", (text, kept) => {
  expect(cleanSentence(text) !== "").toBe(kept);
});
