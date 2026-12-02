"use client";
import { useEffect, useRef, useState } from "react";
import { inputClass, labelClass } from "../../../_components/Field";

// 자주 가는 업무지구는 버튼, 그 외는 직접 입력. 둘 다 같은 입력칸(commute_region_name)에 쓰고 서버가 역·지역으로 인식한다
const PRESETS = ["강남역", "여의도역", "광화문역", "마곡나루역", "판교역"];
const base = (s: string) => s.replace(/\s+/g, "").replace(/역$/, "");

export function CommutePicker({ defaultValue, tip }: { defaultValue: string; tip?: React.ReactNode }) {
  const [value, setValue] = useState(defaultValue);
  const ref = useRef<HTMLInputElement>(null);
  // 버튼으로 바꾼 값도 진행 막대(form input 이벤트)가 읽게 한다
  useEffect(() => { ref.current?.form?.dispatchEvent(new Event("input", { bubbles: true })); }, [value]);
  // 저장된 광화문은 "광화문(세종문화회관)역"으로 돌아오므로 앞부분으로 맞춘다
  const on = (p: string) => value.trim() !== "" && base(value).startsWith(base(p));
  return (
    <div className="sm:col-span-2">
      <label htmlFor="commute_region_name" className={labelClass}>직장·주요 이동 지역</label>
      <div className="mb-3 flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button key={p} type="button" aria-pressed={on(p)} onClick={() => setValue(on(p) ? "" : p)}
            className={`rounded-xl border-2 px-4 py-2 text-sm font-semibold transition ${on(p) ? "border-chb-accent bg-chb-soft2 text-chb-ink" : "border-chb-line bg-white text-chb-muted hover:border-chb-accent/50"}`}>
            {p.replace(/역$/, "")}
          </button>
        ))}
      </div>
      <input ref={ref} id="commute_region_name" name="commute_region_name" value={value} maxLength={50}
        onChange={(e) => setValue(e.target.value)} placeholder="그 외: 직접 입력 (예: 서울특별시 중구 또는 시청역)" className={inputClass} />
      {tip}
    </div>
  );
}
