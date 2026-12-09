"use client";
import { useEffect, useState } from "react";

// 단지 상세를 기다리는 동안 무엇을 불러오는지 로그처럼 한 줄씩 보여 준다(get-complex-detail·detailForPlan이 읽는 자료).
// shortcut: 서버는 이 자료를 한꺼번에 병렬로 읽어 실제 진행을 알 수 없다. 시간에 맞춰 줄을 넘기고 마지막 줄에서 기다린다
const STEPS = ["단지 기본 정보(건축물대장)", "면적별 실거래가", "월별 시세 추이", "같은 지역 단지 시세", "주변 역·학교·공원", "정비사업·출퇴근 경로"];
const STEP_MS = 700;

export function DetailSkeleton() {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (i >= STEPS.length - 1) return;
    const t = setTimeout(() => setI(i + 1), STEP_MS);
    return () => clearTimeout(t);
  }, [i]);

  return (
    <section aria-busy="true" className="rounded-3xl border border-chb-line bg-white p-6">
      <span role="status" className="sr-only">단지 상세를 불러오는 중</span>
      <div aria-hidden="true">
        <div className="flex items-center gap-4">
          <span className="relative grid size-12 shrink-0 place-items-center">
            <span className="absolute inset-0 rounded-full bg-[conic-gradient(#2e7d5b,#7fc8a4,#e2f1e9,#2e7d5b)] [mask:radial-gradient(farthest-side,transparent_calc(100%-4px),#000_calc(100%-3px))] motion-safe:animate-spin" />
            <span className="text-xs font-bold tabular-nums text-chb-accent">{i + 1}/{STEPS.length}</span>
          </span>
          <div className="min-w-0">
            <p className="font-display text-lg font-bold">단지 상세를 불러오고 있어요</p>
            <p className="truncate text-sm text-chb-muted">{STEPS[i]} 불러오는 중…</p>
          </div>
        </div>
        {/* 새 줄은 아래에 붙고 지난 줄은 위로 밀리며 흐려진다 */}
        <div className="mt-5 h-40 rounded-2xl bg-chb-soft2 px-4 py-3">
        <ol className="flex h-full flex-col justify-end overflow-hidden text-[13px] leading-6 tabular-nums [mask-image:linear-gradient(to_bottom,transparent,#000_50%)]">
          {STEPS.slice(0, i + 1).map((s, k) => (
            <li key={s} className="flex items-center gap-2 motion-safe:animate-[chb-line-in_.35s_ease-out]">
              {k < i ? <span className="w-3 text-center text-chb-accent">✓</span> : <span className="mx-0.5 size-2 rounded-full bg-chb-accent motion-safe:animate-pulse" />}
              <span className={k < i ? "text-chb-muted" : "font-semibold text-chb-ink"}>{s}</span>
            </li>
          ))}
        </ol>
        </div>
      </div>
    </section>
  );
}
