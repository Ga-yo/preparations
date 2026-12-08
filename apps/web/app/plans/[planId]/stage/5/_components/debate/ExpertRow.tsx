"use client";
// 전문가 한 줄 + 펼친 내용(한마디 → 상세 표 → (투자) 지도 → 근거 → 반박 스레드 → 아쉬운 점). 스펙 8장, Figma 90:374·117:981
import type { DebateInput } from "@/lib/agent/debate/input";
import type { ExpertResult, RebuttalResult } from "@/lib/agent/debate/run-debate";
import { cleanSentence, METRICS, METRIC_KEYS, type ExpertId, type Label } from "@/lib/calc/debate";
import { classifyQuadrant, type InvestPoint } from "@/lib/calc/quadrant";
import { AiLoader } from "../../../../_components/AiLoader";
import { COMPLEX_COLOR, InvestMap } from "../../../../_components/InvestMap";
import { PANEL } from "@/lib/agent/debate/panel";
import { LoanProductsButton, ProductPaymentLine } from "../LoanProducts";
import { allWrongCopy, claimChip, formatMetric, isBest, rebuttalHeadline } from "./copy";

export const shortName = (name: string) => name.replace(/아파트$/, "");

export function Badge({ label, size = 5 }: { label: Label; size?: number }) {
  return <span className="grid shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: COMPLEX_COLOR[label], width: size * 4, height: size * 4 }}>{label}</span>;
}

export function Dots({ n }: { n: number }) {
  return (
    <span className="flex items-center gap-1" aria-label={`발언권 ${n}`}>
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className={`size-2 rounded-full ${i <= n ? "bg-chb-accent" : "bg-chb-line"}`} />)}
    </span>
  );
}

