// AI가 답을 만드는 동안 보여 주는 로더. 채비 초록 빛 덩어리가 크게 출렁이며 섞이는 구슬(스타일은 globals.css의 .chb-orb).
// 계산 코드처럼 금방 끝나는 곳에는 쓰지 않는다.
// size="lg": 큰 구슬 + 물결 문구(토론·점검). size="sm": 작은 구슬 + 물결 문구(채팅 말풍선·전문가 줄).
// 움직임 줄이기 설정이면 구슬·물결을 멈추고 문구만 보인다

function Orb({ className, blur }: { className: string; blur: string }) {
  return (
    <span aria-hidden="true" className={`chb-orb block shrink-0 ${className}`} style={{ "--orb-blur": blur } as React.CSSProperties}>
      <b><i /><i /><i /><i /><i /></b>
    </span>
  );
}

function Wave({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span aria-hidden="true" className={className}>
      {[...text].map((ch, i) => (
        <span key={i} className="inline-block whitespace-pre motion-safe:animate-[chb-wave_1.6s_ease-in-out_infinite]" style={{ animationDelay: `${i * 70}ms` }}>
          {ch}
        </span>
      ))}
    </span>
  );
}

export function AiLoader({ text, size = "sm", hint }: { text: string; size?: "sm" | "lg"; hint?: string }) {
  if (size === "sm") {
    return (
      <span role="status" className="inline-flex items-center gap-2 text-chb-muted">
        <Orb className="size-4 [box-shadow:inset_1px_1px_2px_rgba(255,255,255,0.8)]" blur="2px" />
        <Wave text={text} />
        <span className="sr-only">{text}</span>
      </span>
    );
  }
  return (
    <div role="status" className="flex flex-col items-center gap-4 py-6 text-center">
      <span aria-hidden="true" className="relative grid place-items-center">
        {/* 구슬 뒤로 번지는 초록 빛: 경계 없이 페이지에 스며들게 */}
        <span className="absolute size-40 rounded-full bg-[radial-gradient(circle,rgba(63,179,124,0.28)_0%,transparent_70%)] blur-xl" />
        <Orb className="chb-orb--soft size-28 motion-safe:animate-[chb-orb-pulse_3.2s_ease-in-out_infinite]" blur="9px" />
      </span>
      <div>
        <Wave text={text} className="text-lg font-bold text-chb-ink" />
        <span className="sr-only">{text}</span>
        {hint && <p className="mt-1 text-sm text-chb-muted">{hint}</p>}
      </div>
    </div>
  );
}
