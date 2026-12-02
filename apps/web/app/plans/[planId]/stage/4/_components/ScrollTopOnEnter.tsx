"use client";
import { useEffect } from "react";

// 3단계 맨 아래 "4단계" 버튼으로 들어오면 스크롤이 그대로 남았다: Next는 새 화면 첫 요소가 보이면 맨 위로 올리지 않는데,
// 4단계 상세 칸이 sticky라 늘 보이는 것으로 판단한다. layout에 두어 4단계에 들어올 때 한 번만 올린다(?complex= 이동은 그대로)
export function ScrollTopOnEnter() {
  useEffect(() => { if (!location.hash) window.scrollTo(0, 0); }, []);
  return null;
}
