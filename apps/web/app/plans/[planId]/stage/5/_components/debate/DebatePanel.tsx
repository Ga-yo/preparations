"use client";
// 5단계 AI 전문가 토론: 토론 전(발언권) → 토론 중(스트림) → 결과. 예외 4종. 스펙 8·10장, Figma 95:799·95:920·90:374·95:1093
import Link from "next/link";
import { useRef, useState } from "react";
import type { DebateInput } from "@/lib/agent/debate/input";
import type { DebateResult } from "@/lib/agent/debate/run-debate";
import { PANEL } from "@/lib/agent/debate/panel";
import { EXPERTS, type ExpertId } from "@/lib/calc/debate";
import { AiLoader } from "../../../../_components/AiLoader";
import { askChips, ERROR_COPY, LEGEND, remainingCopy, STEPS, WEIGHT_SOURCE } from "./copy";
import { Dots, ExpertRow } from "./ExpertRow";
import { applyEvent, readNdjson, type StreamLine } from "./stream";
import { VerdictCard } from "./VerdictCard";

type ErrorCode = keyof typeof ERROR_COPY;
const LIMIT = 3;

export function DebatePanel({ planId, input, saved, used, products = false }: {
  planId: string; input: DebateInput; saved: { status: "partial" | "done"; result: DebateResult } | null; used: number; products?: boolean;
}) {
  const [result, setResult] = useState<DebateResult | null>(saved?.result ?? null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(saved?.status === "partial" ? "llm_quota" : null);
  const [open, setOpen] = useState<Set<ExpertId>>(new Set());
  const [count, setCount] = useState(used);
  const abort = useRef<AbortController | null>(null);
  const ids = input.labels.map((l) => input.ids[l]);
  const remaining = Math.max(0, LIMIT - count);
  const done = !!result?.tally;

  async function start(resume = false) {
    if (running) return;
    setRunning(true); setError(null);
    const ctrl = new AbortController();
    abort.current = ctrl;
    let state: DebateResult = resume && result ? result : { input, experts: {}, rebuttals: {} };
    setResult(resume ? state : null);
    try {
      const res = await fetch("/api/debate", {
        method: "POST", headers: { "content-type": "application/json" }, signal: ctrl.signal,
        body: JSON.stringify({ plan_id: planId, ids, resume }),
      });
      if (!res.ok || !res.body) {
        const code = ((await res.json().catch(() => ({}))) as { error?: string }).error;
        setError(code && code in ERROR_COPY ? (code as ErrorCode) : "llm_unavailable");
        if (resume) setResult(state);
        return;
      }
      if (!resume) setCount((n) => n + 1); // 저장된 결과면 서버가 세지 않지만 화면 안내는 다음 렌더에서 바로잡힌다
      for await (const raw of readNdjson(res.body)) {
        const line = raw as StreamLine;
        if (line.type === "error") { setError(line.error in ERROR_COPY ? (line.error as ErrorCode) : "llm_unavailable"); continue; }
        if (line.type === "saved" && line.cached) setCount((n) => Math.max(0, n - 1));
        state = applyEvent(state, line);
        setResult(state);
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("llm_unavailable");
    } finally {
      setRunning(false);
      abort.current = null;
    }
  }

  const toggle = (e: ExpertId) => setOpen((s) => { const n = new Set(s); if (n.has(e)) n.delete(e); else n.add(e); return n; });
  const picked = result ? Object.keys(result.experts).length : 0;
  const step = !result ? 0 : !done && picked < 5 ? 1 : !done ? 2 : 3;
  const ask = (q: string) => {
    window.dispatchEvent(new CustomEvent("chb:ask", { detail: { text: q, complexIds: ids } }));
  };

  return (
    <section aria-label="AI 전문가 토론" className="space-y-4">
      {/* 제목은 5단계 탭 이름("AI 전문가 토론")이 대신한다 */}
      <p className="text-chb-muted">{running ? "전문가 5명이 생각하고 있어요. 먼저 끝난 의견부터 보여 드려요." : result ? "전문가마다 1순위를 하나씩 고르고, 서로의 선택을 반박했어요." : "전문가 5명이 자기 분야 데이터만 보고 1순위를 고르고, 서로의 선택을 반박해요."}</p>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="lg:sticky lg:top-24 lg:order-2">
          <VerdictCard planId={planId} input={input} result={result} running={running} remaining={remaining} />
        </div>
        <div className="space-y-4 lg:order-1">
          {error && <ErrorBox code={error} onResume={() => start(true)} running={running} />}

          {!result && running ? (
            // 첫 의견이 올 때까지(길게는 수십 초) 시작 카드 대신 로더를 보여 준다
            <div className="rounded-3xl border border-chb-line bg-white p-6">
              <AiLoader size="lg" text="전문가 5명이 생각하고 있어요" hint="먼저 끝난 의견부터 보여 드려요. 30초쯤 걸려요." />
            </div>
          ) : !result ? (
            <div className="space-y-5 rounded-3xl border border-chb-line bg-white p-6">
              <h3 className="text-xl font-bold text-chb-ink">전문가별 발언권</h3>
              <p className="text-sm text-chb-muted">1~3단계에서 고른 구매 목적·중요도·정비사업 관심만큼 발언권을 줘요. 예산 전문가는 늘 보통 발언권이에요.</p>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {EXPERTS.map((e) => (
                  <li key={e} className="flex flex-col items-center gap-2 rounded-2xl bg-chb-soft2 p-3 text-center">
                    <span className="grid size-9 place-items-center rounded-full bg-white font-bold text-chb-accent" aria-hidden="true">{PANEL[e].name[0]}</span>
                    <span className="text-sm font-bold text-chb-ink">{PANEL[e].name} 전문가</span>
                    <Dots n={input.weights[e]} />
                    <span className="text-xs text-chb-muted">{WEIGHT_SOURCE[e]}</span>
                  </li>
                ))}
              </ul>
              <Link href={`/plans/${planId}/stage/2`} className="inline-block text-sm font-semibold text-chb-accent hover:underline">2단계에서 중요도 바꾸기 →</Link>
              <ol className="space-y-2 rounded-2xl bg-chb-soft2 p-4 text-sm text-chb-ink">{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
              <button type="button" onClick={() => start(false)} disabled={running || remaining === 0}
                className="w-full rounded-full bg-chb-accent py-4 text-lg font-bold text-white shadow-[0_12px_30px_-12px_rgba(46,125,91,0.7)] transition hover:bg-chb-accent/90 disabled:opacity-60">
                AI 전문가 토론 시작하기
              </button>
              <p className="text-center text-xs text-chb-muted">30초쯤 걸려요 · {remainingCopy(remaining)}</p>
            </div>
          ) : (
            <>
              {running && (
                <div className="flex flex-wrap items-center gap-2 rounded-full border border-chb-line bg-white p-2 text-sm">
                  {["고르기", "반박", "확인하고 점수 매기기"].map((s, i) => (
                    <span key={s} aria-current={step === i + 1 ? "step" : undefined} className={`rounded-full px-3 py-1.5 font-semibold ${step === i + 1 ? "bg-chb-accent text-white" : "bg-chb-soft text-chb-muted"}`}>
                      <span className={step === i + 1 ? "chb-shimmer" : ""}>{i + 1} {s}{i === 0 && step === 1 ? ` · ${picked}/5` : ""}</span>
                    </span>
                  ))}
                  <button type="button" onClick={() => abort.current?.abort()} className="ml-auto px-3 text-chb-muted hover:text-chb-ink">토론 멈추기</button>
                </div>
              )}
              <div className="rounded-3xl border border-chb-line bg-white p-3 sm:p-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2 pb-2 text-xs text-chb-muted">
                  <span><span className="font-semibold text-chb-accent">✓ {LEGEND.okNote}</span> {LEGEND.ok}</span>
                  <span><span className="font-semibold text-red-600">✗ {LEGEND.badNote}</span> {LEGEND.bad}</span>
                  <button type="button" className="ml-auto font-semibold text-chb-accent" onClick={() => setOpen(open.size === EXPERTS.length ? new Set() : new Set(EXPERTS))}>
                    {open.size === EXPERTS.length ? "모두 접기" : "모두 펼치기"}
                  </button>
                </div>
                <ul className="divide-y divide-chb-line">
                  {EXPERTS.map((e) => (
                    <ExpertRow key={e} expert={e} input={input} outcome={result.experts[e]} experts={result.experts}
                      rebuttal={result.rebuttals[e]} open={open.has(e)} onToggle={() => toggle(e)} running={running} products={products} />
                  ))}
                </ul>
              </div>
              {done && (
                <div className="space-y-3 rounded-3xl bg-chb-soft p-5">
                  <h3 className="font-bold text-chb-ink">더 궁금한 점 물어보기</h3>
                  <div className="flex flex-wrap gap-2">
                    {askChips(input.labels.map((l) => input.names[l]), input.names[result.tally!.ranking[0]],
                      result.experts.budget?.pick ? input.names[result.experts.budget.pick] : null).map((q) => <button key={q} type="button" onClick={() => ask(q)} className="rounded-full bg-white px-3 py-1.5 text-sm text-chb-ink hover:bg-chb-soft2">{q}</button>)}
                  </div>
                  <p className="text-xs text-chb-muted">AI 상담에서 이어서 물어볼 수 있어요. 순위를 바꾸려면 우선순위를 고치고 다시 토론해 주세요.</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function ErrorBox({ code, onResume, running }: { code: ErrorCode; onResume: () => void; running: boolean }) {
  const c = ERROR_COPY[code];
  const warn = code === "debate_limited";
  return (
    <div role="alert" className="space-y-3 rounded-3xl border border-chb-line bg-white p-5">
      <p className={`rounded-2xl p-4 ${warn ? "bg-amber-50 text-amber-900" : "bg-red-50 text-red-800"}`}>{"title" in c ? c.title : c.body}</p>
      {code === "llm_quota" && (
        <>
          <button type="button" onClick={onResume} disabled={running} className="w-full rounded-full border border-chb-line py-3 font-bold text-chb-ink hover:bg-chb-soft2 disabled:opacity-60">{c.cta}</button>
          <p className="text-xs text-chb-muted">{ERROR_COPY.llm_quota.note}</p>
        </>
      )}
    </div>
  );
}
