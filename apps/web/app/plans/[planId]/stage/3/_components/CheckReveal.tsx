"use client";
import { useState, type ReactNode } from "react";

// 체크하면 아래 칸이 나타나는 체크 카드(3단계 주차). CSS :has(:checked)만으로 숨기면 저장 후 체크된 채로 다시 그린 화면에서
// 체크를 꺼도 Chrome이 칸을 계속 보여 줘서(2026-12-08 확인) 상태로 숨긴다. 숨긴 칸의 값도 제출되므로 서버가 체크 여부로 버린다
export function CheckReveal({ name, text, defaultChecked, children }: {
  name: string; text: string; defaultChecked: boolean; children: ReactNode;
}) {
  const [on, setOn] = useState(defaultChecked);
  return (
    <div className="space-y-3">
      <label className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 ${on ? "border-chb-accent bg-chb-soft2" : "border-chb-line bg-white"}`}>
        <input name={name} type="checkbox" defaultChecked={defaultChecked} onChange={(e) => setOn(e.target.checked)} className="size-5 accent-chb-accent" />
        <span>{text}</span>
      </label>
      <div hidden={!on}>{children}</div>
    </div>
  );
}
