"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { RankedComplex } from "@/lib/calc/fit";
import type { GroupKey } from "@/lib/calc/quadrant";
import { formatWon } from "../../../_components/format";
import { COMPLEX_COLOR, InvestMap, type FavLabel } from "../../../_components/InvestMap";
import type { InvestGroup, InvestMap as InvestData } from "../actions";
import { FavoriteButton } from "./FavoriteButton";
import { useFavorites } from "./Favorites";

const GROUP: Record<GroupKey, { title: string; note?: string }> = {
  2: { title: "2사분면 · 저용적/노후", note: "연한도 찼고 용적률 여유도 커요" },
  1: { title: "1사분면 · 고용적/노후", note: "연한은 찼지만 더 지을 여유가 적어요" },
  3: { title: "3사분면 · 저용적/신축", note: "새 아파트지만 용적률 여유가 남아 있어요" },
  4: { title: "4사분면 · 고용적/신축", note: "새 아파트이고 실거주에 맞아요" },
  semi: { title: "준공업지역 · 기준이 달라요" },
  none: { title: "데이터 없음 · 용적률이나 연식이 없어요" },
};
const LABELS: FavLabel[] = ["A", "B", "C", "D"];
const href = (planId: string, id: number) => `/plans/${planId}/stage/4?complex=${id}#complex-detail`;

function Card({ x, planId, fav, on }: { x: RankedComplex; planId: string; fav?: FavLabel; on: boolean }) {
  const color = fav ? COMPLEX_COLOR[fav] : undefined;
  return (
    <li className="relative">
      <Link href={href(planId, x.complex_id)} aria-current={on || undefined}
        className={`flex flex-col gap-1.5 rounded-2xl border bg-white p-4 pr-16 transition hover:border-chb-accent ${on ? "border-2 border-chb-ink bg-chb-soft2" : x.semi_industrial ? "border-chb-accent" : "border-chb-line"}`}
        style={!on && color ? { borderColor: color } : undefined}>
        <span className="flex items-center gap-2">
          {fav && <span className="grid size-5 shrink-0 place-items-center rounded-full text-sm font-bold text-white" style={{ background: color }}>{fav}</span>}
          <span className="min-w-0 truncate text-base font-semibold text-chb-ink">{x.name}</span>
          <span className="shrink-0 text-xs text-chb-muted">{x.approval_year ?? "-"}년</span>
          <span className="ml-auto shrink-0 text-base font-semibold text-chb-ink">{x.median_price === null ? "최근 거래 없음" : formatWon(x.median_price)}</span>
        </span>
        {x.jibun_address && <span className="truncate text-xs text-chb-muted">{x.jibun_address}</span>}
        <span className="text-sm text-chb-ink">
          용적률 {x.floor_area_ratio === null ? "-" : `${Math.round(x.floor_area_ratio)}%`} · {x.household_count?.toLocaleString("ko-KR") ?? "-"}세대
        </span>
      </Link>
      {/* 링크 안에 버튼을 넣지 않는다: 카드 오른쪽 위에 겹쳐 둔다(목록 보기와 같은 ⭐) */}
      <div className="absolute right-3 top-3"><FavoriteButton complexId={x.complex_id} name={x.name} /></div>
    </li>
  );
}

function Group({ g, planId, labels, selected, loadRows }: {
  g: InvestGroup; planId: string; labels: Record<number, FavLabel>; selected: number; loadRows: (offset: number) => Promise<RankedComplex[]>;
}) {
  const [items, setItems] = useState(g.items);
  const [next, setNext] = useState(g.next);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const end = g.start + g.count;
  const more = g.count - items.length;
  // 묶음은 투자 순서에서 이어져 있어 next부터 20곳을 받아 이 묶음 끝까지만 붙인다
  const loadMore = () => {
    setState("loading");
    loadRows(next).then((rows) => {
      const take = rows.slice(0, end - next);
      setItems((cur) => [...cur, ...take.filter((r) => !cur.some((c) => c.complex_id === r.complex_id))]);
      setNext(take.length ? next + take.length : end);
      setState("idle");
    }, () => setState("error"));
  };
  return (
    <section id={`invest-group-${g.key}`} aria-label={GROUP[g.key].title} className="scroll-mt-20 space-y-2">
      <h3 className={`flex flex-wrap items-center gap-x-2 font-semibold ${g.key === 2 ? "text-red-600" : "text-chb-ink"}`}>
        {GROUP[g.key].title} {g.count.toLocaleString("ko-KR")}곳
        {more > 0 && next < end && (
          <button type="button" onClick={loadMore} disabled={state === "loading"} className="ml-auto text-sm font-semibold text-chb-accent hover:underline disabled:opacity-60">
            {state === "loading" ? "불러오는 중…" : state === "error" ? "다시 시도" : `${more.toLocaleString("ko-KR")}곳 더 보기 ▾`}
          </button>
        )}
      </h3>
      <ul className="space-y-2">
        {items.map((x) => <Card key={x.complex_id} x={x} planId={planId} fav={labels[x.complex_id]} on={x.complex_id === selected} />)}
      </ul>
    </section>
  );
}

