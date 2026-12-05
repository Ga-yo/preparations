// 결과 카드 끝의 데이터 기준일. 항목이 많아(3단계 11개) 한 줄 요약만 보이고 펼치면 데이터별 날짜가 나온다
export function AsOf({ asOf, names, open = false }: { asOf: [string, string][]; names: Record<string, string>; open?: boolean }) {
  if (!asOf.length) return null;
  const dates = asOf.map(([, v]) => v).sort();
  const range = dates[0] === dates.at(-1) ? dates[0] : `${dates[0]}~${dates.at(-1)}`;
  return (
    <details open={open} className="mt-4 text-xs text-chb-muted">
      <summary className="cursor-pointer select-none">데이터 기준일 {range} · 자세히</summary>
      <p className="mt-1 leading-relaxed">{asOf.map(([k, v]) => `${names[k] ?? k} ${v}`).join(" · ")}</p>
    </details>
  );
}
