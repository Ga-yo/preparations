"use client";
import { createPortal } from "react-dom";
import { createContext, Suspense, use, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";

export type Tip = { slug: string; field_key: string | null; title: string; body: string; caution: string | null };
type Picks = { slug: string; note: string }[] | null;

// 단계 페이지가 넘기는 AI 선택 결과(Promise). 없으면(리포트 등) TIP을 모두 보여 준다
const PicksContext = createContext<Promise<Picks> | null>(null);
export function TipPicks({ value, children }: { value: Promise<Picks>; children: ReactNode }) {
  return <PicksContext value={value}>{children}</PicksContext>;
}

// AI가 고르지 않은 TIP은 숨기고, 고른 TIP에는 맞춤 한 줄을 붙인다. picks가 null이면(AI 실패·입력 없음) 모두 보여 준다
export function pickTips(tips: Tip[], picks: Picks): (Tip & { note?: string })[] {
  if (!picks) return tips;
  const note = new Map(picks.map((p) => [p.slug, p.note]));
  return tips.filter((t) => note.has(t.slug)).map((t) => ({ ...t, note: note.get(t.slug) }));
}

// inline: 칸 이름 옆에 붙일 때(위 여백 없이)
export function TipPanel({ tips, fieldKey, inline = false }: { tips: Tip[]; fieldKey: string; inline?: boolean }) {
  const picks = useContext(PicksContext);
  const mine = tips.filter((t) => t.field_key === fieldKey);
  if (!mine.length) return null;
  if (!picks) return <TipList tips={mine} inline={inline} />;
  // AI가 고르는 동안은 아무것도 보이지 않다가, 고른 TIP만 나타난다
  return <Suspense fallback={null}><Picked tips={mine} picks={picks} inline={inline} /></Suspense>;
}

function Picked({ tips, picks, inline }: { tips: Tip[]; picks: Promise<Picks>; inline: boolean }) {
  return <TipList tips={pickTips(tips, use(picks))} inline={inline} />;
}

const CARD_W = 420;
const CLOSE_DELAY = 150; // 칩에서 카드로 마우스를 옮기는 동안 닫히지 않게

// TIP 칩: 마우스를 올리면 설명 카드를 띄우고(아래 내용을 밀지 않음), 칩·카드에서 벗어나면 닫는다.
// 휴대폰·키보드는 눌러서 열고 다시 누르기·바깥·Esc로 닫는다. 카드는 스크롤 패널·팝업에 잘리지 않게 화면 기준(fixed)으로 둔다
function TipList({ tips, inline }: { tips: (Tip & { note?: string })[]; inline: boolean }) {
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const [pinned, setPinned] = useState(false);
  const chip = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const id = useId();
  const open = pos !== null;

  // 칩 아래 공간이 모자라면 위로, 오른쪽이 모자라면 화면 안으로 당긴다
  const show = () => {
    clearTimeout(timer.current);
    const r = chip.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.max(16, Math.min(r.left, innerWidth - Math.min(CARD_W, innerWidth - 32) - 16));
    const below = innerHeight - r.bottom;
    setPos(below < 280 && r.top > below ? { left, bottom: innerHeight - r.top + 8 } : { left, top: r.bottom + 8 });
  };
  const close = () => { clearTimeout(timer.current); setPos(null); setPinned(false); };
  const hoverIn = (e: React.PointerEvent) => { if (e.pointerType === "mouse") show(); };
  const hoverOut = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || pinned) return;
    timer.current = setTimeout(() => setPos(null), CLOSE_DELAY);
  };

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!chip.current?.contains(t) && !card.current?.contains(t)) close();
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); chip.current?.focus(); } };
    // 페이지가 스크롤되면 칩과 카드가 어긋나므로 닫는다(카드 안 스크롤은 제외)
    const scroll = (e: Event) => { if (!card.current?.contains(e.target as Node)) close(); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    addEventListener("scroll", scroll, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", esc);
      removeEventListener("scroll", scroll, true);
    };
  }, [open]);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (!tips.length) return null;
  return (
    // 제목·문단 안에도 들어가니 겉은 span, 떠 있는 카드는 body로 보낸다(p 안 div 금지)
    <span className={inline ? "inline-flex text-sm font-normal" : "mt-2 block text-sm"}>
      <button
        ref={chip} type="button" aria-expanded={open} aria-controls={id} aria-label="TIP 보기"
        onPointerEnter={hoverIn} onPointerLeave={hoverOut}
        onClick={() => (pinned ? close() : (setPinned(true), show()))}
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition select-none focus-visible:outline-2 focus-visible:outline-chb-accent ${open ? "bg-chb-accent text-white" : "bg-chb-accent-soft text-chb-accent"}`}
      >
        TIP<span aria-hidden="true" className={`transition ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open && createPortal(
        <div
          ref={card} id={id} role="dialog" aria-label={tips.map((t) => t.title).join(", ")}
          onPointerEnter={hoverIn} onPointerLeave={hoverOut}
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: `min(${CARD_W}px, calc(100vw - 32px))` }}
          className="fixed z-[60] max-h-[50vh] text-sm font-normal space-y-3 overflow-y-auto rounded-2xl border border-chb-line bg-white p-4 leading-relaxed text-chb-ink shadow-[0_18px_44px_-12px_rgba(20,50,36,0.3)]"
        >
          {tips.map((t) => (
            <div key={t.slug}>
              {t.note && <p className="mb-2 font-semibold text-chb-accent">내 상황에선 · {t.note}</p>}
              <p className="mb-1 font-semibold">{t.title}</p>
              <p className="whitespace-pre-line">{t.body}</p>
              {t.caution && <p className="mt-2 text-chb-muted">알아두기: {t.caution}</p>}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </span>
  );
}
