import Link from "next/link";
import { stageTipPicks } from "../../_components/assistant";
import { TipPicks } from "../../_components/TipPanel";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { ToolResult } from "@/lib/agent/tool";
import { AssistantPanel } from "../../_components/AssistantPanel";
import { byMonthly, type ProductPayment } from "../../_components/products";
import { getBudgetForPlan } from "../1/actions";
import { DATASETS, ERRORS, NOTICES } from "../../_components/ConditionCheckCard";
import { StageTabs } from "../../_components/StageTabs";
import { favoriteComplexIds } from "../4/actions";
import { compareForPlan, debateUsedToday, parseIds, savedDebateForPlan } from "./actions";
import { DebatePanel } from "./_components/debate/DebatePanel";
import { ERROR_COPY } from "./_components/debate/copy";
import { commuteForPlan } from "../../commute-target";
import { nearestPois } from "../../nearest-pois";
import { CompareTable, type CompareData } from "./_components/CompareTable";
import { ShowAfter } from "./_components/ShowAfter";
import { LoanProductsDialog } from "./_components/LoanProducts";
import { DetailTabs } from "../4/_components/DetailTabs";

const BAR_MARKER = "report-bar"; // 떠 있는 리포트 바는 토론을 지나간 뒤에 보인다(토론 시작 버튼을 가리지 않게). 표 탭은 표가 보이면 바로

// 요청마다 쿠키·DB로 렌더하는 페이지: cacheComponents 프리렌더 대신 요청 시 렌더
export const instant = false;

const COMPARE_NOTICES: Record<string, string> = {
  ...NOTICES,
  complex_not_found: "일부 단지 정보를 찾지 못해 비교에서 뺐습니다.",
  land_share_is_average: "대지지분은 대지면적을 세대수로 나눈 평균 근사치입니다.",
  redevelopment_not_covered: "정비사업 정보는 서울시 자료만 제공합니다. 경기·인천 단지는 해당 지자체에서 확인하세요.",
};

const logError = (e: unknown) => console.error("stage5", e instanceof Error ? `${e.name}: ${e.message}` : e);

