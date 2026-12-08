"use client";
import { createContext, use, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

export type Fav = { complex_id: number; name: string };
type Save = (complexId: number, favorite: boolean) => Promise<string | null>;

const ERRORS: Record<string, string> = {
  conditions_required: "관심 단지로 저장하려면 2단계 지역과 3단계 주택 조건을 먼저 저장하세요.",
  not_found: "이 단지를 관심 단지로 저장할 수 없습니다.",
  invalid: "요청이 올바르지 않습니다.",
  failed: "관심 단지를 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
};

const Ctx = createContext<{ favs: Fav[]; error: string | null; toggle: (f: Fav, on: boolean) => void } | null>(null);

// 목록의 별·상세의 별·비교 버튼이 같은 관심 단지 상태를 본다. 저장은 DB에만 쓰고 후보 목록은 다시 계산하지 않는다
export function FavoritesProvider({ initial, save, children }: { initial: Fav[]; save: Save; children: ReactNode }) {
  const [favs, setFavs] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const without = (list: Fav[], id: number) => list.filter((x) => x.complex_id !== id);
  const toggle = (f: Fav, on: boolean) => {
    setError(null);
    setFavs((cur) => (on ? [...without(cur, f.complex_id), f] : without(cur, f.complex_id)));
    save(f.complex_id, on).catch(() => "failed").then((code) => {
      if (!code) return;
      setFavs((cur) => (on ? without(cur, f.complex_id) : [...without(cur, f.complex_id), f])); // 실패하면 되돌린다
      setError(ERRORS[code] ?? ERRORS.failed);
    });
  };
  return <Ctx value={{ favs, error, toggle }}>{children}</Ctx>;
}

export function useFavorites() {
  const v = use(Ctx);
  if (!v) throw new Error("FavoritesProvider 밖에서 useFavorites를 썼습니다");
  return v;
}

export function FavoriteError() {
  const { error } = useFavorites();
  return error ? <p role="alert" className="rounded-2xl bg-red-50 p-4 text-red-900">{error}</p> : null;
}

export function CompareBar({ toStage5 }: { toStage5: () => Promise<void> }) {
  const n = useFavorites().favs.length;
  if (!n) return null;
  return (
    <form action={toStage5} className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2 lg:left-[calc(50%-236px)]">
      <CompareButton n={n} />
    </form>
  );
}

// 5단계를 그리는 데 몇 초 걸려 누른 뒤 반응이 없으면 안 넘어가는 줄 안다: 기다리는 동안 문구를 바꾸고 다시 못 누르게 한다
function CompareButton({ n }: { n: number }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={n < 2 || pending} aria-busy={pending}
      className="flex items-center gap-5 whitespace-nowrap rounded-full bg-chb-accent py-2.5 pr-2.5 pl-7 text-left text-white shadow-[0_18px_40px_-12px_rgba(46,125,91,0.6)] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:translate-y-0">
      <span>
        <span className="block text-xs text-white/70">관심 단지 {n}개</span>
        <span className="block text-lg font-bold">{n < 2 ? "1개 더 고르면 비교할 수 있어요" : pending ? "5단계 여는 중…" : "5단계에서 비교하기"}</span>
      </span>
      <span aria-hidden="true" className="grid size-11 place-items-center rounded-full bg-white/15 text-lg">
        {pending ? <span className="size-5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : "→"}
      </span>
    </button>
  );
}
