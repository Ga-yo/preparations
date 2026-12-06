import type { Fit } from "@/lib/calc/fit";
import { CONDITION_LABELS } from "../../../_components/ConditionCheckCard";
import { budgetBadge, unmetKeys } from "./fit-chips";

const label = (k: string) => CONDITION_LABELS[k] ?? k;

export function FitChips({ fit }: { fit: Fit }) {
  const b = budgetBadge(fit.within_budget);
  return (
    <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
      <span className={`rounded-full px-2.5 py-1 ${b.cls}`}>{b.text}</span>
      {fit.met.map((k) => <span key={k} className="rounded-full bg-chb-soft px-2.5 py-1 text-chb-accent">충족 {label(k)}</span>)}
      {unmetKeys(fit).map((k) => <span key={k} className="rounded-full bg-chb-line px-2.5 py-1 text-chb-muted">맞지 않음 {label(k)}</span>)}
      {fit.missing.map((k) => <span key={k} className="rounded-full border border-dashed border-chb-muted/50 px-2.5 py-1 text-chb-muted">데이터 없음 {label(k)}</span>)}
    </div>
  );
}

// 단지 상세 머리: 칩 전부는 목록 카드에 있으니 한 줄로 적합도·예산·맞지 않는 조건 수만
export function FitSummary({ fit, score }: { fit: Fit; score: string }) {
  const b = budgetBadge(fit.within_budget);
  const unmet = unmetKeys(fit).map(label);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold whitespace-nowrap sm:flex-nowrap">
      <span className="rounded-full bg-chb-accent px-2.5 py-1 font-bold text-white">적합도 {score}</span>
      <span className={`rounded-full px-2.5 py-1 ${b.cls}`}>{b.text}</span>
      {unmet.length > 0 && (
        <span title={unmet.join(", ")} className="rounded-full bg-chb-line px-2.5 py-1 text-chb-muted">
          맞지 않음 {unmet.length}개<span className="sr-only">: {unmet.join(", ")}</span>
        </span>
      )}
    </div>
  );
}
