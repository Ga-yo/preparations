"use client";
import { useEffect, useRef, useState } from "react";
import { labelClass } from "./Field";
import { sliderStart } from "../stage/3/_components/options";

// 슬라이더 + 상관없음(오른쪽). 상관없음이면 name을 떼어 값을 보내지 않는다(서버는 null). anyAtMax면 맨 오른쪽 눈금도 제한 없음
// atLeast: "n 이상" 조건(예전 값을 내림으로 맞춤). yearsBefore: 슬라이더는 "n년"을 보이고 보내는 값은 yearsBefore−n(준공 연도)
export function RangeOrAny({ name, label, min, max, step, unit, ticks, value, anyAtMax, atLeast, yearsBefore, tip, children }: {
  name: string; label: string; min: number; max: number; step: number; unit: string;
  ticks: { at: number; text: string }[]; value: number | null; anyAtMax?: boolean; atLeast?: boolean; yearsBefore?: number; tip?: React.ReactNode; children?: React.ReactNode;
}) {
  const start = sliderStart(yearsBefore !== undefined && value !== null ? yearsBefore - value : value, min, max, step, atLeast);
  const [v, setV] = useState(start.v);
  const [any, setAny] = useState(start.any);
  const off = any || (anyAtMax && v === max);
  const ref = useRef<HTMLInputElement>(null);
  // name이 붙고 떨어진 뒤 진행 막대(StageProgress, form input 이벤트)가 다시 읽게 한다
  useEffect(() => { ref.current?.form?.dispatchEvent(new Event("input", { bubbles: true })); }, [off]);
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={name} className={labelClass}>{label}{tip}</label>
        <span className="text-sm font-semibold text-chb-ink" aria-live="polite">{off ? "상관없음" : `${v.toLocaleString("ko-KR")}${unit}`}</span>
      </div>
      <div className="flex items-center gap-3">
        <div className={`min-w-0 flex-1 ${any ? "opacity-40" : ""}`}>
          <input ref={ref} id={name} name={off || yearsBefore !== undefined ? undefined : name} type="range" min={min} max={max} step={step} value={v}
            onChange={(e) => { setV(Number(e.target.value)); setAny(false); }}
            className="w-full accent-chb-accent" />
          {yearsBefore !== undefined && !off && <input type="hidden" name={name} value={yearsBefore - v} />}
          <div className="relative h-4 text-xs text-chb-muted" aria-hidden>
            {ticks.map((t) => (
              <span key={t.at} className="absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0 last:-translate-x-full"
                style={{ left: `${((t.at - min) / (max - min)) * 100}%` }}>{t.text}</span>
            ))}
          </div>
        </div>
        <button type="button" aria-pressed={any} onClick={() => setAny(!any)}
          className={`shrink-0 self-start rounded-xl border-2 px-3 py-2 text-sm font-semibold transition ${any ? "border-chb-accent bg-chb-soft2 text-chb-ink" : "border-chb-line bg-white text-chb-muted hover:border-chb-accent/50"}`}>
          상관없음
        </button>
      </div>
      {/* 상관없음이면 우선순위를 고를 이유가 없다. '선호'가 켜져 보이면 조건이 걸린 것처럼 읽힌다(숨겨도 값은 보내고 서버가 무시한다) */}
      <div className={off ? "[&>[role=radiogroup]]:hidden" : ""}>{children}</div>
    </div>
  );
}
