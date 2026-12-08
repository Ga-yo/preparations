import { stageTipPicks } from "../../_components/assistant";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { kstToday } from "@/lib/agent/orchestrator";
import { AssistantPanel } from "../../_components/AssistantPanel";
import { CheckCard, labelClass, PrioritySwitch, Section, ToggleChips, UnitInput } from "../../_components/Field";
import { RangeOrAny } from "../../_components/RangeOrAny";
import { CONDITION_LABELS, ConditionCheckCard } from "../../_components/ConditionCheckCard";
import { StageForm } from "../../_components/StageForm";
import { StageHeading } from "../../_components/StageHeading";
import { StageProgress } from "../../_components/StageProgress";
import { StageTabs } from "../../_components/StageTabs";
import { TipPanel, TipPicks } from "../../_components/TipPanel";
import { CheckReveal } from "./_components/CheckReveal";
import { checkConditionsForPlan, parsePrefill, PRIORITY_KEYS, saveStage3Conditions } from "./actions";

const LABELS: Record<string, string> = {
  housing_types: "주택 유형", rooms_min: "방 개수(1~10)", baths_min: "욕실 개수(1~5)",
  approval_year_min: "연식", household_count_min: "세대수", parking_per_household_min: "세대당 주차(0~5대)",
  station_distance_max_m: "지하철역까지 직선거리(0~2,000m, 100m 단위)", elementary_distance_max_m: "초등학교까지 직선거리(0~2,000m, 100m 단위)", floor_area_ratio_max: "용적률",
  ...Object.fromEntries(PRIORITY_KEYS.map((k) => [`priority.${k}`, `${CONDITION_LABELS[k]} 우선순위`])),
  plan: "계획(접근 권한 없음 또는 존재하지 않음)",
};
const TYPES = { apartment: "아파트", officetel: "오피스텔", row_house: "연립·다세대" } as const;
// 요청마다 쿠키·DB로 렌더하는 페이지: cacheComponents 프리렌더 대신 요청 시 렌더
export const instant = false;