export default async function Stage5({
  params, searchParams,
}: {
  params: Promise<{ planId: string }>;
  searchParams: Promise<{ ids?: string | string[] }>;
}) {
  await connection();
  const { planId } = await params;
  if (!z.uuid().safeParse(planId).success) notFound();
  const { ids: rawIds } = await searchParams;

  const supabase = await createClient();
  const [{ data: tips }, favorites] = await Promise.all([
    supabase.from("tips").select("slug, field_key, title, body, caution").eq("stage", 5).order("sort_order"),
    favoriteComplexIds(planId).catch((e): { complex_id: number; name: string }[] => (logError(e), [])),
  ]);
  const ids = parseIds(rawIds, favorites.map((f) => f.complex_id));
  const two = ids.length >= 2;
  const [compare, budget, commute, nearest, savedDebate, used] = await Promise.all([
    ids.length >= 2 ? compareForPlan(planId, ids).catch((e): null => (logError(e), null)) : Promise.resolve<ToolResult | null | undefined>(undefined),
    getBudgetForPlan(planId).catch((e): null => (logError(e), null)),
    ids.length >= 2 ? commuteForPlan(planId).catch((e): null => (logError(e), null)) : Promise.resolve(null),
    ids.length >= 2 ? nearestPois(ids).catch((e) => (logError(e), undefined)) : Promise.resolve(undefined),
    two ? savedDebateForPlan(planId, ids).catch((e): null => (logError(e), null)) : Promise.resolve(null),
    debateUsedToday().catch((e): number => (logError(e), 0)),
  ]);
  const budgetData = budget?.data as { products?: ProductPayment[]; loan?: { amount: number } } | undefined;
  const products = byMonthly(budgetData?.products ?? []);

  const data = compare?.data as CompareData | { error: string } | undefined;
  const asOf = Object.entries(compare?.as_of ?? {});
  const stage = (n: number) => <Link href={`/plans/${planId}/stage/${n}`} className="font-semibold text-chb-accent hover:underline">{n}단계</Link>;
  const box = "rounded-3xl border border-chb-line bg-white p-6 text-chb-muted";
  const compared = data && !("error" in data) ? data.items.length : 0;
  const reportBar = (
    <Link href={`/plans/${planId}/report`}
      className="flex items-center gap-5 whitespace-nowrap rounded-full bg-chb-ink py-2.5 pr-2.5 pl-7 text-white shadow-[0_18px_40px_-12px_rgba(20,32,26,0.55)] transition hover:-translate-y-0.5">
      <span>
        <span className="block text-xs text-white/70">확인 서류와 구매 절차까지 담아요</span>
        <span className="block text-lg font-bold">구매 검토 리포트 만들기</span>
      </span>
      <span aria-hidden="true" className="grid size-11 place-items-center rounded-full bg-white/15 text-lg">→</span>
    </Link>
  );
  const tablePanel = data && !("error" in data) && (
    // 표 탭의 표식은 맨 위: 표가 보이면 바로 리포트 바를 띄운다
    <>
      <span data-show-after={BAR_MARKER} aria-hidden="true" className="block" />
      {compare?.stale?.length ? <p role="alert" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">{compare.stale.map((k) => DATASETS[k] ?? k).join(", ")} 데이터가 오래됐어요. 아래 기준일을 확인해 주세요.</p> : null}
      <CompareTable planId={planId} data={data} tips={tips ?? []} commute={commute} nearest={nearest} products={products.length > 0} />
      {!!compare?.notices?.filter((n) => COMPARE_NOTICES[n]).length && (
        <ul className="list-disc space-y-1 pl-5 text-xs text-chb-muted">
          {compare.notices.filter((n) => COMPARE_NOTICES[n]).map((n) => <li key={n}>{COMPARE_NOTICES[n]}</li>)}
        </ul>
      )}
      {asOf.length > 0 && <p className="text-xs text-chb-muted">데이터 기준일: {asOf.map(([k, v]) => `${DATASETS[k] ?? k} ${v}`).join(" · ")}</p>}
    </>
  );
  const tipPicks = stageTipPicks(planId, 5).catch((e): null => (console.error("tip picks failed", e), null)); // 기다리지 않는다: TIP만 나중에 나타난다
  return (
    <TipPicks value={tipPicks}>
    <div className="flex-1 bg-chb-soft2 pb-28">
      <StageTabs planId={planId} current={5} />
      <main className="mx-auto w-full max-w-6xl space-y-8 px-6 py-10">
        <section className="space-y-4" aria-label="관심 단지 비교">
          <h1 className="font-display text-3xl font-black tracking-tight text-chb-ink">5단계. 비교하고 결정하기</h1>
          {favorites.length >= 2 && (
            <p className="-mt-2 text-lg text-chb-muted">
              관심 단지 <b className="text-chb-ink">{favorites.length}곳</b>{compared ? <>{compared < favorites.length && <> 중 {compared}곳</>}을 나란히 비교해요</> : null}.
            </p>
          )}

          {favorites.length < 2 ? (
            <div className={box}>
              <p className="font-display text-2xl font-black text-chb-ink">{ERROR_COPY.need_two_or_more.title}</p>
              <p className="mt-2">{ERROR_COPY.need_two_or_more.body}</p>
              <Link href={`/plans/${planId}/stage/4`} className="mt-4 inline-block rounded-full bg-chb-accent px-6 py-3 font-bold text-white hover:bg-chb-accent/90">{ERROR_COPY.need_two_or_more.cta}</Link>
            </div>
          ) : (
            <form method="get" className="rounded-3xl border border-chb-line bg-white p-6" aria-label="비교할 관심 단지 선택">
              <p className="font-semibold text-chb-ink">비교할 관심 단지 <span className="font-normal text-chb-muted">· 최대 4곳, 더 고르면 앞의 4곳만 비교해요</span></p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {favorites.map((f) => (
                  <label key={f.complex_id} className="flex cursor-pointer items-center gap-2 rounded-full border-2 border-chb-line bg-white px-4 py-2 text-sm font-semibold transition hover:border-chb-accent/50 has-checked:border-chb-accent has-checked:bg-chb-soft2 has-focus-visible:ring-4 has-focus-visible:ring-chb-accent-soft">
                    <input type="checkbox" name="ids" value={f.complex_id} defaultChecked={ids.includes(f.complex_id)} className="size-4 accent-chb-accent" />
                    {f.name}
                  </label>
                ))}
                <button type="submit" className="rounded-full bg-chb-accent px-5 py-2 text-sm font-bold text-white transition hover:bg-chb-accent/90">비교하기</button>
              </div>
            </form>
          )}

          {favorites.length >= 2 && (
            compare === undefined ? (
              <p className={box}>비교할 단지를 2곳 이상 골라 주세요.</p>
            ) : !data ? (
              <p role="alert" className={box}>비교 결과를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.</p>
            ) : "error" in data ? (
              <p className={box}>
                {data.error === "need_two_or_more" ? <>비교할 수 있는 단지가 2개 미만입니다. {stage(4)}에서 관심 단지를 더 저장하세요.</>
                  : <>{ERRORS[data.error] ?? "비교 결과를 불러오지 못했어요."} {stage(2)} · {stage(3)}에서 입력하세요.</>}
              </p>
            ) : (
              data.debate ? (
                // 토론과 표는 같은 데이터를 다른 방식으로 보여 준다: 쌓지 않고 탭으로 하나씩
                <DetailTabs label="비교 방식" tabClassName="h-12 px-5 text-base" panelClassName="space-y-4 pt-6" tabs={[
                  { key: "debate", label: "AI 전문가 토론", content: <>
                    <DebatePanel key={ids.join(",")} planId={planId} input={data.debate} saved={savedDebate} used={used} products={products.length > 0} />
                    <span data-show-after={BAR_MARKER} aria-hidden="true" className="block" />
                  </> },
                  { key: "table", label: "항목별 비교", content: tablePanel },
                ]} />
              ) : tablePanel
            )
          )}
        </section>

      </main>
      {products.length > 0 && (
        <LoanProductsDialog products={products} loanAmount={budgetData?.loan?.amount ?? 0}
          dummy={!!budget?.notices?.includes("dummy_data:loan_products:bank")} asOf={budget?.as_of["loan_products:bank"]} />
      )}
      <AssistantPanel planId={planId} stage={5} />
      <div className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2">
        {data && !("error" in data) && data.debate ? <ShowAfter marker={BAR_MARKER}>{reportBar}</ShowAfter> : reportBar}
      </div>
    </div>
    </TipPicks>
  );
}

