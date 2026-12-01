"use client";
// 투자 관점 지도(용적률 × 연식 사분면, 스펙 9장). 4·5단계 공용
import { useState } from "react";
import { AGE_LINE, FAR_AXIS_MAX, FAR_LINE, SEMI_INDUSTRIAL_FAR_CAP, yAxisMax, type InvestPoint } from "@/lib/calc/quadrant";

import { COMPLEX_COLOR, type FavLabel } from "./complex-color";
export { COMPLEX_COLOR, type FavLabel };

// 여백 없는 플롯 좌표. 500% 넘는 값은 상한에 붙인다(실제 값은 말풍선·카드에서 보여 준다)
export const plotX = (far: number, width: number) => (Math.min(Math.max(far, 0), FAR_AXIS_MAX) / FAR_AXIS_MAX) * width;
export const plotY = (age: number, yMax: number, height: number) => height - (Math.min(Math.max(age, 0), yMax) / yMax) * height;

// Figma F9 Quadrant map: 592×340, 플롯 left 48 · top 12 · 532×294
const W = 592, H = 340, L = 48, T = 12, PW = 532, PH = 294;
const ACCENT = "var(--color-chb-accent)", INK = "var(--color-chb-ink)", MUTED = "var(--color-chb-muted)";
const label = (p: InvestPoint) => `${p.name} (${p.age}년, ${Math.round(p.far)}%)`;

export function InvestMap({ points, selectedId, favorites, compact, onSelect }: {
  points: InvestPoint[]; selectedId?: number; favorites: Record<number, FavLabel>; compact?: boolean; onSelect?: (id: number) => void;
}) {
  const yMax = yAxisMax(points.map((p) => p.age));
  const x = (far: number) => L + plotX(far, PW);
  const y = (age: number) => T + plotY(age, yMax, PH);
  const yTicks = Array.from({ length: Math.floor(yMax / 10) + 1 }, (_, i) => i * 10);
  // 그리는 순서: 일반 → 준공업(맨 위) → 관심 단지 배지 → 선택
  const order = (p: InvestPoint) => (p.complex_id === selectedId ? 3 : favorites[p.complex_id] ? 2 : p.semi ? 1 : 0);
  const drawn = [...points].sort((a, b) => order(a) - order(b));
  const sel = points.find((p) => p.complex_id === selectedId);
  const [hoverId, setHoverId] = useState<number>();
  const hov = hoverId === selectedId ? undefined : points.find((p) => p.complex_id === hoverId);
  // 말풍선: 선택은 검은 바탕+고리, 마우스를 올린 점은 흰 바탕
  const callout = (p: InvestPoint, selected: boolean) => {
    const cx = x(p.far), cy = y(p.age), text = label(p);
    const w = text.length * 11 + 16, left = cx + w + 14 > W ? cx - w - 14 : cx + 14;
    return (
      <g pointerEvents="none">
        {selected && <circle cx={cx} cy={cy} r="12" fill="none" stroke={INK} strokeWidth="2" />}
        <rect x={left} y={cy - 12} width={w} height="24" rx="6" fill={selected ? INK : "white"} stroke={INK} strokeWidth={selected ? 0 : 1} />
        <text x={left + 8} y={cy + 4} fontSize="11" fill={selected ? "white" : INK}>{text}</text>
      </g>
    );
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="용적률과 연식으로 나눈 투자 관점 지도">
      <defs>
        <pattern id="q2-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="8" stroke="#ef4444" strokeOpacity="0.35" strokeWidth="2" />
        </pattern>
      </defs>
      <rect x={L} y={T} width={PW} height={PH} rx="8" fill="var(--color-chb-soft2)" />
      <rect x={L} y={T} width={x(FAR_LINE) - L} height={y(AGE_LINE) - T} fill="#fef2f2" />
      <rect x={L} y={T} width={x(FAR_LINE) - L} height={y(AGE_LINE) - T} fill="url(#q2-hatch)" />
      <line x1={x(SEMI_INDUSTRIAL_FAR_CAP)} x2={x(SEMI_INDUSTRIAL_FAR_CAP)} y1={T} y2={T + PH} stroke={ACCENT} strokeWidth="2" strokeDasharray="6 6" />
      <line x1={x(FAR_LINE)} x2={x(FAR_LINE)} y1={T} y2={T + PH} stroke={INK} strokeWidth="2" />
      <line x1={L} x2={L + PW} y1={y(AGE_LINE)} y2={y(AGE_LINE)} stroke={INK} strokeWidth="2" />
      <g fontSize="11" fill={MUTED}>
        {[0, 100, 200, 300, 400, 500].map((v) => (
          <text key={v} x={x(v)} y={H - 16} textAnchor="middle">{v === FAR_AXIS_MAX ? "500%+" : `${v}%`}</text>
        ))}
        {yTicks.map((v) => <text key={v} x={L - 8} y={y(v) + 4} textAnchor="end">{v}년</text>)}
        <text x={x(FAR_LINE) + 6} y={T + 14}>1 고용적/노후</text>
        <text x={L + 6} y={T + PH - 8}>3 저용적/신축</text>
        <text x={x(FAR_LINE) + 6} y={T + PH - 8}>4 고용적/신축</text>
      </g>
      <text x={L + 6} y={T + 14} fontSize="11" fontWeight="600" fill="#dc2626">2 저용적/노후 ⭐</text>
      {drawn.map((p) => {
        const fav = favorites[p.complex_id];
        const cx = x(p.far), cy = y(p.age);
        return (
          <g key={p.complex_id} onClick={onSelect && (() => onSelect(p.complex_id))} className={onSelect ? "cursor-pointer" : undefined}
            onMouseEnter={() => setHoverId(p.complex_id)} onMouseLeave={() => setHoverId((h) => (h === p.complex_id ? undefined : h))}>
            {fav ? (
              <>
                <circle cx={cx} cy={cy} r="9" fill={COMPLEX_COLOR[fav]} stroke="white" strokeWidth="1.5" />
                <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="white">{fav}</text>
              </>
            ) : (
              <circle cx={cx} cy={cy} r={p.semi ? 4.5 : 3.5} fill={p.semi ? ACCENT : "#3f4a44"} />
            )}
            {/* 누르기 쉽게 투명한 큰 원 */}
            {onSelect && <circle cx={cx} cy={cy} r="10" fill="transparent" />}
            {compact && <text x={cx + 12} y={cy + 4} fontSize="11" fill={INK}>{label(p)}</text>}
          </g>
        );
      })}
      {sel && !compact && callout(sel, true)}
      {hov && !compact && callout(hov, false)}
    </svg>
  );
}
