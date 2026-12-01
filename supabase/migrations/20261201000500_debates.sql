-- 5단계 AI 전문가 토론 결과. 입력 해시(관심 단지·1~3단계 입력·날짜)가 같으면 AI를 다시 부르지 않고 이 행을 보여 준다.
-- partial: Gemini 한도(429)로 끊긴 결과. "남은 전문가만 다시 부르기"는 서버가 이 행을 읽어 이어 간다
create table public.debates (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  input_hash text not null,
  status text not null check (status in ('partial', 'done')),
  result jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_id, input_hash),
  foreign key (plan_id, user_id) references public.plans (id, user_id) on delete cascade
);
create index debates_plan_idx on public.debates (plan_id, updated_at desc);

alter table public.debates enable row level security;
create policy "owner read" on public.debates for select to authenticated using (user_id = (select auth.uid()));
create policy "owner insert" on public.debates for insert to authenticated with check (user_id = (select auth.uid()));
create policy "owner update" on public.debates for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owner delete" on public.debates for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.debates from anon;

-- 토론 하루 실행 수. 채팅 한도(chat_usage)와 따로 센다. 쓰기는 아래 security definer 함수로만
create table public.debate_usage (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  count int not null default 0,
  primary key (user_id, day)
);
alter table public.debate_usage enable row level security;
create policy "owner read" on public.debate_usage for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.debate_usage from anon, authenticated;

create function public.bump_debate_usage() returns int
language sql security definer set search_path = '' as $$
  insert into public.debate_usage (user_id, day, count)
  values (auth.uid(), (now() at time zone 'Asia/Seoul')::date, 1)
  on conflict (user_id, day) do update set count = public.debate_usage.count + 1
  returning count;
$$;
revoke execute on function public.bump_debate_usage() from public, anon;
grant execute on function public.bump_debate_usage() to authenticated;
