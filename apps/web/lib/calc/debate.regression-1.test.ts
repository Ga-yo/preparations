// Regression: ISSUE-003 — 모든 단지가 같은 값(예: 셋 다 대출 가능액 초과)일 때 "가장 낫다" 주장이 ✓로 통과
// Found by /qa on 2026-12-02
// Report: .gstack/qa-reports/run-20261202T155110Z/qa-report-localhost-2026-12-02.md
import { expect, it } from "vitest";
import { verifyClaim, type DebateValues, type Label } from "./debate";

const L: Label[] = ["A", "B", "C"];
const ALL_OVER: DebateValues = { A: { over_budget: 1 }, B: { over_budget: 1 }, C: { over_budget: 1 } };
const c = (complex: string, direction: string) => ({ complex, metric: "over_budget", direction, says: "예산과 대출 한도를 넘지 않아요" });

it("모두 같은 값이면 best·worst 주장은 근거가 못 된다", () => {
  expect(verifyClaim("budget", c("B", "best"), ALL_OVER, L)).toEqual({ ok: false, reason: "rank_mismatch" });
  expect(verifyClaim("budget", c("B", "worst"), ALL_OVER, L)).toEqual({ ok: false, reason: "rank_mismatch" });
});

it("한 곳만 예산 안이면 그곳의 best 주장은 그대로 ✓", () => {
  const v: DebateValues = { A: { over_budget: 1 }, B: { over_budget: 0 }, C: { over_budget: 1 } };
  expect(verifyClaim("budget", c("B", "best"), v, L)).toEqual({ ok: true });
});
