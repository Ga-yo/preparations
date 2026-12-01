import { beforeEach, describe, expect, test, vi } from "vitest";

const PLAN = "11111111-1111-4111-8111-111111111111";
type Call = { table: string; op: string; args: unknown[]; chain: [string, unknown[]][] };
let calls: Call[];

// 호출을 기록하는 체인 가짜 (4단계 actions.test.ts와 같은 방식)
const chainFor = (table: string, op: string, args: unknown[]) => {
  const call: Call = { table, op, args, chain: [] };
  calls.push(call);
  const p: unknown = new Proxy(() => {}, {
    get: (_, k: string) =>
      k === "then" ? (f: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(f)
        : (...a: unknown[]) => { call.chain.push([k, a]); return p; },
  });
  return p;
};
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => new Proxy({}, { get: (_, op: string) => (...a: unknown[]) => chainFor(table, op, a) }),
  }),
}));

const debateKey = vi.fn();
vi.mock("@/lib/agent/debate/key", () => ({ debateKey: (...a: unknown[]) => debateKey(...a) }));

const compareRun = vi.fn();
vi.mock("@/lib/agent/tools/compare-complexes", () => ({ compareWith: (...a: unknown[]) => compareRun(...a) }));
vi.mock("@/lib/agent/tools/condition-context", () => ({ loadConditionContext: async () => ({ conditions: {} }) }));
const loadDebateInput = vi.fn();
vi.mock("@/lib/agent/debate/input", () => ({ loadDebateInput: (...a: unknown[]) => loadDebateInput(...a) }));

const { parseIds, enterStage5, savedDebateForPlan, compareForPlan } = await import("./actions");

beforeEach(() => { calls = []; });

describe("parseIds", () => {
  test("parseIds dedupes and keeps favorites only", () => {
    expect(parseIds("3,3,9,1", [1, 3])).toEqual([3, 1]);
  });
  test("parseIds caps at four", () => {
    expect(parseIds("1,2,3,4,5", [1, 2, 3, 4, 5])).toEqual([1, 2, 3, 4]);
  });
  test("parseIds ignores garbage", () => {
    expect(parseIds("a,-1,0,2.5", [1, 2])).toEqual([]);
    expect(parseIds(["1", "2"], [1, 2, 3])).toEqual([1, 2]);
    expect(parseIds(["1,2", "3"], [1, 2, 3])).toEqual([1, 2, 3]);
  });
  test("parseIds defaults to first four favorites", () => {
    expect(parseIds(undefined, [5, 4, 3, 2, 1])).toEqual([5, 4, 3, 2]);
    expect(parseIds("", [5, 4])).toEqual([5, 4]);
  });
});

describe("enterStage5", () => {
  test("enterStage5 only raises stage", async () => {
    await enterStage5(PLAN);
    const u = calls.find((c) => c.table === "plans" && c.op === "update")!;
    expect(u.args[0]).toEqual({ current_stage: 5 });
    expect(u.chain).toContainEqual(["eq", ["id", PLAN]]);
    expect(u.chain).toContainEqual(["lt", ["current_stage", 5]]);
  });
  test("enterStage5 rejects invalid plan id", async () => {
    await expect(enterStage5("x")).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });
});

describe("savedDebateForPlan", () => {
  test("관심 단지 2곳 미만이면 DB를 읽지 않고 null", async () => {
    debateKey.mockResolvedValue({ ids: [1], hash: "h" });
    expect(await savedDebateForPlan(PLAN, [1, 9])).toBeNull();
    expect(calls.find((c) => c.table === "debates")).toBeUndefined();
  });
  test("같은 해시의 저장 결과를 찾는다(없으면 null)", async () => {
    debateKey.mockResolvedValue({ ids: [1, 2], hash: "h1" });
    expect(await savedDebateForPlan(PLAN, [1, 2])).toBeNull();
    const q = calls.find((c) => c.table === "debates")!;
    expect(q.chain).toContainEqual(["eq", ["input_hash", "h1"]]);
  });
});

describe("compareForPlan", () => {
  test("비교 결과에 토론 지표(debate)를 함께 싣고 3곳이면 A·B·C", async () => {
    compareRun.mockResolvedValue({ data: { items: [] }, as_of: { a: "2026-11-01" } });
    loadDebateInput.mockImplementation(async (_ctx: unknown, ids: number[]) => ({ labels: ["A", "B", "C"].slice(0, ids.length), values: { A: {} }, asOf: { b: "2026-11-02" } }));
    const r = await compareForPlan(PLAN, [5, 6, 7]);
    const d = r.data as { debate: { labels: string[]; values: unknown } };
    expect(d.debate.labels).toEqual(["A", "B", "C"]);
    expect(d.debate.values).toBeDefined();
    expect(r.as_of).toEqual({ a: "2026-11-01", b: "2026-11-02" });
  });
  test("비교가 오류면 토론 지표를 붙이지 않는다", async () => {
    compareRun.mockResolvedValue({ data: { error: "need_two_or_more" }, as_of: {} });
    loadDebateInput.mockResolvedValue({ error: "need_two_or_more" });
    expect((await compareForPlan(PLAN, [5])).data).toEqual({ error: "need_two_or_more" });
  });
});

test("토론 지표 조회가 실패해도(원격에 새 열이 아직 없을 때) 비교표는 그대로 준다", async () => {
  compareRun.mockResolvedValue({ data: { items: [] }, as_of: {} });
  loadDebateInput.mockRejectedValue(new Error('column complexes.shop_counts does not exist'));
  const err = vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await compareForPlan(PLAN, [5, 6])).data).toEqual({ items: [] });
  err.mockRestore();
});
