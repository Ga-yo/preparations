"use client";
// 대출 상품 표는 팝업으로만 연다. 버튼(월 상환액 줄)과 팝업(페이지에 하나)이 떨어져 있어 window 이벤트로 잇는다(chb:ask와 같은 방식)
import { useEffect, useRef } from "react";
import { formatWon } from "../../../_components/format";
import type { ProductPayment } from "../../../_components/products";

const EVENT = "chb:loan-products";
const RATE_TYPE: Record<string, string> = { fixed: "고정", variable: "변동" };

export function LoanProductsButton() {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(EVENT))}
      className="-my-1.5 block py-1.5 text-left text-xs font-semibold text-chb-accent underline underline-offset-2 hover:text-chb-ink">
      상품별 월 상환액 보기
    </button>
  );
}

export function LoanProductsDialog({ products, loanAmount, dummy, asOf }: {
  products: ProductPayment[]; loanAmount: number; dummy: boolean; asOf?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const open = () => { if (!dialog.current?.open) dialog.current?.showModal(); };
    window.addEventListener(EVENT, open);
    return () => window.removeEventListener(EVENT, open);
  }, []);
  const close = () => dialog.current?.close();
  return (
    // Esc는 dialog가 닫는다. 바깥(backdrop) 클릭은 dialog 자신이 target일 때다
    <dialog ref={dialog} aria-label="상품별 월 상환액" onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      className="m-auto max-h-[85vh] w-[min(720px,calc(100%-32px))] overflow-auto rounded-3xl bg-white p-0 text-sm text-chb-ink shadow-2xl backdrop:bg-chb-ink/40 backdrop:backdrop-blur-sm">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-chb-line bg-white px-6 py-4">
        <p className="font-display text-lg font-black">상품별 월 상환액 <span className="font-sans text-sm font-normal text-chb-muted">· {products.length}개, 적은 순</span></p>
        <button type="button" onClick={close} aria-label="닫기" className="rounded-full px-2 text-xl text-chb-muted hover:text-chb-ink">×</button>
      </div>
      <div className="space-y-3 px-6 py-4">
        <ul className="list-disc space-y-1 pl-5 text-xs text-chb-muted">
          <li>1단계에서 계산한 대출 가능액 {formatWon(loanAmount)} 기준이에요. 비교 표의 월 상환액과 금액이 다를 수 있어요.</li>
          <li>상품마다 대출액과 기간이 달라서 월 상환액만으로 유불리를 정하기 어려워요.</li>
          <li>적은 순으로 놓았을 뿐, 추천 순위는 아니에요.</li>
        </ul>
        {dummy && <p role="alert" className="rounded-2xl bg-red-50 p-3 font-bold text-red-800">은행 상품 금리는 테스트용 가짜 데이터예요</p>}
        <div className="overflow-x-auto rounded-2xl border border-chb-line">
          <table className="w-full min-w-[32rem] border-collapse">
            <thead className="bg-chb-soft2">
              <tr className="text-left text-chb-muted">
                <th scope="col" className="p-3 font-semibold">은행 · 상품</th>
                <th scope="col" className="p-3 font-semibold">금리</th>
                <th scope="col" className="p-3 font-semibold">월 상환액</th>
                <th scope="col" className="p-3 font-semibold">대출 · 기간</th>
              </tr>
            </thead>
            <tbody>
              {products.map((x) => (
                <tr key={x.productId} className="border-t border-chb-line">
                  <td className="p-3"><span className="font-semibold text-chb-ink">{x.provider}</span> <span className="text-chb-muted">{x.name}</span></td>
                  <td className="p-3 text-chb-muted">{RATE_TYPE[x.rateType ?? ""] ?? "-"}</td>
                  <td className="p-3 font-bold whitespace-nowrap text-chb-ink">
                    {x.monthlyAtMin === null ? "-" : formatWon(x.monthlyAtMin)}
                    {x.monthlyAtMax !== null && x.monthlyAtMax !== x.monthlyAtMin && ` ~ ${formatWon(x.monthlyAtMax)}`}
                  </td>
                  <td className="p-3 whitespace-nowrap text-chb-muted">{formatWon(x.loanAmount)} · {x.termYears}년</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {asOf && <p className="text-xs text-chb-muted">데이터 기준일: 시중은행 상품 {asOf}</p>}
      </div>
    </dialog>
  );
}
