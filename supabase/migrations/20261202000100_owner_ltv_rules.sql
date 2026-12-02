-- 1주택·다주택 은행권 주택구입 주담대 LTV (2026-12-02 확인). M1 시드(20261103000100)는 이 행을 넣지 않아
-- 엔진이 rule_missing으로 대출 0원을 냈다. 결과는 같아도 근거가 "규칙 없음"이 아니라 규제(LTV 0%)가 되게 행을 둔다.
-- 갈아타기(처분조건부 1주택)는 앱이 주택 수에서 1을 빼 무주택 행을 쓴다(lib/agent/tools/get-budget budgetInput).
-- 선택 규칙은 M1 시드 주석과 같다: 지역 prefix가 있는 행(조건 4개)이 지방 비규제 행(조건 3개)보다 우선.
-- 서울은 전역이 규제지역이라 prefix 11 비규제 행은 두지 않는다.
-- 2026.6.30 금융위 가계부채 점검회의에서도 "다주택자는 수도권 내 주택 구입 시 규제지역 여부와 무관하게 0%" 유지.
insert into public.loan_rules (rule_type, area_type, region_prefix, buyer_type, lender_type, value, unit, effective_date, source, source_url, note) values
  ('ltv', 'regulated', null, 'one_house', 'bank', 0, 'percent', '2025-06-28',
   '금융위원회 보도자료 수도권 중심의 「가계부채 관리 강화 방안」 (2025.6.27)', 'https://www.fsc.go.kr/no010101/84824',
   '수도권·규제지역에서 1주택자가 기존 주택을 처분하지 않고 추가 주택을 구입하면 주택구입 목적 주담대 금지(LTV 0%). 10.15 대책 규제지역 유주택 0%와 같다'),
  ('ltv', 'non_regulated', '28', 'one_house', 'bank', 0, 'percent', '2025-06-28',
   '금융위원회 보도자료 수도권 중심의 「가계부채 관리 강화 방안」 (2025.6.27)', 'https://www.fsc.go.kr/no010101/84824',
   '수도권(인천) 1주택자 처분조건 없는 추가 구입 LTV 0%'),
  ('ltv', 'non_regulated', '41', 'one_house', 'bank', 0, 'percent', '2025-06-28',
   '금융위원회 보도자료 수도권 중심의 「가계부채 관리 강화 방안」 (2025.6.27)', 'https://www.fsc.go.kr/no010101/84824',
   '수도권(경기) 1주택자 처분조건 없는 추가 구입 LTV 0%'),
  ('ltv', 'regulated', null, 'multi_house', 'bank', 0, 'percent', '2025-06-28',
   '금융위원회 보도자료 수도권 중심의 「가계부채 관리 강화 방안」 (2025.6.27)', 'https://www.fsc.go.kr/no010101/84824',
   '수도권·규제지역 2주택 이상 보유자의 추가 주택구입 목적 주담대 금지(LTV 0%)'),
  ('ltv', 'non_regulated', '28', 'multi_house', 'bank', 0, 'percent', '2025-06-28',
   '금융위원회 보도자료 수도권 중심의 「가계부채 관리 강화 방안」 (2025.6.27)', 'https://www.fsc.go.kr/no010101/84824',
   '수도권(인천) 다주택자 LTV 0%'),
  ('ltv', 'non_regulated', '41', 'multi_house', 'bank', 0, 'percent', '2025-06-28',
   '금융위원회 보도자료 수도권 중심의 「가계부채 관리 강화 방안」 (2025.6.27)', 'https://www.fsc.go.kr/no010101/84824',
   '수도권(경기) 다주택자 LTV 0%'),
  ('ltv', 'non_regulated', null, 'one_house', 'bank', 60, 'percent', '2025-10-16',
   '금융위원회 보도자료 「주택시장 안정화 대책」 관련 「긴급 가계부채 점검회의」 개최 (2025.10.15)', 'https://www.fsc.go.kr/no010101/85432',
   '대책 문서 LTV 표: 비규제지역 무주택 70%, 유주택 60%. 지방(수도권 외 비규제) 기준. 1단계처럼 지역을 모를 때도 이 행(지역 미지정 경고와 함께)'),
  ('ltv', 'non_regulated', null, 'multi_house', 'bank', 60, 'percent', '2025-10-16',
   '금융위원회 보도자료 「주택시장 안정화 대책」 관련 「긴급 가계부채 점검회의」 개최 (2025.10.15)', 'https://www.fsc.go.kr/no010101/85432',
   '대책 문서 LTV 표: 비규제지역 유주택 60%. 지방(수도권 외 비규제) 기준');
