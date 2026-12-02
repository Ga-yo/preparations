"use client";
import { useEffect, useState } from "react";

// 떠 있는 바가 토론 시작 버튼·질문 칩을 가리지 않게, 표식(data-show-after=marker) 중 하나가 바 높이 위까지 올라온 뒤에만 보인다.
// 표식은 탭마다 하나씩 둔다: 숨긴 탭의 표식은 교차하지 않고 top이 0이라 바를 띄우지 않는다
export function ShowAfter({ marker, children }: { marker: string; children: React.ReactNode }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const els = document.querySelectorAll(`[data-show-after="${marker}"]`);
    if (!els.length) return;
    const passed = new Map<Element, boolean>();
    // 바(약 64px)와 아래 여백(24px)에 숨 쉴 틈을 더한 만큼 화면 아래를 잘라 본다. 위로 지나간 뒤에도 보인다
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) passed.set(e.target, e.isIntersecting || e.boundingClientRect.top < 0);
      setShown([...passed.values()].some(Boolean));
    }, { rootMargin: "0px 0px -120px 0px" });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [marker]);
  return (
    <div inert={!shown} aria-hidden={!shown} className={`transition duration-300 ${shown ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"}`}>
      {children}
    </div>
  );
}
