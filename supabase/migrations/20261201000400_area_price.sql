-- 토론 예산 지표 "동네 시세 대비": 같은 법정동(10자리)·같은 면적 범위·기간의 ㎡당 중위 거래가.
-- 거래 필터는 complexes_for_conditions와 같다(해제 신고·직거래 제외). 거래가 없으면 null
create function public.area_price_per_m2(p_region_code text, area_min numeric default null, area_max numeric default null, months int default 12)
returns numeric
language plpgsql stable set search_path = '' as $$
declare v numeric;
begin
  if p_region_code is null or p_region_code !~ '^[0-9]{10}$' then
    raise exception 'p_region_code must be a ten-digit code' using errcode = '22023';
  end if;
  if months is null or months not between 1 and 24 then
    raise exception 'months must be between 1 and 24' using errcode = '22023';
  end if;
  select round(percentile_cont(0.5) within group (order by t.deal_amount / t.exclusive_area)::numeric) into v
  from public.transactions t
  where t.region_code = p_region_code::char(10)
    and t.exclusive_area > 0
    and t.cancel_date is null
    and t.deal_type is distinct from '직거래'
    and t.deal_date >= ((now() at time zone 'Asia/Seoul')::date - make_interval(months => area_price_per_m2.months))::date
    and (area_price_per_m2.area_min is null or t.exclusive_area >= area_price_per_m2.area_min)
    and (area_price_per_m2.area_max is null or t.exclusive_area <= area_price_per_m2.area_max);
  return v;
end $$;
revoke execute on function public.area_price_per_m2(text, numeric, numeric, int) from public;
grant execute on function public.area_price_per_m2(text, numeric, numeric, int) to anon, authenticated;
