"use client";
import Link from "next/link";
import { Suspense, use } from "react";
import type { Blindspot } from "@/lib/agent/blindspots";

const CTA: Record<1 | 2 | 3, string> = { 1: "1단계에서 예산 보기", 2: "2단계에서 바꾸기", 3: "3단계에서 바꾸기" };

// 4단계 '놓친 점 짚기'. AI가 고르는 동안은 안개 속을 살피는 듯한 카드가 떠 있다가, 고른 점이 하나씩 떠오른다.
// 짚을 점이 없거나 AI가 실패하면 카드가 조용히 사라진다(입력을 막지 않는다)
export function Blindspots({ planId, value }: { planId: string; value: Promise<Blindspot[]> }) {
  return <Suspense fallback={<Searching />}><Revealed planId={planId} value={value} /></Suspense>;
}

function Searching() {
  return (
    <section aria-label="놓친 점 짚기" aria-busy="true" className="blind-card blind-searching">
      <div className="blind-inner flex items-center gap-3 px-5 py-4">
        <span aria-hidden className="blind-orb" />
        <p className="blind-whisper text-sm">AI가 지금까지의 선택을 되짚어 보고 있어요</p>
      </div>
    </section>
  );
}

function Revealed({ planId, value }: { planId: string; value: Promise<Blindspot[]> }) {
  const items = use(value);
  if (!items.length) return null;
  return (
    <section aria-label="놓친 점 짚기" aria-live="polite" className="blind-card blind-revealed">
      <div className="blind-inner p-5">
        <p className="blind-eyebrow flex items-center gap-1.5 text-xs font-semibold tracking-wide text-chb-accent">
          <span aria-hidden className="blind-spark">✦</span> AI가 찾은, 놓쳤을지 모를 점
        </p>
        <ul className="mt-3 space-y-4">
          {items.map((b, i) => (
            <li key={b.title} className="blind-item" style={{ "--i": i } as React.CSSProperties}>
              <p className="blind-title font-semibold text-chb-ink">{b.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-chb-muted">{b.body}</p>
              {b.stage && (
                <Link href={`/plans/${planId}/stage/${b.stage}`} className="mt-1.5 inline-block text-sm font-semibold text-chb-accent hover:underline">
                  {CTA[b.stage]} →
                </Link>
              )}
            </li>
          ))}
        </ul>
        <p className="blind-item mt-4 text-[11px] text-chb-muted" style={{ "--i": items.length } as React.CSSProperties}>
          숫자는 계산 코드가 센 값이고, 무엇을 짚을지는 AI가 골랐어요.
        </p>
      </div>
    </section>
  );
}
