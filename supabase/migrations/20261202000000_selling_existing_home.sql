-- 갈아타기: 새 집을 사면 기존 주택 하나를 처분할 예정. 체크하면 대출 유형·취득세 계산에서 주택 수를 1 뺀다(lib/agent/tools/get-budget budgetInput)
alter table public.financial_profiles add column selling_existing_home boolean not null default false;
