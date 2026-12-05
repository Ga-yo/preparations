"use client";
// 대출 상품 표는 팝업으로만 연다. 버튼(월 상환액 줄)과 팝업(페이지에 하나)이 떨어져 있어 window 이벤트로 잇는다(chb:ask와 같은 방식)
// 팝업에서 고른 상품은 이 모듈에만 둔다(DB·sessionStorage에 안 남김): 새로고침하면 평균 금리로 돌아간다
import { useEffect, useRef, useSyncExternalStore } from "react";
import { productPaymentFor } from "@/lib/calc/loan";
import { formatWon } from "../../../_components/format";
import type { ProductPayment } from "../../../_components/products";
import { AsOf } from "../../../_components/AsOf";

let selected: ProductPayment | null = null;
const subs = new Set<() => void>();
const select = (p: ProductPayment | null) => { selected = p; subs.forEach((f) => f()); };
const useSelected = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => selected, () => null);
const range = (min: number | null, max: number | null) => (min === null ? "-" : max !== null && max !== min ? `${formatWon(min)} ~ ${formatWon(max)}` : formatWon(min));

const EVENT = "chb:loan-products";
const RATE_TYPE: Record<string, string> = { fixed: "고정", variable: "변동" };

export function LoanProductsButton() {
  const sel = useSelected();
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(EVENT))}
      className="-my-1.5 block py-1.5 text-left text-xs font-semibold text-chb-accent underline underline-offset-2 hover:text-chb-ink">
      {sel ? `비교 중: ${sel.name} · 바꾸기` : "상품별 월 상환액 보기"}
    </button>
  );
}

// 월 상환액 칸 아래 한 줄: 고른 상품이면 이 단지의 필요한 대출로 얼마인지. 기존 숫자(평균 금리, 토론 근거)는 그대로 둔다
export function ProductPaymentLine({ loan }: { loan: number | null | undefined }) {
  const sel = useSelected();
  if (!sel || loan == null) return null;
  const r = productPaymentFor(loan, sel);
  return (
    <span className="mt-1 block text-xs font-normal text-chb-accent">
      {sel.name} 기준 {range(r.min, r.max)}
      {r.capped && <span className="block text-chb-muted">대출액 {formatWon(sel.loanAmount)}까지만 계산했어요</span>}
    </span>
  );
}

export function LoanProductsDialog({ products, loanAmount, dummy, asOf }: {
  products: ProductPayment[]; loanAmount: number; dummy: boolean; asOf?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sel = useSelected();
  useEffect(() => {
    const open = () => { if (!dialog.current?.open) dialog.current?.showModal(); };
    window.addEventListener(EVENT, open);
    return () => { window.removeEventListener(EVENT, open); select(null); }; // 다른 계획으로 옮겨 가면 고른 상품을 지운다
  }, []);
  const close = () => dialog.current?.close();
  const pick = (p: ProductPayment | null) => { select(p); close(); };
  return (
    // Esc는 dialog가 닫는다. 바깥(backdrop) 클릭은 dialog 자신이 target일 때다
    <dialog ref={dialog} aria-label="상품별 월 상환액" onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      className="m-auto max-h-[85vh] w-[min(720px,calc(100%-32px))] overflow-auto rounded-3xl bg-white p-0 text-sm text-chb-ink shadow-2xl backdrop:bg-chb-ink/40 backdrop:backdrop-blur-sm">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-chb-line bg-white px-6 py-4">
        <p className="font-display text-lg font-bold">상품별 월 상환액 <span className="font-sans text-sm font-normal text-chb-muted">· {products.length}개, 적은 순{asOf && <AsOf bare asOf={[["loan_products:bank", asOf]]} names={{ "loan_products:bank": "시중은행 상품" }} />}</span></p>
        <button type="button" onClick={close} aria-label="닫기" className="rounded-full px-2 text-xl text-chb-muted hover:text-chb-ink">×</button>
      </div>
      <div className="space-y-3 px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-chb-soft2 p-3">
          <p className="font-semibold">상품을 고르면 단지별 월 상환액을 그 상품 기준으로 함께 보여 드려요.</p>
          {sel && <button type="button" onClick={() => pick(null)} className="text-xs font-semibold text-chb-accent underline underline-offset-2 hover:text-chb-ink">평균 금리로 되돌리기</button>}
        </div>
        <ul className="list-disc space-y-1 pl-5 text-xs text-chb-muted">
          <li>1단계에서 계산한 대출 가능액 {formatWon(loanAmount)} 기준이에요. 비교 표의 월 상환액과 금액이 다를 수 있어요.</li>
          <li>상품마다 대출액과 기간이 달라서 월 상환액만으로 유불리를 정하기 어려워요.</li>
          <li>적은 순으로 놓았을 뿐, 추천 순위는 아니에요.</li>
        </ul>
        {dummy && <p role="alert" className="rounded-2xl bg-red-50 p-3 font-bold text-red-800">은행 상품 금리는 테스트용 가짜 데이터예요</p>}
        <div className="overflow-x-auto rounded-2xl border border-chb-line">
          <table className="w-full min-w-[34rem] border-collapse">
            <thead className="bg-chb-soft2">
              <tr className="text-left text-chb-muted">
                <th scope="col" className="w-10 p-3"><span className="sr-only">비교에 쓰기</span></th>
                <th scope="col" className="p-3 font-semibold">은행 · 상품</th>
                <th scope="col" className="p-3 font-semibold">금리</th>
                <th scope="col" className="p-3 font-semibold">월 상환액</th>
                <th scope="col" className="p-3 font-semibold">대출 · 기간</th>
              </tr>
            </thead>
            <tbody>
              {products.map((x) => (
                <tr key={x.productId} className={`border-t border-chb-line ${sel?.productId === x.productId ? "bg-chb-soft2" : ""}`}>
                  <td className="p-3">
                    <input type="radio" name="loan-product" checked={sel?.productId === x.productId} onChange={() => pick(x)}
                      id={`loan-product-${x.productId}`} className="size-4 accent-chb-accent" />
                  </td>
                  <td className="p-3"><label htmlFor={`loan-product-${x.productId}`} className="cursor-pointer"><span className="font-semibold text-chb-ink">{x.provider}</span> <span className="text-chb-muted">{x.name}</span></label></td>
                  <td className="p-3 text-chb-muted">{RATE_TYPE[x.rateType ?? ""] ?? "-"}</td>
                  <td className="p-3 font-bold whitespace-nowrap text-chb-ink">
                    {range(x.monthlyAtMin, x.monthlyAtMax)}
                  </td>
                  <td className="p-3 whitespace-nowrap text-chb-muted">{formatWon(x.loanAmount)} · {x.termYears}년</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </dialog>
  );
}
