import { Suspense } from "react";
import { ChatPanel } from "./ChatPanel";
import { loadAssistant, runAiCheck } from "./assistant";

// 단계별 AI 점검 + 추천 질문 + 채팅(M7). 데이터는 서버에서 읽고, 점검은 버튼으로만 실행(M7-D1)
// 떠 있는 AI 버튼은 나중에 나타나도 된다: 단계 화면이 AI 데이터 조회(왕복 1번 더)를 기다리지 않게 Suspense로 감싼다
export function AssistantPanel(props: { planId: string; stage: number }) {
  return <Suspense fallback={null}><Panel {...props} /></Suspense>;
}

async function Panel({ planId, stage }: { planId: string; stage: number }) {
  const initial = await loadAssistant(planId, stage);
  async function check() {
    "use server";
    return runAiCheck(planId, stage);
  }
  return <ChatPanel planId={planId} stage={stage} initial={initial} runCheck={check} />;
}
