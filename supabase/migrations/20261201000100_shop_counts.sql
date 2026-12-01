-- 토론 생활·교육 지표: 단지별 반경 500m 상가 유형별 개수(스펙 5장). 원본 상가는 저장하지 않는다
alter table public.complexes add column shop_counts jsonb;  -- {"grocery","daily","medical","food","service","academy"}

create function public.set_shop_type_counts(ids bigint[], counts jsonb[])
returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if cardinality(ids) is distinct from cardinality(counts) then
    raise exception 'ids and counts must have the same length' using errcode = '22023';
  end if;
  update public.complexes c set shop_counts = v.n
  from unnest(ids, counts) as v (id, n)
  where c.id = v.id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.set_shop_type_counts(bigint[], jsonb[]) from public, anon, authenticated;
grant execute on function public.set_shop_type_counts(bigint[], jsonb[]) to service_role;
