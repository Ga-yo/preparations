-- 토론 교통 지표: 단지별 반경 500m 버스 정류장 수. 정류장 원본은 저장하지 않는다(원칙 11)
alter table public.complexes add column bus_stop_count_500m integer check (bus_stop_count_500m >= 0);

create function public.set_bus_stop_counts(ids bigint[], counts int[])
returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if cardinality(ids) is distinct from cardinality(counts) then
    raise exception 'ids and counts must have the same length' using errcode = '22023';
  end if;
  update public.complexes c set bus_stop_count_500m = v.n
  from unnest(ids, counts) as v (id, n)
  where c.id = v.id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.set_bus_stop_counts(bigint[], int[]) from public, anon, authenticated;
grant execute on function public.set_bus_stop_counts(bigint[], int[]) to service_role;
