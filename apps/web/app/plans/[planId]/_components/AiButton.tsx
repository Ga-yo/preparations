"use client";
import { useEffect } from "react";

// 넓은 화면에서 AI 상담 버튼을 화면 안(패널 머리·제목 옆)에 둔 단계는 떠 있는 버튼을 숨긴다(globals.css, ChatPanel)
export function useHideFloatingAi() {
  useEffect(() => {
    document.documentElement.setAttribute("data-stage-form", "");
    return () => document.documentElement.removeAttribute("data-stage-form");
  }, []);
}

export function HideFloatingAi() {
  useHideFloatingAi();
  return null;
}

export function AiButton({ className }: { className: string }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event("chb:open-chat"))}
      className={`shrink-0 items-center gap-1.5 rounded-full bg-chb-soft font-semibold text-chb-accent hover:brightness-95 ${className}`}>
      <span aria-hidden="true">💬</span>AI 상담
    </button>
  );
}
