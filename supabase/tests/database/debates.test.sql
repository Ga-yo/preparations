begin;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000f1', 'f1@test.local'),
  ('00000000-0000-4000-8000-0000000000f2', 'f2@test.local');
insert into public.plans (id, user_id) values
  ('00000000-0000-4000-8000-00000000f001', '00000000-0000-4000-8000-0000000000f1'),
  ('00000000-0000-4000-8000-00000000f002', '00000000-0000-4000-8000-0000000000f2');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000f1","role":"authenticated"}';
select lives_ok($$insert into public.debates (plan_id, input_hash, status, result) values ('00000000-0000-4000-8000-00000000f001', 'h', 'partial', '{}')$$, '본인 계획 토론 저장');
select lives_ok($$update public.debates set status = 'done' where input_hash = 'h'$$, 'partial을 done으로 갱신');
select throws_ok($$insert into public.debates (plan_id, input_hash, status, result) values ('00000000-0000-4000-8000-00000000f002', 'h', 'done', '{}')$$, null, null, '남의 계획에는 저장 불가');
select throws_ok($$insert into public.debates (plan_id, input_hash, status, result) values ('00000000-0000-4000-8000-00000000f001', 'h2', 'running', '{}')$$, '23514', null, '상태는 partial·done');
select is(public.bump_debate_usage(), 1, '토론 횟수 1');
select is(public.bump_debate_usage(), 2, '채팅과 따로 센다');

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000f2","role":"authenticated"}';
select is((select count(*)::int from public.debates), 0, '남의 토론은 보이지 않는다');

reset role;
set local role anon;
select throws_ok($$select * from public.debates$$, '42501', null, 'anon은 접근 불가');

select * from finish();
rollback;