export default async function Stage3({
  params, searchParams,
}: {
  params: Promise<{ planId: string }>;
  searchParams: Promise<{ prefill?: string }>;
}) {
  await connection();
  const { planId } = await params;
  const prefill = parsePrefill((await searchParams).prefill);
  if (!z.uuid().safeParse(planId).success) notFound();
  const supabase = await createClient();
  const [{ data: c }, { data: tips }, check, { data: plan }] = await Promise.all([
    supabase.from("condition_sets").select("*").eq("plan_id", planId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("tips").select("slug, field_key, title, body, caution").eq("stage", 3).order("sort_order"),
    checkConditionsForPlan(planId),
    supabase.from("plans").select("current_stage").eq("id", planId).maybeSingle(),
  ]);
  const t = tips ?? [];
  const priorities = { ...(c?.priorities ?? {}) as Record<string, string>, ...(prefill && { [prefill.key]: prefill.value }) };

  async function save(form: FormData): Promise<string[]> {
    "use server";
    const r = await saveStage3Conditions(planId, form);
    if (!r.ok) return Object.keys(r.fieldErrors);
    revalidatePath(`/plans/${planId}/stage/3`); // 새 condition_set으로 다시 그린다. 도착은 StageForm이 resultKey(c.id)로 확인한다
    return [];
  }

  const FORM_ID = "stage3-form";
  // TIP은 칸 이름 옆에 붙인다(한 줄을 따로 차지하지 않게)
  const tip = (key: string) => <TipPanel tips={t} fieldKey={key} inline />;
  const prio = (key: string) => <PrioritySwitch name={`priority.${key}`} label={`${CONDITION_LABELS[key]} 우선순위`} value={priorities[key]} />;
  const unitField = (name: string, label: string, unit: string, v: number | null | undefined, min: number, max: number, step = 1, priorityKey?: string) => (
    <div>
      <label htmlFor={name} className={labelClass}>{label}{tip(name)}</label>
      <UnitInput id={name} unit={unit} defaultValue={v} min={min} max={max} step={step} />
      {priorityKey && prio(priorityKey)}
    </div>
  );
  const thisYear = Number(kstToday().slice(0, 4));
  const areaText = c?.area_min == null && c?.area_max == null ? null : `전용 ${c?.area_min ?? ""}~${c?.area_max ?? ""}㎡`;

  const cd = check.data as { conflicts?: unknown[]; counts?: { must: number } };
  // 점검은 2단계 조건만으로도 돌아가므로, 3단계를 한 번 저장(current_stage ≥ 3)하기 전에는 결과 패널을 띄우지 않는다(1·2단계처럼)
  const resultLabel = cd.counts && (plan?.current_stage ?? 0) >= 3 ? `충돌 ${cd.conflicts?.length ? `${cd.conflicts.length}건` : "없음"} · 필수 충족 ${cd.counts.must.toLocaleString("ko-KR")}곳` : undefined;

  const tipPicks = stageTipPicks(planId, 3).catch((e): null => (console.error("tip picks failed", e), null)); // 기다리지 않는다: TIP만 나중에 나타난다
  return (
    <TipPicks value={tipPicks}>
    <div className="chb-stage-bg flex-1 pb-28">
      <StageTabs planId={planId} current={3} />
      <main className="mx-auto w-full max-w-6xl px-6 py-10">
        <StageForm
          id={FORM_ID} submitLabel="저장하고 조건 점검" progress={<StageProgress key={`${c?.id ?? "new"}-${prefill?.key ?? ""}`} formId={FORM_ID} stage={3} areaText={areaText} />} title="3단계. 주택 선택 기준" labels={LABELS} action={save}
          heading={
            <StageHeading n={3} name="주택 조건" desc="조건마다 필수·선호·상관없음을 고르세요. 필수 조건끼리 부딪히면 점검 결과에서 알려 드려요.">
              원하는 집의 <em>조건</em>을 정해요.
            </StageHeading>
          }
          result={<ConditionCheckCard result={check} flat />} resultKey={c?.id} resultLabel={resultLabel}
          resultTitle="조건 점검 결과" resultCaption="조건 점검 보기"
          next={{ href: `/plans/${planId}/stage/4`, label: "4단계" }}
          pendingText="저장하고 조건을 점검하는 중이에요…"
        >
          {prefill && (
            <p role="status" className="rounded-2xl bg-amber-50 p-4 text-amber-900">
              AI 점검 제안으로 「{CONDITION_LABELS[prefill.key]}」 우선순위를 「{({ must: "필수", prefer: "선호", ignore: "상관없음" } as const)[prefill.value]}」으로 미리 골라 두었어요. 저장해야 반영됩니다.
            </p>
          )}
          {/* 저장되면 새 condition_set(또는 다른 AI 제안)으로 입력칸만 다시 마운트한다(폼 상태·팝업은 유지) */}
          <div key={`${c?.id ?? "new"}-${prefill?.key ?? ""}`} className="space-y-8">
            <Section n={1} heading="주택 기본 조건" desc="어떤 집을 찾는지 기본부터 정해요. 가격은 1단계 예산, 면적은 2단계 값으로 따져요.">
              <ToggleChips name="housing_types" legend="주택 유형" values={c?.housing_types ?? []} options={TYPES} tip={tip("housing_types")} />
              <div className="grid gap-6 sm:grid-cols-2">
                {unitField("rooms_min", "방 개수 (최소)", "개", c?.rooms_min, 1, 10)}
                {unitField("baths_min", "욕실 개수 (최소)", "개", c?.baths_min, 1, 5)}
              </div>
            </Section>
            <Section n={2} heading="단지 조건" desc="단지의 나이와 규모, 주차 여건을 정해요. 입력한 조건은 꼭 맞아야 하는 필수 조건으로 보고 후보를 걸러요.">
              {/* 연식은 "n년 이하"로 보이고 준공 연도(올해−n 이후)로 저장한다 */}
              <RangeOrAny name="approval_year_min" label="연식" unit="년 이하" min={5} max={40} step={5} yearsBefore={thisYear} value={c?.approval_year_min ?? null}
                tip={tip("approval_year_min")} ticks={[5, 10, 20, 30, 40].map((at) => ({ at, text: `${at}년` }))} />
              <RangeOrAny name="household_count_min" label="세대수" unit="세대 이상" min={100} max={1000} step={100} atLeast value={c?.household_count_min ?? null}
                tip={tip("household_count_min")} ticks={[100, 300, 500, 700, 1000].map((at) => ({ at, text: `${at.toLocaleString("ko-KR")}` }))} />
              {/* 주차(2단계에서 옮김, 2026-12-08): 체크하면 대수 칸이 나타난다 */}
              <CheckReveal name="parking_required" text="주차 공간이 필요합니다" defaultChecked={!!c?.parking_required || c?.parking_per_household_min != null}>
                <div className="sm:w-1/2">
                  {unitField("parking_per_household_min", "세대당 주차 대수", "대 이상", c?.parking_per_household_min, 0, 5, 0.1)}
                  <p className="mt-2 text-sm text-chb-muted">비워 두면 세대당 1대 이상인 단지를 먼저 보여 드려요(선호). 숫자를 넣으면 꼭 맞아야 하는 필수 조건이 돼요.</p>
                </div>
              </CheckReveal>
            </Section>
            <Section n={3} heading="주택 가치 조건" desc="재건축·재개발 가능성을 볼 때 참고하는 지표예요. 용적률을 정하면 꼭 맞아야 하는 필수 조건으로 후보를 걸러요.">
              <RangeOrAny name="floor_area_ratio_max" label="용적률" unit="% 이하" min={0} max={800} step={100} anyAtMax value={c?.floor_area_ratio_max ?? null} tip={tip("floor_area_ratio_max")}
                ticks={[0, 100, 300, 500, 700].map((at) => ({ at, text: `${at}%` })).concat({ at: 800, text: "최대" })}>
                {/* 출처: 서울시 도시계획조례 일부개정 공포·시행(2025.3.27), 내 손안에 서울 2025.3.27 보도 */}
                <p className="mt-2 rounded-xl bg-chb-soft2 p-3 text-sm text-chb-ink">
                  서울 준공업지역은 2025년 3월 조례 개정으로 아파트 용적률 상한이 최대 400%로 올랐어요. 흔히 말하는 &lsquo;용적률 200%대 초반&rsquo; 기준은 일반주거지역 이야기라, 준공업 단지까지 보려면 400% 이하로 두는 걸 추천해요.
                </p>
              </RangeOrAny>
              <p className="flex flex-wrap items-center gap-2 text-sm text-chb-muted">대지지분은 조건으로 거르지 않고 4·5단계에서 단지 평균값으로 보여 드려요.{tip("land_share")}</p>
              <CheckCard name="redevelopment_interest" text="재건축·재개발 가능성에 관심이 있습니다" defaultChecked={!!c?.redevelopment_interest} tip={tip("redevelopment_interest")} />
            </Section>
            <Section n={4} heading="교통·교육 조건" desc="단지에서 직선거리로 따져요. 실제 걷는 거리는 더 길어요.">
              {([["station_distance_max", "지하철역까지", c?.station_distance_max_m], ["elementary_distance_max", "초등학교까지", c?.elementary_distance_max_m]] as const).map(([key, label, v]) => (
                <RangeOrAny key={key} name={`${key}_m`} label={label} tip={tip(`${key}_m`)} unit="m 이내" min={100} max={2000} step={100} value={v ?? null}
                  ticks={[100, 500, 1000, 1500, 2000].map((at) => ({ at, text: `${at.toLocaleString("ko-KR")}m` }))}>
                  {prio(key)}
                </RangeOrAny>
              ))}
            </Section>
          </div>
        </StageForm>
      </main>
      {/* 오른쪽 칸은 결과 패널, AI 상담은 화면 구석에 떠 있는 버튼 */}
      <AssistantPanel planId={planId} stage={3} />
    </div>
    </TipPicks>
  );
}
