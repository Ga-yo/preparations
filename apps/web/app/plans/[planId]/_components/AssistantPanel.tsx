import Link from "next/link";
import { Suspense } from "react";
import { ChatPanel } from "./ChatPanel";
import { loadAssistant, runAiCheck } from "./assistant";

// 단계별 AI 점검 + 추천 질문 + 채팅(M7). 데이터는 서버에서 읽고, 점검은 버튼으로만 실행(M7-D1)
// 떠 있는 AI 버튼은 나중에 나타나도 된다: 단계 화면이 AI 데이터 조회(왕복 1번 더)를 기다리지 않게 Suspense로 감싼다
export function AssistantPanel(props: { planId: string; stage: number }) {
  return <Suspense fallback={null}><Panel {...props} /></Suspense>;
}

async function Panel({ planId, stage }: { planId: string; stage: number }) {
  // 세션 없이 계획 링크를 열면(다른 기기·쿠키 삭제) ai_checks 권한 오류가 난다. 떠 있는 AI 버튼 하나 때문에 단계 화면 전체가 오류 화면이 되지 않게 버튼만 뺀다
  const initial = await loadAssistant(planId, stage).catch((e): null => (console.error("assistant", e instanceof Error ? e.message : e), null));
  if (!initial) return (
    <p role="status" className="fixed inset-x-4 bottom-4 z-30 mx-auto max-w-md rounded-2xl bg-chb-ink px-5 py-4 text-sm text-white shadow-lg print:hidden">
      이 계획을 불러오지 못했어요. 계획은 처음 만든 브라우저에서만 열려요.{" "}
      <Link href="/" className="font-semibold underline">새로 시작하기</Link>
    </p>
  );
  async function check() {
    "use server";
    return runAiCheck(planId, stage);
  }
  return <ChatPanel planId={planId} stage={stage} initial={initial} runCheck={check} />;
}
