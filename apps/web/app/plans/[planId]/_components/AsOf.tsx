"use client";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

// 결과 카드의 데이터 기준일. 결과 패널·팝업 안이면 머리의 상태 줄 옆 ⓘ로 옮기고, 마우스를 올리거나 포커스하면 날짜가 뜬다.
// open(리포트 인쇄용)이면 펼친 목록 그대로 둔다
export function AsOf({ asOf, names, open = false, bare = false }: { asOf: [string, string][]; names: Record<string, string>; open?: boolean; bare?: boolean }) {
  const marker = useRef<HTMLSpanElement>(null);
  const tipId = useId();
  const [slot, setSlot] = useState<Element | null>(null);
  useEffect(() => {
    setSlot(marker.current?.closest("[data-asof-host]")?.querySelector("[data-asof-slot]") ?? null);
  }, []);
  if (!asOf.length) return null;
  const dates = asOf.map(([, v]) => v).sort();
  const range = dates[0] === dates.at(-1) ? dates[0] : `${dates[0]}~${dates.at(-1)}`;
  const list = asOf.map(([k, v]) => `${names[k] ?? k} ${v}`).join(" · ");
  if (open) {
    return (
      <div className="mt-4 text-xs text-chb-muted">
        <p>데이터 기준일 {range}</p>
        <p className="mt-1 leading-relaxed">{list}</p>
      </div>
    );
  }
  const info = (
    <span className="group relative inline-flex">
      <button type="button" aria-label={`데이터 기준일 ${range}`} aria-describedby={tipId}
        className="grid size-4 place-items-center rounded-full border border-current text-[10px] leading-none font-bold text-chb-muted hover:text-chb-ink">i</button>
      <span id={tipId} role="tooltip"
        className="invisible absolute top-full left-1/2 z-20 mt-2 w-64 -translate-x-1/2 rounded-xl bg-chb-ink px-3 py-2 text-xs leading-relaxed font-normal text-white opacity-0 shadow-lg transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
        <b className="block">데이터 기준일 {range}</b>{list}
      </span>
    </span>
  );
  if (bare) return <span className="ml-1 inline-flex align-middle">{info}</span>;
  return <span ref={marker} className={slot ? "hidden" : "mt-4 flex items-center gap-1.5 text-xs text-chb-muted"}>{slot ? createPortal(info, slot) : <>데이터 기준일 {info}</>}</span>;
}
