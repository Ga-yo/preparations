import { beforeEach, expect, test, vi } from "vitest";
import { fakeDb } from "@/lib/agent/fake-db";

const PLAN = "11111111-1111-4111-8111-111111111111";
let used = 0;
let saved: Record<string, unknown> | null = null;
const upserts: Record<string, unknown>[] = [];
const rpc = vi.fn(async () => ({ data: used, error: null }));
const favorites = [1, 2, 3].map((complex_id) => ({ complex_id, is_favorite: true, "condition_sets.plan_id": PLAN }));

// debates 행 읽기(select…maybeSingle)와 upsert만 흉내 낸다
const debates = () => {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: saved, error: null }),
    upsert: async (row: Record<string, unknown>) => (upserts.push(row), { error: null }) };
  return q;
};
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    const base = fakeDb({ plans: [{ id: PLAN }], financial_profiles: [], condition_sets: [], candidates: favorites });
    const baseFrom = base.from as (t: string) => unknown;
    return Object.assign(base, {
      from: (t: string) => (t === "debates" ? debates() : baseFrom(t)),
      auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
      rpc,
    });
  },
}));
const INPUT = { labels: ["A", "B"], ids: { A: 1, B: 2 } };
const loadDebateInput = vi.fn(async () => INPUT);
vi.mock("@/lib/agent/debate/input", () => ({ loadDebateInput: (...a: unknown[]) => loadDebateInput(...(a as [])) }));
const runDebate = vi.fn();
vi.mock("@/lib/agent/debate/run-debate", async (orig) => ({
  ...(await orig<typeof import("@/lib/agent/debate/run-debate")>()),
  runDebate: (...a: unknown[]) => runDebate(...a),
}));

const { POST, DAILY_DEBATE_LIMIT } = await import("./route");
const { DebateQuotaError } = await import("@/lib/agent/debate/run-debate");
const call = (body: Record<string, unknown>) =>
  POST(new Request("http://x/api/debate", { method: "POST", body: JSON.stringify({ plan_id: PLAN, ids: [1, 2], ...body }) }));
const lines = async (res: Response) => (await res.text()).trim().split("\n").map((l) => JSON.parse(l));

beforeEach(() => {
  used = 1; saved = null; upserts.length = 0;
  rpc.mockClear(); runDebate.mockReset(); loadDebateInput.mockClear();
  vi.stubEnv("GEMINI_API_KEY", "test-key");
});

test("관심 단지가 2곳 미만이면 400 need_two_or_more, AI를 부르지 않는다", async () => {
  for (const ids of [[1], [1, 9]]) { // 9는 관심 단지가 아니다(조건 변경으로 빠짐)
    const res = await call({ ids });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "need_two_or_more" });
  }
  expect(runDebate).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});

test("저장된 done 결과는 바로 흘리고 횟수·AI 호출 0", async () => {
  saved = { status: "done", result: { input: INPUT, experts: {}, rebuttals: {}, tally: { ranking: ["A"] }, summary: "요약" } };
  const out = await lines(await call({}));
  expect(out.at(-1)).toEqual({ type: "saved", status: "done", cached: true });
  expect(out.map((e) => e.type)).toContain("summary");
  expect(rpc).not.toHaveBeenCalled();
  expect(runDebate).not.toHaveBeenCalled();
});

test("하루 한도를 넘으면 429 debate_limited", async () => {
  used = DAILY_DEBATE_LIMIT + 1;
  const res = await call({});
  expect(res.status).toBe(429);
  expect(await res.json()).toEqual({ error: "debate_limited", limit: 3 });
  expect(runDebate).not.toHaveBeenCalled();
});

test("로컬 개발에서 DEBATE_LIMIT_OFF=1이면 한도를 넘어도 토론을 돌린다", async () => {
  used = DAILY_DEBATE_LIMIT + 1;
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("DEBATE_LIMIT_OFF", "1");
  const res = await call({});
  expect(res.status).toBe(200);
  await res.text();
  expect(runDebate).toHaveBeenCalled();
});

test("배포(production)에서는 DEBATE_LIMIT_OFF가 있어도 한도를 지킨다", async () => {
  used = DAILY_DEBATE_LIMIT + 1;
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DEBATE_LIMIT_OFF", "1");
  const res = await call({});
  expect(res.status).toBe(429);
  expect(runDebate).not.toHaveBeenCalled();
});

test("끝까지 돌면 done으로 저장하고 이벤트를 줄마다 보낸다", async () => {
  runDebate.mockImplementation(async ({ onEvent }) => { onEvent({ type: "summary", text: "요약" }); return { input: INPUT, experts: {}, rebuttals: {}, summary: "요약" }; });
  const out = await lines(await call({}));
  expect(out).toEqual([{ type: "summary", text: "요약" }, { type: "saved", status: "done" }]);
  expect(upserts[0]).toMatchObject({ plan_id: PLAN, status: "done" });
  expect(rpc).toHaveBeenCalledWith("bump_debate_usage");
});

test("Gemini 429면 partial로 저장하고 마지막 줄이 llm_quota", async () => {
  const partial = { input: INPUT, experts: { transit: { pick: "A" } }, rebuttals: {} };
  runDebate.mockRejectedValue(new DebateQuotaError(partial as never));
  const out = await lines(await call({}));
  expect(out.at(-1)).toEqual({ type: "error", error: "llm_quota" });
  expect(upserts[0]).toMatchObject({ status: "partial", result: partial });
});

test("resume이면 저장된 partial로 이어 가고 횟수를 세지 않는다", async () => {
  const partial = { input: INPUT, experts: { transit: { pick: "A" } }, rebuttals: {} };
  saved = { status: "partial", result: partial };
  runDebate.mockResolvedValue({ ...partial, summary: "요약" });
  await lines(await call({ resume: true, result: { experts: { fake: 1 } } })); // body로 보낸 결과는 무시한다
  expect(rpc).not.toHaveBeenCalled();
  expect(runDebate.mock.calls[0][0].resume).toEqual(partial);
});

test("GEMINI_API_KEY가 없으면 502이고 횟수를 쓰지 않는다", async () => {
  vi.stubEnv("GEMINI_API_KEY", "");
  const res = await call({});
  expect(res.status).toBe(502);
  expect(rpc).not.toHaveBeenCalled();
});

test("토론 멈추기로 연결이 끊겨도 끝까지 돌고 done으로 저장한다", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  runDebate.mockImplementation(async ({ onEvent }) => {
    await gate;
    onEvent({ type: "pick", expert: "transit", outcome: {} }); // 끊긴 뒤라 보낼 수 없다
    return { input: INPUT, experts: {}, rebuttals: {}, summary: "요약" };
  });
  const res = await call({});
  await res.body!.cancel();
  release();
  await new Promise((r) => setTimeout(r, 20));
  expect(upserts[0]).toMatchObject({ status: "done" });
});