export function InvestView({ planId, data, loadRows }: { planId: string; data: InvestData; loadRows: (offset: number) => Promise<RankedComplex[]> }) {
  const router = useRouter();
  const selected = Number(useSearchParams().get("complex"));
  const { favs } = useFavorites();
  const labels: Record<number, FavLabel> = Object.fromEntries(favs.slice(0, 4).map((f, i) => [f.complex_id, LABELS[i]]));
  const counts = Object.fromEntries(data.groups.map((g) => [g.key, g.count])) as Partial<Record<GroupKey, number>>;
  const shown = data.points.length;
  return (
    <div className="space-y-4">
      <div className="space-y-3.5 rounded-3xl border border-chb-line bg-white p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex-1 font-semibold text-chb-ink">투자 관점 지도</h2>
          <p className="text-xs text-chb-muted">
            후보 {data.total.toLocaleString("ko-KR")}곳 중 {shown.toLocaleString("ko-KR")}곳
            {data.excluded > 0 && ` · 용적률이나 연식이 없는 ${data.excluded.toLocaleString("ko-KR")}곳은 지도에서 뺐어요`}
          </p>
        </div>
        <InvestMap points={data.points} favorites={labels} selectedId={selected || undefined}
          onSelect={(id) => router.push(href(planId, id), { scroll: false })} />
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-chb-muted">
          <li className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#3f4a44]" />후보 단지</li>
          <li className="flex items-center gap-1"><span className="size-2 rounded-full bg-chb-accent" />준공업지역(사분면 안 매김)</li>
          <li className="flex items-center gap-1"><span className="grid size-3.5 place-items-center rounded-full bg-[#2f62d6] text-[9px] font-bold text-white">A</span>관심 단지</li>
          <li className="flex items-center gap-1"><span className="h-2.5 w-3.5 border border-red-500 bg-red-50" />2사분면</li>
          <li className="flex items-center gap-1"><span className="h-3 border-l-2 border-dashed border-chb-accent" />준공업지역 용적률 상한은 400%예요</li>
        </ul>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {([2, 1, 3, 4] as const).map((q) => (
            // 누르면 아래 그 사분면 목록으로 내려간다. 0곳이면 목록이 없어 누를 수 없다
            <button key={q} type="button" disabled={!counts[q]}
              onClick={() => document.getElementById(`invest-group-${q}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className={`rounded-2xl p-3 text-left transition enabled:hover:ring-2 enabled:hover:ring-chb-accent disabled:cursor-default ${q === 2 ? "border-2 border-red-500 bg-red-50" : "bg-chb-soft2"}`}>
              <span className={`flex text-sm font-semibold ${q === 2 ? "text-red-600" : "text-chb-ink"}`}>
                {GROUP[q].title}{q === 2 && " ⭐"}
                <span className="ml-auto">{(counts[q] ?? 0).toLocaleString("ko-KR")}곳{counts[q] ? " ↓" : ""}</span>
              </span>
              <span className="mt-1 block text-xs text-chb-muted">{GROUP[q].note}</span>
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-chb-muted">용적률이 낮을수록, 재건축 시 추가로 지을 수 있는 세대가 많아 사업성이 좋아요</p>
      {data.groups.map((g) => <Group key={g.key} g={g} planId={planId} labels={labels} selected={selected} loadRows={loadRows} />)}
      <p className="text-xs text-chb-muted">재건축 가능성을 확정하는 기준은 아니에요. 안전진단·정비계획·사업성을 함께 봐야 해요.</p>
    </div>
  );
}
