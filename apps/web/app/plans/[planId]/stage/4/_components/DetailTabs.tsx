"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { nextTabIndex } from "./detail-tabs";

// 기본 모양은 4단계 단지 상세(밑줄 탭). 5단계는 pill(알약 토글)과 label·tabClassName·panelClassName으로 페이지 탭 모양을 준다
export function DetailTabs({ tabs, label = "단지 상세 항목", tabClassName = "h-11 px-3 text-sm", panelClassName = "min-h-0 flex-1 space-y-4 overflow-y-auto py-5", pill = false }: {
  tabs: { key: string; label: string; content: ReactNode }[]; label?: string; tabClassName?: string; panelClassName?: string; pill?: boolean;
}) {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const onKey = (e: KeyboardEvent) => {
    const next = nextTabIndex(active, e.key, tabs.length);
    if (next === active) return;
    e.preventDefault();
    setActive(next);
    refs.current[next]?.focus();
  };
  return (
    <>
      <div role="tablist" aria-label={label} onKeyDown={onKey} className={pill ? "inline-flex max-w-full shrink-0 gap-1 overflow-x-auto rounded-full border border-chb-line bg-chb-soft2 p-1" : "flex shrink-0 overflow-x-auto border-b border-chb-line"}>
        {tabs.map((t, i) => (
          <button key={t.key} ref={(el) => { refs.current[i] = el; }} type="button" role="tab" id={`${id}-tab-${t.key}`}
            aria-selected={i === active} aria-controls={`${id}-panel-${t.key}`} tabIndex={i === active ? 0 : -1} onClick={() => setActive(i)}
            className={`shrink-0 whitespace-nowrap font-semibold ${tabClassName} transition ${pill
              ? `rounded-full ${i === active ? "bg-white text-chb-ink shadow-[0_1px_4px_rgba(20,50,36,0.12)]" : "text-chb-muted hover:text-chb-ink"}`
              : `-mb-px ${i === active ? "border-b-2 border-chb-accent text-chb-ink" : "text-chb-muted hover:text-chb-ink"}`}`}>
            {t.label}
          </button>
        ))}
      </div>
      {/* 숨긴 패널도 그려 둔다: 탭을 오가도 고른 면적·펼침이 남고 aria-controls가 실제 요소를 가리킨다 */}
      {tabs.map((t, i) => (
        <div key={t.key} role="tabpanel" id={`${id}-panel-${t.key}`} aria-labelledby={`${id}-tab-${t.key}`} tabIndex={0} hidden={i !== active}
          className={`${panelClassName} focus-visible:outline-2 focus-visible:outline-chb-accent`}>
          {t.content}
        </div>
      ))}
    </>
  );
}
