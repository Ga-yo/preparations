-- 토론 교통 지표: 역 하루 승하차(일평균)를 지하철역 pois.attrs.daily_riders에 넣는다. 환승 노선 수(attrs.line_count)는 pois 적재가 채운다
-- 반환값: 맞춘 역 이름 수(맞추지 못한 이름 수를 수집기가 로그에 남긴다)
create function public.set_station_riders(names text[], riders int[])
returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if cardinality(names) is distinct from cardinality(riders) then
    raise exception 'names and riders must have the same length' using errcode = '22023';
  end if;
  with v as (select * from unnest(names, riders) as v (name, riders)),
  u as (
    update public.pois p set attrs = p.attrs || jsonb_build_object('daily_riders', v.riders)
    from v where p.category = 'subway_station' and p.name = v.name
    returning p.name
  )
  select count(distinct u.name) into n from u;
  return n;
end $$;
revoke execute on function public.set_station_riders(text[], int[]) from public, anon, authenticated;
grant execute on function public.set_station_riders(text[], int[]) to service_role;
