"use client";
// 결과 카드: 1위 · 점수 막대 · 점수 내역 · 대신 아쉬운 점 · 이렇게 보면 달라져요 · AI 요약 · 다시 토론하기 · 남은 횟수 (스펙 8장, Figma 90:374)
import Link from "next/link";
import type { DebateInput } from "@/lib/agent/debate/input";
import type { DebateResult } from "@/lib/agent/debate/run-debate";
import { PANEL } from "@/lib/agent/debate/panel";
import { cleanSentence, METRICS, tally, type Label } from "@/lib/calc/debate";
import { COMPLEX_COLOR } from "../../../../_components/InvestMap";
import { formatMetric, remainingCopy } from "./copy";
import { Badge, shortName } from "./ExpertRow";

function Bars({ input, scores, order }: { input: DebateInput; scores: Partial<Record<Label, number>> | null; order: Label[] }) {
  const max = Math.max(1, ...Object.values(scores ?? {}).map((v) => v ?? 0));
  return (
    <ul className="space-y-3">
      {order.map((l) => (
        <li key={l} className="flex items-center gap-3">
          <Badge label={l} size={7} />
          <span className="flex-1">
            <span className="block text-sm font-semibold text-chb-ink">{shortName(input.names[l])}</span>
            <span className="mt-1 block h-2 rounded-full bg-chb-line">
              <span className="block h-2 rounded-full" style={{ width: `${((scores?.[l] ?? 0) / max) * 100}%`, background: COMPLEX_COLOR[l] }} />
            </span>
          </span>
          <span className="w-10 text-right font-bold text-chb-ink">{scores ? `${scores[l] ?? 0}점` : "–"}</span>
        </li>
      ))}
    </ul>
  );
}

export function VerdictCard({ planId, input, result, running, remaining }: {
  planId: string; input: DebateInput; result: DebateResult | null; running: boolean; remaining: number;
}) {
  const box = "space-y-4 rounded-3xl border border-chb-line bg-white p-6";
  const t = result?.tally;
  if (!t) {
    const done = result ? Object.keys(result.experts).length : 0;
    // 진행 중: 지금까지 고른 전문가로 계산한 점수(반박·확인 전이라 바뀔 수 있다)
    const live = result && done ? tally(Object.values(result.experts).filter((x) => !!x), input.weights, input.fitScore, input.labels) : null;
    return (
      <section className={box} aria-label="토론 결과">
        <p className={`text-xs ${running ? "text-chb-accent" : "text-chb-muted"}`}>{running ? `지금까지 점수 · ${5 - done}명 남았어요` : "토론 결과"}</p>
        <p className="text-chb-muted">{running ? "아직 바뀔 수 있어요. 반박과 확인이 끝나면 결과가 나와요." : "토론을 시작하면 여기에 점수가 쌓이고, 끝나면 내 우선순위로 본 결과가 나와요."}</p>
        <Bars input={input} scores={live?.scores ?? null} order={input.labels} />
      </section>
    );
  }
  const winner = t.ranking[0];
  const by = (l: Label) => t.breakdown[l].map((e) => `${PANEL[e].name} ${input.weights[e]}`).join(" + ") || "0";
  const changed = t.withoutBudget !== winner;
  return (
    <section className={box} aria-label="토론 결과">
      <div>
        <p className="text-xs text-chb-muted">토론 결과</p>
        <p className="mt-1 text-sm text-chb-muted">내 우선순위로 보면</p>
        <p className="mt-1 flex items-center gap-2 font-display text-xl font-extrabold text-chb-ink"><Badge label={winner} size={7} />{shortName(input.names[winner])}</p>
        {t.breakdown[winner].length > 0 && <p className="mt-1 text-sm text-chb-muted">{t.breakdown[winner].map((e) => PANEL[e].name).join("·")} 전문가가 {winner}를 1순위로 골랐어요.</p>}
      </div>
      <Bars input={input} scores={t.scores} order={t.ranking} />
      <p className="text-xs text-chb-muted">전문가가 1순위로 고른 단지에 그 전문가의 발언권만큼 점수를 줘요. {t.ranking.map((l) => `${l} = ${by(l)}`).join(" · ")}</p>

      {t.tradeoffs.length > 0 && (
        <div className="space-y-2">
          <p className="font-bold text-chb-ink">대신 아쉬운 점</p>
          {t.tradeoffs.map((m) => (
            <p key={m} className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <span>{METRICS[m].label}에서는 비교한 단지 중 가장 아쉬워요</span>
              <b className="shrink-0">{formatMetric(m, input.values[winner]?.[m])}</b>
            </p>
          ))}
        </div>
      )}

      <div className="space-y-2 text-sm">
        <p className="font-bold text-chb-ink">이렇게 보면 달라져요</p>
        <p className="flex items-center justify-between gap-2">
          <span className="text-chb-muted">예산을 빼고 보면</span>
          {changed ? <span className="flex items-center gap-1.5 font-semibold text-chb-ink">→ <Badge label={t.withoutBudget} />{shortName(input.names[t.withoutBudget])}</span>
            : <span className="text-chb-ink">예산을 빼도 {winner}가 1위예요</span>}
        </p>
        {t.boosts.map((b) => (
          <p key={b.expert} className="flex items-center justify-between gap-2">
            <span className="text-chb-muted">{PANEL[b.expert].name} 관점을 더 중요하게 보면</span>
            <span className="flex items-center gap-1.5 font-semibold text-chb-ink">→ <Badge label={b.winner} />{shortName(input.names[b.winner])}</span>
          </p>
        ))}
      </div>

      {result?.summary && (
        <div className="rounded-2xl bg-chb-soft2 p-4 text-sm">
          <p className="text-xs text-chb-muted">AI 요약 · 확인된 주장만 보고 썼어요</p>
          <p className="mt-1 text-chb-ink">{cleanSentence(result.summary) || `내 우선순위로 보면 ${winner}가 앞서요.`}</p>
        </div>
      )}
      <Link href={`/plans/${planId}/stage/3`} className="block rounded-full border-2 border-chb-accent py-2.5 text-center font-semibold text-chb-accent hover:bg-chb-soft2">우선순위 바꿔서 다시 토론하기</Link>
      <p className="text-center text-xs text-chb-muted">{remainingCopy(remaining)}</p>
    </section>
  );
}
