"use client";
import { useEffect, useState } from "react";

// 떠 있는 바가 토론 시작 버튼·질문 칩을 가리지 않게, id 요소(토론 끝)가 바 높이 위까지 올라온 뒤에만 보인다.
// 토론이 있는 화면에서만 쓴다(없으면 페이지가 바를 바로 그린다)
export function ShowAfter({ targetId, children }: { targetId: string; children: React.ReactNode }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = document.getElementById(targetId);
    if (!el) return;
    // 바(약 64px)와 아래 여백(24px)에 숨 쉴 틈을 더한 만큼 화면 아래를 잘라 본다. 위로 지나간 뒤에도 보인다
    const io = new IntersectionObserver(([e]) => setShown(e.isIntersecting || e.boundingClientRect.top < 0), { rootMargin: "0px 0px -120px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [targetId]);
  return (
    <div inert={!shown} aria-hidden={!shown} className={`transition duration-300 ${shown ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"}`}>
      {children}
    </div>
  );
}
