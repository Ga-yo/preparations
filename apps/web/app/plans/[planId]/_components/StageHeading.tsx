// 단계 화면 머리말: 작은 초록 단계 글자 + 문장형 제목(강조 단어는 children 안에서 <em>) + 한 줄 설명(선택).
// 4·5단계처럼 숫자가 든 안내 문장이 따로 있으면 desc를 비우고 그 문장을 바로 아래에 둔다.
// 단계 글자는 상단 탭과 겹치지 않게 테두리·배경 없이 두고, 화면 낭독기에는 제목의 "n단계."만 읽힌다
const ORDINAL = ["첫", "두", "세", "네", "다섯"];

export function StageHeading({ n, name, desc, children }: { n: number; name: string; desc?: React.ReactNode; children: React.ReactNode }) {
  return (
    <header className="space-y-3">
      <p aria-hidden="true" className="text-sm font-bold text-chb-accent">{ORDINAL[n - 1]} 번째 단계 · {name}</p>
      <h1 className={`${desc ? "mb-2 " : ""}font-display text-[1.875rem] leading-[1.25] font-black tracking-tight text-chb-ink [&_em]:text-chb-accent [&_em]:not-italic`}>
        <span className="sr-only">{n}단계. </span>{children}
      </h1>
      {desc && <p className="text-base text-chb-muted">{desc}</p>}
    </header>
  );
}
