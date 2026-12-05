-- 4단계를 열 때 AI가 고른 '놓친 점': [{title, body, stage}]. 입력·사실 해시가 같으면 다시 부르지 않는다(무료 한도 절약)
create table public.blindspot_picks (
  plan_id uuid not null primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  input_hash text not null,
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (plan_id, user_id) references public.plans (id, user_id) on delete cascade
);

alter table public.blindspot_picks enable row level security;
create policy "owner read" on public.blindspot_picks for select to authenticated using (user_id = (select auth.uid()));
create policy "owner insert" on public.blindspot_picks for insert to authenticated with check (user_id = (select auth.uid()));
create policy "owner update" on public.blindspot_picks for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owner delete" on public.blindspot_picks for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.blindspot_picks from anon;
