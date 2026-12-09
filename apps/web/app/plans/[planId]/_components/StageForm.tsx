"use client";
import Link, { useLinkStatus } from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { AiButton, useHideFloatingAi } from "./AiButton";

// <form action>은 제출 후 입력을 초기화하고, 오류 리다이렉트는 DB 값으로 다시 그려 입력이 사라진다.
// onSubmit으로 직접 호출해 검증 오류 때는 입력을 그대로 두고, 성공하면 action 안의 redirect로 새로 그린다.
// result를 넘긴 단계는 action이 redirect 대신 revalidatePath 후 []를 돌려준다. 새 화면 데이터는 액션이 끝난 뒤 1~3초 늦게
// 도착하므로, 저장마다 바뀌는 resultKey(예: updated_at)가 바뀐 것을 보고 팝업을 연다(이전 결과를 띄우지 않게).
// resultLabel이 있으면(결과가 한 번이라도 계산됐으면) 화면 아래에 결과를 다시 여는 버튼을 띄운다.
// 넓은 화면(1024px+)에서는 팝업 대신 오른쪽 결과 패널에 결과를 둔다. 한 번도 계산하지 않았으면 패널 없이 입력만 가운데 둔다.
const DESKTOP = "(min-width: 64rem)";
const subscribeDesktop = (cb: () => void) => {
  const m = window.matchMedia(DESKTOP);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

export function StageForm({
  id, title, back, labels, action, children, result, resultKey, resultLabel, next, pendingText = "저장하는 중이에요…",
  resultTitle = "결과", resultCaption = "결과 보기", wide = false, progress, submitLabel = "저장하기", heading,
}: {
  id?: string;
  title: string;
  heading?: React.ReactNode; // 넘기면 기본 제목(h1 title) 대신 이 머리말을 쓴다(단계 안내 문장형 제목)
  back?: React.ReactNode;
  labels: Record<string, string>;
  action: (form: FormData) => Promise<string[]>;
  children: React.ReactNode;
  result?: React.ReactNode;
  resultKey?: string | null;
  resultLabel?: string;
  pendingText?: string;
  resultTitle?: string; // 팝업 이름(예: "예산 계산 결과")
  resultCaption?: string; // 떠 있는 버튼의 윗줄(예: "내 예산 보기")
  next?: { href: string; label: string };
  wide?: boolean; // 결과 팝업을 넓게(두 칸 결과용, 1단계 예산). 모바일 팝업에만 쓴다
  progress?: React.ReactNode; // 입력 진행 막대(StageProgress)
  submitLabel?: string; // 저장 버튼 글자(예: "예산 계산하기")
}) {
  const [invalid, setInvalid] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const snapshot = useRef<string | null>(null); // 마지막으로 저장(계산)한 입력
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  // 저장 성공 후 새 결과를 기다리는 동안 저장 시점의 resultKey를 담는다
  const [awaiting, setAwaiting] = useState<{ key: string | null | undefined } | null>(null);
  const [pending, start] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);
  const panelBody = useRef<HTMLDivElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const desktop = useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP).matches, () => false);

  const arrived = awaiting !== null && resultKey !== awaiting.key;
  const show = !desktop && (open || arrived); // 넓은 화면은 패널에 바로 보이므로 팝업을 열지 않는다
  const waiting = pending || (awaiting !== null && !arrived && !open);
  const close = () => { setOpen(false); setAwaiting(null); };
  // 한 번도 계산하지 않았으면 결과 패널을 두지 않는다. 첫 계산을 기다리는 동안에는 패널에 진행 상태를 보인다
  const panel = !!result && (!!resultLabel || waiting);
  const stale = panel && dirty && !waiting;

  // 마지막 계산 때의 입력과 지금 입력이 다르면 결과가 낡았다고 표시한다. React가 다시 그려야 바뀌는 숨은 입력(버튼·슬라이더)이 있어 한 틱 뒤에 비교한다
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const check = () => setDirty(snapshot.current !== null && serialize(formValues(form)) !== snapshot.current);
    const later = () => setTimeout(check, 0);
    const t = setTimeout(() => { snapshot.current ??= serialize(formValues(form)); check(); }, 0);
    const events = ["input", "change", "click"] as const;
    events.forEach((e) => form.addEventListener(e, later));
    return () => { clearTimeout(t); events.forEach((e) => form.removeEventListener(e, later)); };
  }, []);

  // 저장하면 서버가 값을 다듬어 돌려줄 수 있다(예: 광화문역 → 광화문(세종문화회관)역). 새 결과(resultKey)가 오면 폼이 저장값으로
  // 다시 그려지므로 그 값을 '마지막 계산 입력'으로 다시 잡는다. 저장 중에는 입력이 잠겨 있어 사용자가 바꾼 값을 덮지 않는다
  useEffect(() => {
    const form = formRef.current;
    if (!form || snapshot.current === null) return;
    const t = setTimeout(() => { snapshot.current = serialize(formValues(form)); setDirty(false); }, 0);
    return () => clearTimeout(t);
  }, [resultKey]);

  // 넓은 화면에서 AI 상담 버튼은 결과 패널 머리(계산 후)나 계산 버튼 옆(계산 전)에 있다
  useHideFloatingAi();

  // 새 결과가 오면 패널을 맨 위(저장 알림·요약)부터 보여 준다
  useEffect(() => {
    if (arrived && panelBody.current) panelBody.current.scrollTop = 0;
  }, [arrived]);

  // 오류 문구는 폼 맨 위에 있어 아래 버튼으로 저장하면 보이지 않는다. 오류가 나면 문구까지 올린다
  useEffect(() => {
    if (invalid.length) alertRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [invalid]);

  useEffect(() => {
    if (!awaiting || arrived) return;
    const t = setTimeout(() => setOpen(true), 10_000); // 키가 안 바뀌어도 언젠가는 연다
    return () => clearTimeout(t);
  }, [awaiting, arrived]);

  useEffect(() => {
    const d = dialog.current;
    if (show && !d?.open) d?.showModal();
    else if (!show && d?.open) d.close();
  }, [show]);

  // cacheComponents는 떠난 화면을 <Activity>로 숨겨 둘 뿐 없애지 않는다. 숨겨질 때 effect가 정리되므로
  // 여기서 닫지 않으면 열린 모달이 다음 화면 전체를 inert로 만들어 새로고침 전까지 클릭이 안 된다
  useEffect(() => {
    const d = dialog.current;
    return () => d?.close();
  }, []);

  const nextText = next && `${next.label}로 가기 →`;
  const primary = "rounded-full bg-chb-accent font-bold text-white shadow-[0_16px_32px_-14px_rgba(46,125,91,0.55)] transition hover:-translate-y-0.5 disabled:cursor-progress disabled:opacity-60";

  return (
    <form
      ref={formRef}
      id={id}
      /* 입력 60 : 결과 40(결과는 380px 아래로 좁아지지 않는다). 크기를 따로 정하지 않은 글은 15px */
      className={`grid items-start gap-8 text-[15px] ${panel ? "lg:grid-cols-[minmax(0,3fr)_minmax(380px,2fr)]" : "mx-auto w-full max-w-4xl"}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (waiting) return; // 패널의 제출 버튼은 fieldset 밖이라 여기서 막는다
        const form = new FormData(e.currentTarget);
        start(async () => {
          const key = resultKey;
          const errs = await action(form);
          setInvalid(errs);
          if (!errs.length) { snapshot.current = serialize(form); setDirty(false); }
          if (!errs.length && result) setAwaiting({ key });
        });
      }}
    >
      <div className="min-w-0 space-y-6">
        {/* 진행 막대는 입력의 상태라 입력 쪽 위에 붙인다. 처음 입력할 때(계산 전)는 보이지 않는다 */}
        {progress && panel && <div className="sticky top-[65px] z-10 -mx-1 rounded-2xl border border-chb-line bg-white/95 px-5 py-3 backdrop-blur">{progress}</div>}
        {back}
        {heading ?? <h1 className="font-display text-2xl font-bold tracking-tight text-chb-ink">{title}</h1>}
        {invalid.length > 0 && (
          <p ref={alertRef} role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">
            입력값을 확인해 주세요: {invalid.map((k) => labels[k] ?? k).join(", ")}
          </p>
        )}
        <fieldset disabled={waiting} className="space-y-6">{children}</fieldset>
        <p aria-live="polite" className="min-h-6 font-semibold text-chb-accent">{waiting ? pendingText : ""}</p>
        {/* 계산 버튼: 패널이 없을 때 쓴다. 넓은 화면에서는 버튼만 화면 아래 가운데에 떠 있다(입력 폭보다 좁게) */}
        <div className={panel ? "lg:hidden" : "lg:sticky lg:bottom-6 lg:z-20 lg:mx-auto lg:max-w-xl"}>
          <div className="flex min-w-0 flex-1 gap-2">
            <button type="submit" disabled={waiting} className={`min-w-0 flex-1 py-4 text-lg lg:py-3 ${primary}`}>
              {waiting ? "계산 중…" : stale ? "다시 계산하기" : submitLabel}
            </button>
            {!panel && <AiButton className="hidden border border-chb-line bg-white px-5 shadow-[0_16px_32px_-14px_rgba(20,32,26,0.35)] lg:flex" />}
          </div>
        </div>
      </div>
      {panel && (
        <aside id={`${id}-result`} aria-label={resultTitle} data-asof-host=""
          className={`hidden flex-col overflow-hidden rounded-3xl border border-chb-line bg-white lg:sticky lg:top-[105px] lg:flex lg:max-h-[calc(100dvh-105px-1.5rem)]`}>
          {/* 높이는 내용만큼, 화면보다 길면 화면 높이에서 멈추고 가운데만 스크롤 */}
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-chb-line px-6 pt-4 pb-3">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold tracking-tight">{resultTitle}</h2>
              <div className="mt-1 flex items-center gap-1.5">
              <p role="status" className={`flex items-center gap-1.5 text-xs ${stale ? "text-amber-800" : "text-chb-muted"}`}>
                <span aria-hidden="true" className={`size-1.5 rounded-full ${stale ? "bg-amber-600" : "bg-chb-accent"}`} />
                {waiting ? "계산하는 중이에요" : stale ? "입력이 바뀌었어요 · 다시 계산하면 반영돼요" : "지금 입력으로 계산한 결과예요"}
              </p>
              {!waiting && <span data-asof-slot="" className="contents" />}
              </div>
            </div>
            <AiButton className="flex px-3.5 py-2 text-sm" />
          </div>
          <div ref={panelBody} className="@container min-h-0 flex-1 overflow-y-auto">
            {waiting ? (
              <p role="status" className="flex items-center gap-3 p-6 font-semibold text-chb-accent">
                <span aria-hidden="true" className="size-5 animate-spin rounded-full border-2 border-chb-accent/30 border-t-chb-accent" />{pendingText}
              </p>
            ) : (
              <>
                <div className="px-2 pb-12">{result}</div>
                {/* 아래에 더 있다는 단서. 끝까지 내리면 빈 여백(pb-12) 위에 겹친다 */}
                <div aria-hidden="true" className="pointer-events-none sticky bottom-0 -mt-12 h-12 bg-linear-to-t from-white" />
              </>
            )}
          </div>
          {/* 다음 단계 버튼 하나. 입력이 바뀌었으면 그 아래 밑줄 버튼으로 다시 계산한다(결과는 흐리지 않는다) */}
          <div className="shrink-0 space-y-2 border-t border-chb-line p-3">
            {waiting || !next ? (
              <button type="submit" disabled={waiting} className={`w-full px-4 py-3.5 ${primary}`}>
                {waiting ? "계산 중…" : "다시 계산하기"}
              </button>
            ) : (
              <Link href={next.href} className={`block w-full px-5 py-3.5 text-center whitespace-nowrap hover:brightness-110 ${primary}`}><NextLabel label={nextText!} /></Link>
            )}
            {stale && next && (
              <button type="submit" className="block w-full text-center text-sm font-semibold text-chb-accent underline underline-offset-2 hover:brightness-90">다시 계산하기</button>
            )}
          </div>
        </aside>
      )}
      {result && (
        // Esc는 dialog가 처리하고 close 이벤트로 상태를 맞춘다. 바깥(backdrop) 클릭은 dialog 자신이 target일 때다
        <dialog
          ref={dialog}
          aria-label={resultTitle}
          data-asof-host=""
          onClose={close}
          onClick={(e) => { if (e.target === e.currentTarget) close(); }}
          className={`m-auto max-h-[85vh] ${wide ? "w-[min(960px,calc(100%-32px))]" : "w-[min(560px,calc(100%-32px))]"} overflow-auto rounded-3xl bg-white p-0 text-chb-ink shadow-2xl backdrop:bg-chb-ink/40 backdrop:backdrop-blur-sm`}
        >
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-chb-line bg-white px-6 py-4">
            <p className="flex items-center gap-2 font-semibold">{resultTitle}<span data-asof-slot="" className="contents" /></p>
            <button type="button" onClick={close} aria-label="닫기" className="rounded-full px-2 text-xl text-chb-muted hover:text-chb-ink">×</button>
          </div>
          {stale && <p className="mx-6 mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">입력이 바뀌었어요. 다시 계산하면 반영돼요.</p>}
          <div className="@container px-2">{result}</div>
          <div className="sticky bottom-0 flex justify-end gap-3 border-t border-chb-line bg-white px-6 py-4">
            <button type="button" onClick={close} className="rounded-full border border-chb-line px-5 py-2.5 font-semibold hover:border-chb-ink">닫기</button>
            {next && (
              <Link href={next.href} className="rounded-full bg-chb-accent px-5 py-2.5 font-semibold text-white hover:brightness-110"><NextLabel label={nextText!} /></Link>
            )}
          </div>
        </dialog>
      )}
      {result && (resultLabel || waiting) && (
        <button
          type="button" onClick={() => setOpen(true)} disabled={waiting}
          className="fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-5 lg:hidden whitespace-nowrap rounded-full bg-chb-accent py-2.5 pr-2.5 pl-7 text-left text-white shadow-[0_18px_40px_-12px_rgba(46,125,91,0.6)] transition hover:-translate-y-0.5 disabled:cursor-progress"
        >
          <span>
            <span className="block text-xs text-white/70">{waiting ? "잠시만요" : resultCaption}</span>
            <span className="block text-lg font-bold">{waiting ? "계산 중…" : resultLabel}</span>
          </span>
          <span aria-hidden="true" className="grid size-11 place-items-center rounded-full bg-white/15 text-lg">{waiting ? "…" : "⌃"}</span>
        </button>
      )}
    </form>
  );
}

// 결과 패널 머리·계산 버튼 옆의 AI 상담 버튼. 창은 ChatPanel이 연다

// 저장하는 동안은 fieldset이 disabled라 new FormData(form)이 비어 나온다(진행 0/4, '입력이 바뀌었어요' 오표시).
// 복제본은 지금 입력값을 그대로 가져가므로, 복제본의 disabled를 풀고 읽는다
export function formValues(form: HTMLFormElement): FormData {
  const copy = form.cloneNode(true) as HTMLFormElement;
  copy.querySelectorAll("fieldset[disabled]").forEach((f) => f.removeAttribute("disabled"));
  return new FormData(copy);
}

const serialize = (f: FormData) => JSON.stringify([...f.entries()].map(([k, v]) => [k, String(v)]));

// useLinkStatus는 Link 안에서만 쓸 수 있어 따로 둔다. 다음 단계 화면을 받는 동안 스피너를 보여 준다
function NextLabel({ label, dark = false }: { label: string; dark?: boolean }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <span role="status" className="flex items-center justify-center gap-2">
      <span aria-hidden="true" className={`size-4 animate-spin rounded-full border-2 ${dark ? "border-chb-ink/30 border-t-chb-ink" : "border-white/40 border-t-white"}`} />
      이동하는 중…
    </span>
  ) : label;
}
