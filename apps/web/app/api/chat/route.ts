import OpenAI from "openai";
import { z } from "zod";
import { kstToday, LLM_BASE_URL, runAgent } from "@/lib/agent/orchestrator";
import { createClient } from "@/lib/supabase/server";

// complex_ids: 5단계 토론에서 물으면 화면이 비교 중인 단지. 없으면 에이전트가 저장한 관심 단지를 비교한다
const Body = z.object({ plan_id: z.uuid(), message: z.string().min(1).max(2000), complex_ids: z.array(z.number().int().positive()).min(2).max(4).optional() });
const HISTORY_LIMIT = 20;
// Gemini 무료 요금제 한도는 프로젝트 전체가 나눠 쓰므로 익명 사용자 한 명이 한도를 소진하지 못하게 막는다
export const DAILY_CHAT_LIMIT = 30;

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "invalid_body" }, { status: 400 });
  const { plan_id, message, complex_ids } = body.data;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const { data: plan } = await supabase.from("plans").select("id, current_stage").eq("id", plan_id).maybeSingle();
  if (!plan) return Response.json({ error: "plan_not_found" }, { status: 404 });

  const { data: used, error: usageErr } = await supabase.rpc("bump_chat_usage");
  if (usageErr) return Response.json({ error: "db_error" }, { status: 500 });
  if (used > DAILY_CHAT_LIMIT) return Response.json({ error: "rate_limited", limit: DAILY_CHAT_LIMIT }, { status: 429 });

  // 재생은 user/assistant 텍스트만: tool 행은 tool_call_id 짝이 필요해 제외한다(저장은 감사용으로 유지)
  const { data: rows, error: histErr } = await supabase
    .from("chat_messages").select("role, content").eq("plan_id", plan_id)
    .in("role", ["user", "assistant"]).order("id", { ascending: false }).limit(HISTORY_LIMIT);
  if (histErr) return Response.json({ error: "db_error" }, { status: 500 });
  const history = (rows ?? []).reverse().map((r) => ({ role: r.role as "user" | "assistant", content: r.content ?? "" }));

  const saveUser = await supabase.from("chat_messages").insert({ plan_id, role: "user", content: message });
  if (saveUser.error) return Response.json({ error: "db_error" }, { status: 500 });

  // 키가 비면 openai SDK가 OPENAI_API_KEY로 폴백해 다른 키를 Gemini에 보내므로 먼저 막는다
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("GEMINI_API_KEY is not configured");
    return Response.json({ error: "llm_unavailable" }, { status: 502 });
  }
  let out;
  try {
    const client = new OpenAI({ apiKey, baseURL: LLM_BASE_URL });
    out = await runAgent({
      client,
      stage: plan.current_stage,
      history: [...history, { role: "user", content: message }],
      ctx: { supabase, planId: plan_id, today: kstToday(), ...(complex_ids && { complexIds: complex_ids }) },
      ...(complex_ids && { systemExtra: "\n\n사용자는 5단계에서 질문에 적힌 단지들을 비교하고 있습니다. compare_complexes를 complex_ids 없이 부르면 바로 그 단지들을 비교합니다. 다른 단지를 검색하지 마세요." }),
    });
  } catch (e) {
    // 무료 요금제 분당·하루 한도 초과: 장애와 구분해 사용자에게 잠시 후 재시도를 안내한다
    if (e instanceof OpenAI.APIError && e.status === 429) {
      console.error("llm quota exceeded");
      return Response.json({ error: "llm_quota" }, { status: 503 });
    }
    console.error("llm failed", e);
    return Response.json({ error: "llm_unavailable" }, { status: 502 });
  }

  const { error } = await supabase.from("chat_messages").insert([
    ...out.toolCalls.map((c) => ({
      plan_id, role: "tool", tool_name: c.name,
      content: JSON.stringify(c.result), tool_payload: { args: c.args } as never,
    })),
    { plan_id, role: "assistant", content: out.reply },
  ]);
  if (error) return Response.json({ error: "db_error" }, { status: 500 });
  return Response.json({ reply: out.reply });
}
