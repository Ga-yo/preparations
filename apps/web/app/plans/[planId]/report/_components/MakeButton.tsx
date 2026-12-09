"use client";
import { useFormStatus } from "react-dom";

// AI 해설까지 만드느라 10~20초 걸릴 수 있어 누르는 동안 막고 상태를 보여 준다
export function MakeButton({ again }: { again: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="rounded-full bg-chb-accent px-5 py-2.5 text-sm font-bold text-white transition hover:bg-chb-accent/90 disabled:opacity-60">
      {pending ? "AI 해설까지 만드는 중…" : again ? "다시 만들기" : "리포트 만들기"}
    </button>
  );
}
