"use client";
import { useEffect, useState } from "react";
import { formValues } from "./StageForm";
import { readStage3, STAGE3_KEYS } from "../stage/3/_components/readStage3";

type Progress = { filled: number; total: number };

const filledText = (v: FormDataEntryValue | null) => String(v ?? "").replace(/,/g, "").trim() !== "";

// 1단계: 사용자가 직접 채워야 하는 칸만 센다(목적·시기·현금·소득, 부채 체크 시 부채 두 칸). 추가 자금(선택)과 기본값 0인 주택 수는 빼서 처음 0, 다 채우면 꽉 찬다
function stage1(f: FormData): Progress {
  const keys = ["purpose", "timeline", "cash_assets", "annual_income", ...(f.has("has_debt") ? ["existing_debt", "existing_debt_annual_payment"] : [])];
  const items = keys.map((k) => filledText(f.get(k)));
  return { filled: items.filter(Boolean).length, total: items.length };
}

// 2단계: 지역·출퇴근 지역·출퇴근 시간·교육·편의시설·거주 인원·면적 7개
function stage2(f: FormData): Progress {
  const items = [f.getAll("sigungu_codes").length > 0 || filledText(f.get("dong_names")), filledText(f.get("commute_region_name")),
    filledText(f.get("commute_minutes_max")), filledText(f.get("school_importance")), filledText(f.get("infra_importance")),
    filledText(f.get("household_size")), filledText(f.get("area_min")) || filledText(f.get("area_max"))];
  return { filled: items.filter(Boolean).length, total: items.length };
}

const STAGE3_TOTAL = STAGE3_KEYS.length; // 우선순위를 고를 수 있는 조건 수

// 입력하는 대로 채워지는 진행 막대. 폼 밖(결과 패널)에서도 formId로 폼을 읽는다
export function StageProgress({ formId, stage, areaText = null }: { formId: string; stage: 1 | 2 | 3; areaText?: string | null }) {
  const [p, setP] = useState<(Progress & { must?: number }) | null>(null);
  useEffect(() => {
    const form = document.getElementById(formId) as HTMLFormElement | null;
    if (!form) return;
    const update = () => {
      if (stage === 3) {
        const s = readStage3(formValues(form), areaText);
        // 면적은 2단계 값이라 여기서 채울 수 없다: 2단계에 없으면 전체에서 뺀다(그대로 두면 다 넣어도 막대가 안 찬다)
        setP({ filled: s.conds.length, total: STAGE3_TOTAL - (areaText ? 0 : 1), must: s.conds.filter((c) => c.priority === "must").length });
      } else setP((stage === 1 ? stage1 : stage2)(formValues(form)));
    };
    // 첫 값은 폼 기본값에서 읽는다(외부 DOM 읽기라 렌더 중에 할 수 없어 다음 틱에 반영)
    const t = setTimeout(update, 0);
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    return () => { clearTimeout(t); form.removeEventListener("input", update); form.removeEventListener("change", update); };
  }, [formId, stage, areaText]);

  const filled = p?.filled ?? 0, total = p?.total ?? (stage === 1 ? 4 : stage === 2 ? 7 : STAGE3_TOTAL);
  const label = stage === 3 ? `조건 ${filled}/${total}개 입력${p?.must ? ` · 필수 ${p.must}개` : ""}` : `입력 진행 ${filled}/${total}`;
  return (
    <div>
      <p className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold text-chb-ink">{label}</span>
        {stage === 3 && <span className="text-xs text-chb-muted">필요한 조건만 넣어도 돼요</span>}
      </p>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={filled}
        className="mt-2 h-1.5 rounded-full bg-chb-line">
        <div className="h-full rounded-full bg-chb-accent transition-all" style={{ width: `${(filled / total) * 100}%` }} />
      </div>
    </div>
  );
}
