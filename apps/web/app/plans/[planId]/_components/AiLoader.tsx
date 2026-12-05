import Image from "next/image";

// AI가 답을 만드는 동안 보여 주는 로더(채비 초록 톤). 계산 코드처럼 금방 끝나는 곳에는 쓰지 않는다.
// size="lg": 도는 빛 고리 안에 채비 로봇, 아래에 물결 문구. size="sm": 작은 고리 + 물결 문구(채팅 말풍선·버튼 옆).
// 움직임 줄이기 설정이면 고리·물결을 멈추고 문구만 보인다
const RING = "conic-gradient(from 0deg, transparent 0deg, #9fd6b8 90deg, #2e7d5b 200deg, #a7e0c3 290deg, transparent 360deg)";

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
        <span aria-hidden="true" className="relative size-4 shrink-0">
          <span className="absolute inset-0 rounded-full motion-safe:animate-[chb-orbit_1.1s_linear_infinite]" style={{ background: RING }} />
          <span className="absolute inset-[3px] rounded-full bg-white" />
        </span>
        <Wave text={text} />
        <span className="sr-only">{text}</span>
      </span>
    );
  }
  return (
    <div role="status" className="flex flex-col items-center gap-5 py-8 text-center">
      <div aria-hidden="true" className="relative size-40">
        {/* 번지는 빛 */}
        <div className="absolute -inset-4 rounded-full opacity-60 blur-2xl motion-safe:animate-[chb-orbit_3s_linear_infinite]" style={{ background: RING }} />
        {/* 도는 고리 */}
        <div className="absolute inset-0 rounded-full motion-safe:animate-[chb-orbit_1.8s_linear_infinite]" style={{ background: RING }} />
        <div className="absolute inset-[6px] grid place-items-center overflow-hidden rounded-full bg-[#fbfbfc]">
          <Image src="/chaebi-robot-still.png" alt="" width={512} height={343} className="h-auto w-[150%] max-w-none motion-safe:animate-[chb-breathe_2.4s_ease-in-out_infinite]" />
        </div>
      </div>
      <div>
        <Wave text={text} className="text-lg font-bold text-chb-ink" />
        <span className="sr-only">{text}</span>
        {hint && <p className="mt-1 text-sm text-chb-muted">{hint}</p>}
      </div>
    </div>
  );
}
