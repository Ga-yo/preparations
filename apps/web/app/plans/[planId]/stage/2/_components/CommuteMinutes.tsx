"use client";
import { useEffect, useRef, useState } from "react";
import { inputClass, labelClass } from "../../../_components/Field";

// 자주 고르는 출퇴근 시간은 버튼, 그 외는 직접 입력. 왼쪽 업무지구 버튼 줄과 모양·높이를 맞춘다
const PRESETS: [number, string][] = [[30, "30분"], [45, "45분"], [60, "1시간"], [90, "1시간 30분"]];

export function CommuteMinutes({ defaultValue, tip }: { defaultValue: number | null | undefined; tip?: React.ReactNode }) {
  const [value, setValue] = useState(defaultValue == null ? "" : String(defaultValue));
  const ref = useRef<HTMLInputElement>(null);
  // 버튼으로 바꾼 값도 입력 요약·진행 막대(form input 이벤트)가 읽게 한다
  useEffect(() => { ref.current?.form?.dispatchEvent(new Event("input", { bubbles: true })); }, [value]);
  return (
    <div>
      <label htmlFor="commute_minutes_max" className={labelClass}>희망 출퇴근 시간 (편도){tip}</label>
      <div className="mb-3 flex flex-wrap gap-2">
        {PRESETS.map(([m, text]) => {
          const on = value === String(m);
          return (
            <button key={m} type="button" aria-pressed={on} onClick={() => setValue(on ? "" : String(m))}
              className={`rounded-xl border-2 px-4 py-2 text-sm font-semibold transition ${on ? "border-chb-accent bg-chb-soft2 text-chb-ink" : "border-chb-line bg-white text-chb-muted hover:border-chb-accent/50"}`}>
              {text}
            </button>
          );
        })}
      </div>
      <div className="relative">
        <input ref={ref} id="commute_minutes_max" name="commute_minutes_max" type="number" min={10} max={180} step={1}
          value={value} onChange={(e) => setValue(e.target.value)} placeholder="그 외: 직접 입력"
          className={`${inputClass} pr-12 text-right tabular-nums`} />
        <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm text-chb-muted">분</span>
      </div>
    </div>
  );
}
