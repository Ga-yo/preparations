import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables } from "@repo/db-types";
import { z } from "zod";
import { profileNotices } from "@/lib/calc/preferences";
import { computeBudget, type BudgetInput } from "@/lib/calc/budget";
import { TAX_RATES_SOURCE } from "@/lib/calc/tax-rates";
import type { LoanProduct, LoanRule, RegulatedArea } from "@/lib/calc/types";
import { resolveRegion } from "../region";
import { defineTool, type ToolContext, type ToolResult } from "../tool";

export const STALE_DAYS = 7;
export const DEFAULT_AREA_M2 = 84;

export const day = (s: string) => Date.parse(`${s}T00:00:00Z`);

export type BudgetData = {
  profile: Tables<"financial_profiles">;
  rules: LoanRule[];
  areas: RegulatedArea[];
  products: LoanProduct[];
  as_of: Record<string, string>;
  stale: string[];
  notices: string[];
};

const must = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

// 예산 계산에 필요한 프로필·규제·상품과 기준일. 프로필이 없으면 null.
export async function loadBudgetData(supabase: SupabaseClient<Database>, planId: string, today: string): Promise<BudgetData | null> {
  // 프로필이 없으면 나머지는 버리지만, 기다리는 시간을 줄이려고 함께 부른다
  const [profileRes, rules, areas, productsRes, fresh] = await Promise.all([
    supabase.from("financial_profiles").select("*").eq("plan_id", planId).maybeSingle(),
    supabase.from("loan_rules").select("*"),
    supabase.from("regulated_areas").select("*"),
    supabase.from("loan_products").select("*"),
    supabase.from("data_freshness").select("dataset, as_of, source").in("dataset", ["loan_products:bank", "regulated_areas"]),
  ]);
  const profile = must(profileRes);
  if (!profile) return null;
  const ruleRows = must(rules) ?? [];
  const productRows = must(productsRes) ?? [];

  const f = Object.fromEntries((must(fresh) ?? []).map((x) => [x.dataset, x]));
  const as_of: Record<string, string> = { tax_rates: TAX_RATES_SOURCE.effectiveDate };
  for (const k of ["loan_products:bank", "regulated_areas"]) if (f[k]) as_of[k] = f[k].as_of;
  // loan_rules: 오늘 유효한 규칙 중 effective_date 최신 (사용 규칙만 따로 추적하지 않는 단순화)
  const valid = ruleRows.filter((r) => r.effective_date <= today && (r.end_date === null || r.end_date >= today));
  const pol = (productRows).filter((x) => x.product_type === "policy" && x.effective_date <= today && (x.end_date === null || x.end_date >= today));
  if (pol.length) as_of.policy_loans = pol.map((x) => x.data_as_of).sort().at(-1)!;
  if (valid.length) as_of.loan_rules = valid.map((r) => r.effective_date).sort().at(-1)!;

  // stale은 수집 데이터(상품)에만 적용. 법령·규칙 effective_date는 원래 오래됐을 수 있다.
  const p = as_of["loan_products:bank"];
  const stale = p && day(today) - day(p) > STALE_DAYS * 86_400_000 ? ["loan_products:bank"] : [];
  const notices = f["loan_products:bank"]?.source.startsWith("DUMMY") ? ["dummy_data:loan_products:bank"] : [];

  return { profile, rules: ruleRows, areas: must(areas) ?? [], products: productRows, as_of, stale, notices };
}

export function budgetInput(d: BudgetData, today: string, regionCode: string | null, exclusiveAreaM2: number): BudgetInput {
  const p = d.profile;
  return {
    date: today,
    cashAssets: p.cash_assets ?? 0,
    extraFunds: p.extra_funds ?? 0,
    annualIncome: p.annual_income,
    existingDebt: p.existing_debt ?? 0,
    existingAnnualPayment: p.existing_debt_annual_payment,
    ownedHouseCount: Math.max(0, p.owned_house_count - (p.selling_existing_home ? 1 : 0)), // 갈아타기면 처분할 집은 세지 않는다
    isFirstTime: p.is_first_time,
    isNewlywed: p.is_newlywed,
    hasNewborn: p.has_newborn,
    regionCode,
    exclusiveAreaM2,
    rules: d.rules,
    areas: d.areas,
    products: d.products,
  };
}

export const getBudget = defineTool({
  name: "get_budget",
  description:
    "저장된 재무 프로필로 구매 가능 예산, 대출 한도, 부대비용, 상품별 월 상환액을 계산한다. 숫자는 이 결과만 인용하고 직접 계산하지 않는다.",
  schema: z.object({
    region_name: z.string().max(50).optional().describe("희망 지역명. 코드가 아니라 이름"),
    exclusive_area_m2: z.number().positive().max(300).default(DEFAULT_AREA_M2).describe("전용면적(㎡)"),
  }),
  async run(args, ctx: ToolContext): Promise<ToolResult> {
    const { supabase, planId, today } = ctx;
    const d = await loadBudgetData(supabase, planId, today);
    if (!d) return { data: { error: "profile_missing" }, as_of: {} };

    let regionCode: string | null = null;
    if (args.region_name) {
      const r = await resolveRegion(supabase, args.region_name);
      if (r.status === "ambiguous") return { data: { error: "region_ambiguous", candidates: r.candidates }, as_of: {} };
      if (r.status === "not_found") return { data: { error: "region_not_found" }, as_of: {} };
      regionCode = r.code;
    }

    return budgetResult(d, today, regionCode, args.exclusive_area_m2 ?? DEFAULT_AREA_M2);
  },
});

function budgetResult(d: BudgetData, today: string, regionCode: string | null, areaM2: number): ToolResult {
  const result = computeBudget(budgetInput(d, today, regionCode, areaM2));
  // 1단계 목적·시기는 계산에 쓰지 않고 표시·안내만 한다 (M6)
  const summary = { purpose: d.profile.purpose, timeline: d.profile.timeline, income_is_combined: d.profile.income_is_combined };
  const notices = [...d.notices, ...profileNotices(summary)];
  // loan.amount가 0이면 binding은 자리표시값이라 LLM에 넘기지 않는다(원인은 diagnoses)
  const { binding, ...loan } = result.loan;
  return {
    data: { ...result, loan: result.loan.amount === 0 ? loan : { ...loan, binding }, profile_summary: summary },
    as_of: d.as_of,
    ...(d.stale.length && { stale: d.stale }),
    ...(notices.length && { notices }),
  };
}

// 희망 시군구(5자리)마다 예산을 계산하고, 결과가 같은 지역(규제가 같은 지역)끼리 묶는다. 프로필이 없으면 null.
export async function budgetsByRegion(
  supabase: SupabaseClient<Database>, planId: string, today: string, sigunguCodes: string[], areaM2: number | null,
): Promise<{ region_codes: string[]; budget: ToolResult }[] | null> {
  const d = await loadBudgetData(supabase, planId, today);
  if (!d) return null;
  const groups = new Map<string, { region_codes: string[]; budget: ToolResult }>();
  for (const code of sigunguCodes) {
    const budget = budgetResult(d, today, `${code.slice(0, 5)}00000`, areaM2 ?? DEFAULT_AREA_M2);
    const key = JSON.stringify(budget.data);
    const g = groups.get(key);
    if (g) g.region_codes.push(code);
    else groups.set(key, { region_codes: [code], budget });
  }
  return [...groups.values()];
}
