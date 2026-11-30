import OpenAI from "openai";
import { z } from "zod";
import { inputHash } from "@/lib/agent/check";
import { loadDebateInput } from "@/lib/agent/debate/input";
import { DebateQuotaError, runDebate, type DebateEvent, type DebateResult } from "@/lib/agent/debate/run-debate";
import { kstToday, LLM_BASE_URL } from "@/lib/agent/orchestrator";
import { EXPERTS } from "@/lib/calc/debate";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@repo/db-types";

// 결과는 서버가 저장한 것만 믿는다: body에는 결과를 받지 않는다
const Body = z.object({ plan_id: z.uuid(), ids: z.array(z.number().int().positive()).min(1).max(4), resume: z.boolean().default(false) });
// 토론 1회 = AI 11회. 채팅 한도(DAILY_CHAT_LIMIT)와 따로 센다
export const DAILY_DEBATE_LIMIT = 3;

type Line = DebateEvent | { type: "saved"; status: "partial" | "done"; cached?: true } | { type: "error"; error: string };

// 저장된 결과를 스트림과 같은 이벤트로 다시 보낸다(화면이 한 가지 방식으로만 그린다)
function replay(r: DebateResult): Line[] {
  return [
    ...EXPERTS.flatMap((e): Line[] => (r.experts[e] ? [{ type: "pick", expert: e, outcome: r.experts[e]! }] : [])),
    ...EXPERTS.flatMap((e): Line[] => (e in r.rebuttals ? [{ type: "rebuttal", expert: e, rebuttal: r.rebuttals[e] ?? null }] : [])),
    ...(r.tally ? [{ type: "tally", tally: r.tally } as const] : []),
    ...(r.summary ? [{ type: "summary", text: r.summary } as const] : []),
  ];
}

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "invalid_body" }, { status: 400 });
  const { plan_id, resume } = body.data;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { data: plan } = await supabase.from("plans").select("id").eq("id", plan_id).maybeSingle();
  if (!plan) return Response.json({ error: "plan_not_found" }, { status: 404 });

  // 지금 관심 단지인 것만 받는다(조건 변경 등으로 빠진 단지는 토론하지 않는다). 순서는 요청 순서 = A~D
  const [profile, cond, favs] = await Promise.all([
    supabase.from("financial_profiles").select("*").eq("plan_id", plan_id).maybeSingle(),
    supabase.from("condition_sets").select("*").eq("plan_id", plan_id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("candidates").select("complex_id, condition_sets!inner(plan_id)").eq("condition_sets.plan_id", plan_id).eq("is_favorite", true),
  ]);
  if (profile.error || cond.error || favs.error) return Response.json({ error: "db_error" }, { status: 500 });
  const favIds = new Set((favs.data ?? []).map((f) => f.complex_id));
  const ids = [...new Set(body.data.ids)].filter((id) => favIds.has(id));
  if (ids.length < 2) return Response.json({ error: "need_two_or_more" }, { status: 400 });

  const today = kstToday();
  const ctx = { supabase, planId: plan_id, today };
  // 라벨 A~D가 요청 순서를 따르므로 순서도 해시에 넣는다
  const hash = inputHash({ profile: profile.data, cond: { ...cond.data, debate_order: ids }, favoriteIds: ids, today });
  const { data: saved, error: savedErr } = await supabase.from("debates").select("status, result").eq("plan_id", plan_id).eq("input_hash", hash).maybeSingle();
  if (savedErr) return Response.json({ error: "db_error" }, { status: 500 });

  const encoder = new TextEncoder();
  const stream = (run: (send: (l: Line) => void) => Promise<void>) => new Response(new ReadableStream({
    async start(c) {
      await run((l) => c.enqueue(encoder.encode(`${JSON.stringify(l)}\n`)));
      c.close();
    },
  }), { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });

  // 같은 입력의 끝난 결과: AI 호출 0, 횟수 안 셈
  if (saved?.status === "done") {
    return stream(async (send) => { replay(saved.result as unknown as DebateResult).forEach(send); send({ type: "saved", status: "done", cached: true }); });
  }

  const input = await loadDebateInput(ctx, ids);
  if ("error" in input) return Response.json({ error: input.error }, { status: 400 });

  // 키가 비면 openai SDK가 OPENAI_API_KEY로 폴백하므로 먼저 막는다. 횟수를 쓰기 전에 확인한다
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("GEMINI_API_KEY is not configured");
    return Response.json({ error: "llm_unavailable" }, { status: 502 });
  }
  // "남은 전문가만 다시 부르기"는 저장된 partial로 이어 가고 횟수를 다시 세지 않는다
  const partial = resume && saved?.status === "partial" ? (saved.result as unknown as DebateResult) : undefined;
  if (!partial) {
    const { data: used, error: usageErr } = await supabase.rpc("bump_debate_usage");
    if (usageErr) return Response.json({ error: "db_error" }, { status: 500 });
    if (used > DAILY_DEBATE_LIMIT) return Response.json({ error: "debate_limited", limit: DAILY_DEBATE_LIMIT }, { status: 429 });
  }

  const save = (status: "partial" | "done", result: DebateResult) =>
    supabase.from("debates").upsert({ plan_id, input_hash: hash, status, result: result as unknown as NonNullable<Json>, updated_at: new Date().toISOString() }, { onConflict: "plan_id,input_hash" });

  return stream(async (send) => {
    try {
      const result = await runDebate({ client: new OpenAI({ apiKey, baseURL: LLM_BASE_URL }), input, resume: partial, onEvent: send });
      const { error } = await save("done", result);
      send(error ? { type: "error", error: "db_error" } : { type: "saved", status: "done" });
    } catch (e) {
      if (e instanceof DebateQuotaError) {
        console.error("llm quota exceeded (debate)");
        await save("partial", e.partial);
        send({ type: "error", error: "llm_quota" });
        return;
      }
      console.error("debate failed", e instanceof Error ? `${e.name}: ${e.message}` : e);
      send({ type: "error", error: "llm_unavailable" });
    }
  });
}
