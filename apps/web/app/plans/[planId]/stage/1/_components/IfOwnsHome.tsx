"use client";
import { useEffect, useState } from "react";

// 보유 주택 수가 1 이상일 때만 안의 입력(갈아타기 체크)을 보인다. 숨기면 DOM에서 빠져 저장되지 않는다(서버는 false로 본다)
export function IfOwnsHome({ formId, initial, children }: { formId: string; initial: boolean; children: React.ReactNode }) {
  const [owns, setOwns] = useState(initial);
  useEffect(() => {
    const input = (document.getElementById(formId) as HTMLFormElement | null)?.elements.namedItem("owned_house_count");
    if (!(input instanceof HTMLInputElement)) return;
    const update = () => setOwns(Number(input.value) > 0);
    input.addEventListener("input", update);
    return () => input.removeEventListener("input", update);
  }, [formId]);
  return owns ? children : null;
}
