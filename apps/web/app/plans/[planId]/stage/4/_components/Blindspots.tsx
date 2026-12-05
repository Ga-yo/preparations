"use client";
import Link from "next/link";
import { Suspense, use } from "react";
import type { Blindspot } from "@/lib/agent/blindspots";

const CTA: Record<1 | 2 | 3, string> = { 1: "1단계에서 예산 보기", 2: "2단계에서 바꾸기", 3: "3단계에서 바꾸기" };

// 4단계 '놓친 점 짚기'. 짚을 점이 없을 수도 있어 기다리는 동안은 아무것도 보이지 않는다.
// AI가 점을 찾았을 때만 카드가 펼쳐지며 나타나고, 항목이 하나씩 떠오른다. 없거나 실패하면 끝까지 나타나지 않는다
export function Blindspots({ planId, value }: { planId: string; value: Promise<Blindspot[]> }) {
  return <Suspense fallback={null}><Revealed planId={planId} value={value} /></Suspense>;
}

function Revealed({ planId, value }: { planId: string; value: Promise<Blindspot[]> }) {
  const items = use(value);
  if (!items.length) return null;
  return (
    <div className="blind-unfold"><div className="min-h-0">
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
    </div></div>
  );
}
