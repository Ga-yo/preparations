"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { RankedComplex } from "@/lib/calc/fit";
import type { InvestMap } from "../actions";
import { AiLoader } from "../../../_components/AiLoader";
import { useFavorites } from "./Favorites";
import { InvestView } from "./InvestView";

type View = "list" | "invest";
const KEY = "stage4-view";

// 고른 보기는 브라우저에만 기억한다. 저장소가 막혀도 이번 화면에서는 고른 값(memory)으로 동작한다
let memory: View | null = null;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const readView = (): View => {
  if (memory) return memory;
  try { return localStorage.getItem(KEY) === "invest" ? "invest" : "list"; } catch { return "list"; }
};
const writeView = (v: View) => {
  memory = v;
  try { localStorage.setItem(KEY, v); } catch { /* 기억만 못 한다 */ }
  listeners.forEach((f) => f());
};

export function ViewToggle({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  const btn = (v: View, text: string) => (
    <button type="button" aria-pressed={view === v} onClick={() => onChange(v)}
      className={`rounded-full px-4 py-2 text-sm font-semibold transition ${view === v ? "bg-white text-chb-ink shadow-[0_1px_3px_rgba(0,0,0,0.08)]" : "text-chb-muted hover:text-chb-ink"}`}>
      {text}
    </button>
  );
  return <div role="group" aria-label="후보 보기 방식" className="inline-flex gap-1 rounded-full bg-chb-soft p-1">{btn("list", "리스트로 보기")}{btn("invest", "투자지표로 보기")}</div>;
}

export function Stage4Views({ planId, total, withinBudget = null, priced = total, months, list, asOf, loadInvest, loadInvestRows }: {
  planId: string; total: number; withinBudget?: number | null; months: number; list: ReactNode; asOf?: ReactNode;
  priced?: number; // 시세와 예산을 둘 다 아는 후보 수. 희망 면적 거래가 없는 후보는 예산과 비교할 수 없다
  loadInvest: (favoriteIds: number[]) => Promise<InvestMap | null>; loadInvestRows: (offset: number) => Promise<RankedComplex[]>;
}) {
  // 서버 렌더는 list, 브라우저에서는 기억한 보기
  const view = useSyncExternalStore(subscribe, readView, () => "list" as const);
  const [invest, setInvest] = useState<{ key: string; data: InvestMap } | null | "error">(null);
  const pending = useRef(false);
  // 관심 단지가 바뀌면 묶음 맨 앞 순서가 달라지므로 다시 받는다(저장 응답을 기다리지 않게 화면의 관심 단지 id를 보낸다)
  const { favs } = useFavorites();
  const favKey = favs.map((f) => f.complex_id).join(",");
  useEffect(() => {
    const stale = invest === null || (invest !== "error" && invest.key !== favKey);
    if (view !== "invest" || !stale || pending.current) return;
    pending.current = true;
    const ids = favs.map((f) => f.complex_id);
    loadInvest(ids).then((d) => setInvest(d ? { key: favKey, data: d } : "error"), () => setInvest("error"))
      .finally(() => { pending.current = false; });
  }, [view, invest, favKey, favs, loadInvest]);
  const change = (v: View) => { writeView(v); if (invest === "error") setInvest(null); };
  const n = <b className="text-chb-ink">{total.toLocaleString("ko-KR")}곳</b>;
  return (
    <>
      <p className="-mt-2 text-base text-chb-muted">
        {view === "list"
          ? <>필수 조건을 통과한 {n} 중 적합도 순으로 보여 드려요. 적합도는 예산 여유, 선호 조건, 2단계에서 고른 중요도로 후보끼리 비교한 점수예요. 아래로 내리면 더 불러와요. 마음에 드는 단지는 ☆를 눌러 관심 단지로 모아 두세요.</>
          : <>필수 조건을 통과한 {n}이에요. 투자지표로 보면 용적률과 연식으로 나눠, 재건축 여유가 큰 순서로 보여 드려요.</>}
      </p>
      {/* 목록 칩만으로는 후보 전체가 예산 밖인지 알 수 없다 */}
      {withinBudget === 0 && priced > 0 ? (
        <p className="-mt-2 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
          {priced < total ? <>시세를 아는 후보 {priced.toLocaleString("ko-KR")}곳(전체 {total.toLocaleString("ko-KR")}곳)</> : <>후보 {total.toLocaleString("ko-KR")}곳</>} 모두 중위가가 내 예산(지역별 대출 규제 반영)을 넘어요. <Link href={`/plans/${planId}/stage/2`} className="font-semibold underline">2단계</Link>에서 면적을 줄이거나 다른 지역을 더해 보세요.
        </p>
      ) : withinBudget !== null && withinBudget > 0 && (
        <p className="-mt-2 text-sm text-chb-muted">그중 중위가가 예산 안인 단지는 <b className="text-chb-ink">{withinBudget.toLocaleString("ko-KR")}곳</b>이에요.</p>
      )}
      {/* 목록이 무한 스크롤이라 아래에 두면 닿지 않는다 */}
      <p className="-mt-2 text-xs text-chb-muted">중위가는 최근 {months}개월 이 단지 아파트 매매 실거래가(희망 면적, 해제 신고·직거래 제외) 기준입니다.{asOf}</p>
      <ViewToggle view={view} onChange={change} />
      {view === "list" ? list
        : invest === null ? <div className="rounded-3xl border border-chb-line bg-white p-6"><AiLoader size="lg" text="투자 관점 지도를 그리고 있어요" hint="용적률과 연식으로 후보를 사분면에 나누는 중이에요." /></div>
        : invest === "error" ? <p role="alert" className="rounded-3xl border border-chb-line bg-white p-6 text-chb-muted">투자 관점 지도를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.</p>
        : <InvestView key={invest.key} planId={planId} data={invest.data} loadRows={loadInvestRows} />}
    </>
  );
}
