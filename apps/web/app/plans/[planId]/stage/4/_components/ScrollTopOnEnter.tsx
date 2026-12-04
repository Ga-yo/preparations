"use client";
import { useEffect } from "react";

// 3단계 맨 아래 "4단계" 버튼으로 들어오면 스크롤이 그대로 남았다: Next는 새 화면 첫 요소가 보이면 맨 위로 올리지 않는데,
// 4단계 상세 칸이 sticky라 늘 보이는 것으로 판단한다. layout에 두어 4단계에 들어올 때 한 번만 올린다(?complex= 이동은 그대로)
export function ScrollTopOnEnter() {
  useEffect(() => { if (!location.hash) window.scrollTo(0, 0); }, []);
  return null;
}

// 좁은 화면은 상세가 후보 목록(20곳) 아래에 있다. 상세는 스트리밍이라 이동 순간엔 #complex-detail이 없어 Next가 스크롤하지 못한다.
// 로딩 칸과 상세에 두어 단지를 누르면 상세로 내려간다. 넓은 화면은 상세가 옆에 sticky라 그대로 둔다
export function ScrollToDetail() {
  useEffect(() => {
    if (location.hash === "#complex-detail" && !window.matchMedia("(min-width: 64rem)").matches)
      document.getElementById("detail-anchor")?.scrollIntoView({ block: "start" });
  }, []);
  return null;
}