const Chip = ({ text }: { text: string }) => (
  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${text.startsWith("✓") ? "bg-chb-accent-soft text-chb-accent" : "bg-red-50 text-red-600"}`}>{text}</span>
);

function DetailTable({ expert, input, products }: { expert: ExpertId; input: DebateInput; products: boolean }) {
  const metrics = METRIC_KEYS.filter((m) => METRICS[m].expert === expert);
  return (
    <div className="overflow-x-auto rounded-2xl border border-chb-line bg-white">
      <table className="w-full min-w-[28rem] text-sm">
        <thead><tr className="text-left text-xs text-chb-muted">
          <th scope="col" className="p-3 font-normal">{PANEL[expert].name} 상세 · 실제 데이터로 계산했어요</th>
          {input.labels.map((l) => <th key={l} scope="col" className="p-3"><span className="flex items-center gap-1.5 font-semibold text-chb-ink"><Badge label={l} />{shortName(input.names[l])}</span></th>)}
        </tr></thead>
        <tbody>
          {metrics.map((m) => {
            return (
              <tr key={m} className="border-t border-chb-line">
                <th scope="row" className="p-3 text-left font-semibold text-chb-ink">{METRICS[m].label}{m === "monthly_payment" && products && <LoanProductsButton />}</th>
                {input.labels.map((l) => (
                  <td key={l} className={`p-3 ${isBest(input.values, input.labels, m, l) ? "font-bold text-chb-ink" : "text-chb-muted"}`}>{formatMetric(m, input.values[l]?.[m])}{m === "monthly_payment" && products && <ProductPaymentLine loan={input.loans?.[l]} />}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function investPointsOf(input: DebateInput): InvestPoint[] {
  return input.labels.flatMap((l) => {
    const far = input.values[l]?.floor_area_ratio, age = input.values[l]?.age_years;
    return far == null || age == null ? [] : [{ complex_id: input.ids[l], name: shortName(input.names[l]), far, age, quadrant: classifyQuadrant(far, age, null), semi: false }];
  });
}

function Thread({ expert, rebuttal, experts, input }: { expert: ExpertId; rebuttal: RebuttalResult; experts: Partial<Record<ExpertId, ExpertResult>>; input: DebateInput }) {
  const target = experts[rebuttal.targetExpert];
  const their = target?.claims.find((c) => c.complex === target.pick && c.check.ok);
  return (
    <div className="space-y-3">
      <p className="mx-auto w-fit rounded-full bg-white px-3 py-1 text-xs text-chb-muted">{rebuttalHeadline(PANEL[expert].name, PANEL[rebuttal.targetExpert].name)}</p>
      <div className="max-w-[80%] space-y-1">
        <p className="text-xs text-chb-muted">{PANEL[rebuttal.targetExpert].name} 전문가{target?.pick ? ` · ${target.pick} 추천` : ""}</p>
        <p className="rounded-2xl rounded-tl-sm bg-white px-4 py-3 text-sm text-chb-ink">{cleanSentence(their?.says || target?.say || "") || "의견을 받지 못했어요"}</p>
        {their && <Chip text={claimChip(their, input.values, input.labels)} />}
      </div>
      <div className="ml-auto max-w-[80%] space-y-1 text-right">
        <p className="text-xs text-chb-muted">{PANEL[expert].name} 전문가</p>
        {/* AI 문장에 숫자·금지어가 있으면 지운다(숫자는 코드만). 그때는 말풍선 없이 코드가 만든 칩만 보인다 */}
        {cleanSentence(rebuttal.says) && <p className="rounded-2xl rounded-tr-sm bg-chb-accent px-4 py-3 text-left text-sm text-white">{cleanSentence(rebuttal.says)}</p>}
        <Chip text={claimChip(rebuttal, input.values, input.labels)} />
      </div>
    </div>
  );
}

export function ExpertRow({ expert, input, outcome, experts, rebuttal, open, onToggle, running, products = false }: {
  expert: ExpertId; input: DebateInput; outcome?: ExpertResult; experts: Partial<Record<ExpertId, ExpertResult>>;
  rebuttal?: RebuttalResult | null; open: boolean; onToggle: () => void; running: boolean; products?: boolean;
}) {
  const p = PANEL[expert], w = input.weights[expert];
  const ok = outcome?.claims.filter((c) => c.check.ok).length ?? 0, bad = (outcome?.claims.length ?? 0) - ok;
  const key = outcome?.claims.find((c) => c.complex === outcome.pick && c.check.ok)?.says || outcome?.say || "";
  const allWrong = !!outcome?.pick && outcome.claims.length > 0 && ok === 0;
  return (
    <li className={`rounded-2xl ${open ? "bg-chb-soft2" : ""}`}>
      <button type="button" onClick={onToggle} aria-expanded={open} disabled={!outcome}
        className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-3 p-3 text-left sm:grid-cols-[auto_9rem_10rem_1fr_auto]">
        <span className="grid size-10 place-items-center rounded-full bg-chb-soft font-bold text-chb-accent" aria-hidden="true">{p.name[0]}</span>
        <span>
          <span className="block font-bold text-chb-ink">{p.name} 전문가</span>
          <span className="flex items-center gap-1.5 text-xs text-chb-muted"><Dots n={w} />발언권 {w}</span>
        </span>
        <span className="hidden items-center gap-2 font-bold text-chb-ink sm:flex">
          {outcome?.pick ? <><Badge label={outcome.pick} />{shortName(input.names[outcome.pick])}</> : <span className="text-chb-muted">{outcome ? "의견 없음" : "아직 안 골랐어요"}</span>}
        </span>
        <span className="col-span-3 text-sm text-chb-ink sm:col-span-1">{outcome ? (outcome.failed ? "의견을 받지 못했어요" : cleanSentence(key)) : running ? "1순위를 고르고 있어요…" : ""}</span>
        <span className="col-start-3 row-start-1 text-xs whitespace-nowrap text-chb-muted sm:col-start-auto sm:row-start-auto">
          {outcome ? <>✓ {ok} · ✗ {bad} <span aria-hidden="true">{open ? "▴" : "▾"}</span></> : running ? <AiLoader text="생각 중" /> : ""}
        </span>
      </button>
      {open && outcome && (
        <div className="space-y-4 px-3 pb-4 sm:pl-16">
          {outcome.failed ? <p className="text-sm text-chb-muted">의견을 받지 못했어요. 이 전문가는 점수에 넣지 않았어요.</p> : (
            <>
              {cleanSentence(outcome.say) && <p className="font-semibold text-chb-ink">&ldquo;{cleanSentence(outcome.say)}&rdquo;</p>}
              <DetailTable expert={expert} input={input} products={products} />
              {expert === "invest" && (
                <div className="rounded-2xl border border-chb-line bg-white p-3">
                  <InvestMap points={investPointsOf(input)} compact
                    favorites={Object.fromEntries(input.labels.map((l) => [input.ids[l], l]))} />
                </div>
              )}
              <div className="space-y-2">
                <p className="text-xs text-chb-muted">근거</p>
                <ul className="space-y-2">
                  {outcome.claims.map((c, i) => (
                    <li key={i} className="flex items-center gap-2 text-sm">
                      {input.labels.includes(c.complex as Label) ? <Badge label={c.complex as Label} /> : <span className="w-5" />}
                      <span className="flex-1 text-chb-ink">{cleanSentence(c.says)}</span>
                      <Chip text={claimChip(c, input.values, input.labels)} />
                    </li>
                  ))}
                </ul>
                {allWrong && <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">{allWrongCopy(p.name, w)}</p>}
              </div>
              {/* 2026-12-02 전에 저장된 토론에는 상대 1순위가 아닌 단지를 반박한 항목이 남아 있다(run-debate가 지금은 버린다) */}
              {rebuttal && rebuttal.complex === experts[rebuttal.targetExpert]?.pick && <Thread expert={expert} rebuttal={rebuttal} experts={experts} input={input} />}
              {cleanSentence(outcome.concede) && <p className="text-sm text-chb-muted">아쉬운 점: {cleanSentence(outcome.concede)}</p>}
            </>
          )}
        </div>
      )}
    </li>
  );
}
