# 2026-11-30 밤 실행 보고 (계획 2026-11-30-stage4-invest-stage5-debate, Part B~G)

사용자가 자는 동안 질문 없이 진행했다. 결정은 `.superpowers/sdd/2026-11-30-stage4-invest-stage5-debate/progress.md`의 `Ruling:` 줄에 있고, 파트별 요점을 아래에 옮긴다. push·PR·원격 db push·원격 수집은 하지 않았다.

## Part B. 토론용 데이터 보강 (브랜치 feat/debate-data)

**Failed or skipped**
- Task 6: `SEOUL_OPENAPI_KEY`가 없어 실제 승하차 API는 부르지 않았다(코드·fixture 테스트까지).
- Task 7: 버스 정류장 CSV(`collector/data/bus_stops_capital.csv`)는 만들지 않았다. Step 1(수동 데이터 준비) 건너뜀. 그래서 `bus_stops` job은 CSV가 생길 때까지 실행하면 실패한다.

**Unverified**
- 원격 DB에서의 마이그레이션 3개(로컬 `supabase migration up --local`로만 적용).
- 상가 유형별 개수·준공업 여부를 실제 원격 단지에 넣은 결과(원격 수집 안 함). 준공업은 신도림동 실호출 1회로 응답 형태만 확인했다(484건 중 238건 준공업, 모두 platGbCd=0).

**Also changed**
- `pois` 적재 시 `attrs.line_count`가 생겨 기존 `test_station_rows` 기대값에 `line_count: 1`을 더했다.
- `packages/db-types/database.types.ts` 재생성(새 열 `shop_counts`, `bus_stop_count_500m`, RPC 3개).
- `collector/.env.example`에 `SEOUL_OPENAPI_KEY=` 추가, `collector/data/README.md`에 버스 CSV 절(아직 없음) 추가.
- 지번이 없는 단지는 `semi_industrial`을 false가 아니라 null(미판정)로 둔다(계획은 "아니면 false").

| Task | 커밋 | 내용 |
|---|---|---|
| 5 상가 유형별 개수 | 6f3de10 | `SHOP_TYPES`·`shop_type`·`typed_points`, `set_shop_type_counts`, freshness `complexes:shop_types` |
| 6 환승 노선 수·승하차 | ece0ef4 | `pois.attrs.line_count`, `jobs/subway_ridership.py`, `set_station_riders`(맞춘 이름 수 반환) |
| 7 버스 정류장 수 | 652a290 | `jobs/bus_stops.py`, `set_bus_stop_counts`, 테스트용 fixture CSV |
| 8 준공업 여부 | 7dcbd08 | `jobs/zoning.py`(`complexes.fetch` 재사용), 신도림동 응답 fixture |

테스트
- `cd collector && uv run pytest -q` → 138 passed
- `cd apps/web && pnpm test` → 454 passed, `pnpm typecheck` 통과, `pnpm lint` 오류 0(기존 경고 1)
- 각 Task RED: 모듈 없음(ModuleNotFound/AttributeError) → GREEN. `shops.run()` 유형별 RPC 테스트는 구현 뒤 작성, 호출을 빼면 실패하는 것으로 확인.

깨어서 할 일
1. 서울 열린데이터광장 인증키를 받아 `SEOUL_OPENAPI_KEY`로 수집기 환경(로컬 `.env`, Actions secret)에 넣기.
2. data.go.kr 15067528 CSV를 받아 README 규칙대로 `collector/data/bus_stops_capital.csv` 만들기.
3. PR 머지 후 원격 `db push`(마이그레이션 `20261201000000`~`20261201000300`) → `shops`·`pois`·`subway_ridership`·`bus_stops`·`zoning` 수집 실행.

## Part C. 토론 계산 엔진 (브랜치 feat/debate-calc, LLM 없음)

**Failed or skipped**
- 없음.

**Unverified**
- `area_price_per_m2` RPC는 로컬 빈 DB에 임시 거래 4건을 넣고 롤백하는 방식으로만 확인했다(㎡당 1,000만·1,500만·2,000만 → 1,500만, 100㎡ 제외). 원격 실데이터로는 안 돌렸다.
- 새 수집 열(상가 유형·버스·승하차·준공업)이 원격에 비어 있으면 그 지표는 모두 "데이터 없음"이 되고 전문가는 그 지표로 주장할 수 없다(의도한 동작). 실데이터로 슬라이스 모양을 보지 않았다.

**Also changed**
- `compareComplexesTool` 본문을 `compareWith(l, ids, ctx)`로 꺼냈다(토론 입력이 조건을 한 번만 읽도록). 기존 비교 테스트 21개 그대로 통과.
- `ConditionContext`에 `prefs`(2단계 생활 선호) 추가, 테스트용 `fakeDb`에 `gte()`, `mk()`에 `tables` 옵션 추가.
- 스펙 11장에 대중교통 발언권 결정값(예 4 · 아니오 1 · 입력 없음 3)을 적고 12장 "아직 정할 것"에서 뺐다.
- `DebateInput`에 시세 흐름(`trend`, 참고용)을 더했다(계획 인터페이스에는 없음).
- 준공업지역 단지는 용적률·사분면을 "데이터 없음"으로 둔다(스펙 4장 "준공업에는 용적률 여유 주장 금지").

| Task | 커밋 | 내용 |
|---|---|---|
| 9a 시세·월 상환액 | b980548 | `lib/calc/market.ts`, RPC `area_price_per_m2` |
| 9b 발언권·검증·집계 | 40d08f7 | `lib/calc/debate.ts`(METRICS·weightsFor·rankSlice·verifyClaim·tally·alternatives·tradeoffs), 스펙 11장 |
| 9c 토론 입력 | c406509 | `lib/agent/debate/input.ts`(`loadDebateInput`·`sliceFor`), 타입 재생성 |

테스트
- RED: 9a·9b·9c 모두 모듈 없음 → GREEN. 9b는 스펙 예시(A 7 · C 6 · B 3, 예산 빼면 C, 투자 5면 C)와 검증 이유 6종·동점·hasNumber를 담은 22개.
- `cd apps/web && pnpm test` → 483 passed, `pnpm typecheck` 통과, `pnpm lint` 오류 0(기존 경고 1)
- `cd collector && uv run pytest -q` → 138 passed

깨어서 할 일
- 없음(원격 반영은 Part B와 함께: db push에 `20261201000400_area_price.sql` 포함).

## Part D·E. AI 라운드 · 저장·한도·API (브랜치 feat/debate-api)

**Failed or skipped**
- 없음. 실제 Gemini는 부르지 않았다(fake client·vi.mock만).

**Unverified**
- 실제 모델이 스펙 6장 프롬프트에 맞는 JSON을 내는지, 동시 5개 호출이 무료 분당 한도에 걸리는지(Task 14).
- `/api/debate` 스트림을 실제 브라우저·Vercel에서 받아 본 적 없음(단위 테스트에서 NDJSON 줄만 확인).

**Also changed**
- `/api/debate`는 요청한 ids 중 **지금 관심 단지인 것만** 받는다(조건 변경으로 빠진 단지는 토론하지 않음).
- 저장된 `done` 결과는 단지 비교 조회도 하지 않고 바로 흘린다. `GEMINI_API_KEY`가 없으면 횟수를 쓰기 전에 502로 막는다.
- 스트림을 시작한 뒤라 Gemini 429는 항상 마지막 줄 `{"type":"error","error":"llm_quota"}`로 온다(HTTP 503 JSON이 아님).
- 요약 단계의 실패·429는 토론 전체를 끊지 않고 템플릿 문장으로 바꾼다(집계는 이미 끝났으므로).
- pgTAP `supabase/tests/database/debates.test.sql` 추가(RLS, 상태 값, 채팅과 별도 횟수).

| Task | 커밋 | 내용 |
|---|---|---|
| 10 패널·프롬프트·라운드 | 98a3dd3 | `lib/agent/debate/panel.ts`(스펙 4장 표·6장 원문), `run-debate.ts`(1라운드·반박·집계·요약, `DebateQuotaError`, resume) |
| 11 저장·한도·API | 64322db | `debates`·`debate_usage`·`bump_debate_usage`, `/api/debate` NDJSON, `DAILY_DEBATE_LIMIT = 3` |

Review Focus 5개 상황과 덮는 테스트

| 상황 | 테스트 | 결과 |
|---|---|---|
| 관심 단지 2곳 미만이면 AI 없이 400 `need_two_or_more` | `app/api/debate/route.test.ts` "관심 단지가 2곳 미만이면…"(ids `[1]`, 관심 단지가 아닌 9가 섞인 `[1, 9]`) | 통과, `runDebate`·횟수 0회 |
| 용적률·연식 null, 준공업 null 후보 | `lib/calc/quadrant.test.ts`(Task 1·3: null 축은 빠지고 excluded 수, 준공업 null은 일반 점), `lib/agent/debate/input.test.ts`(준공업은 용적률·사분면 데이터 없음) | 통과 |
| 깨진 JSON·없는 라벨 "E"·허용 안 된 지표·근거 없는 1순위 → 그 전문가만 0점 | `lib/agent/debate/run-debate.test.ts` "깨진 JSON…", "비교 대상에 없는 단지…", `lib/calc/debate.test.ts` countedPick | 통과 |
| 같은 입력 재요청: 저장된 done이면 AI 0회·횟수 안 셈 | `route.test.ts` "저장된 done 결과는 바로 흘리고…" | 통과 |
| 1라운드 429 → partial 저장, 이어 하기는 서버 partial로·횟수 안 셈·body 결과 무시 | `run-debate.test.ts` "1라운드 중 429면…"(resume 시 남은 전문가 1명만 호출), `route.test.ts` "Gemini 429면 partial…", "resume이면…"(body의 `result`는 무시) | 통과 |

테스트
- RED: Task 10·11 모두 모듈 없음 → GREEN(route 테스트는 가짜 DB 재귀 오류를 고친 뒤 7/7).
- `cd apps/web && pnpm test` → 496 passed, `pnpm typecheck` 통과, `pnpm lint` 오류 0(기존 경고 1)
- `supabase test db` → PASS(새 debates 포함 전체)
- `cd collector && uv run pytest -q` → 138 passed

깨어서 할 일
- 원격 db push에 `20261201000500_debates.sql` 포함.

## Part F·G. 5단계 화면 · 실검증 (브랜치 feat/debate-ui)

**Failed or skipped**
- Task 14(Gemini 실검증): `apps/web/.env.local`에 `GEMINI_API_KEY`가 없어 건너뛰었다(동시 5개 호출 실측, 끝까지 돌리기, 소요 시간 모두 안 함). `apps/web/scripts/gemini-parallel.mjs`도 만들지 않았다.
- `docs/screenshots/stage5-debate/` 스크린샷: 원격 DB에 새 마이그레이션(열·RPC·debates)이 없어 실데이터로는 토론 패널이 그려지지 않아 만들지 않았다. 로컬 DB는 비어 있다.

**Unverified**
- 토론 패널·결과 카드·반박 스레드·확장 비교표의 실제 화면 모습(Figma 대조 포함). 타입·린트·단위 테스트만 통과.
- 스트림을 실제 브라우저에서 받는 동작, "토론 멈추기", "남은 전문가만 다시 부르기".

**Also changed**
- 원격 DB에 새 열이 없을 때도 5단계가 깨지지 않게 `compareForPlan`이 토론 지표 실패를 삼키고 비교표만 준다. Playwright로 새 익명 계획(8604f5b4…)을 만들어 원격 데이터로 5단계를 열어 확인: 비교표 표시, 토론 패널 숨김, 390px 가로 넘침 없음.
- `ChatPanel`에 `chb:ask` 이벤트 수신 추가("더 궁금한 점" 칩이 질문을 입력란에 채움, 보내기는 사용자가).
- 리포트도 `compareForPlan` 결과를 저장하므로 새로 만드는 리포트의 비교표에도 전문가 다섯 묶음이 보인다(이전 리포트는 그대로).
- 최종 리뷰 수정 3건: 토론 중 멈춰도 서버가 끝까지 돌고 `done` 저장, 승하차 API의 `RESULT` 오류·비 JSON 감지와 빈 결과 실패 처리, `hasNumber`가 "세 곳"·"두 노선" 같은 고유어 수도 거름.
- 스펙 10장: Gemini 429는 HTTP 503이 아니라 스트림 마지막 줄로 알린다고 적음.
- 3000 포트 dev 서버는 원래 떠 있던 것(pid 79605)이라 끄지 않았다. 내가 띄운 서버는 없다.

| Task | 커밋 | 내용 |
|---|---|---|
| 12 토론 패널 | 60888c4, 5c95fd0 | `stream.ts`·`copy.ts`(+테스트), `lib/agent/debate/key.ts`, `DebatePanel`·`ExpertRow`·`VerdictCard`, `savedDebateForPlan`·`debateUsedToday` |
| 13 비교표 확장 | 2302e3f, 9dc154d | `compareForPlan`이 토론 지표(debate) 함께 반환, 비교표 다섯 묶음, 실패 시 비교표만 |
| 14 Gemini 실검증 | — | 건너뜀(키 없음) |
| 최종 리뷰 수정 | 1645e34 | 위 3건 |

테스트
- RED: stream·copy·savedDebateForPlan·compareForPlan(debate)·실패 시 비교표·리뷰 3건 모두 실패 확인 후 GREEN.
- `cd apps/web && pnpm test` → 509 passed, `pnpm typecheck` 통과, `pnpm lint` 오류 0(기존 경고 1)
- `cd collector && uv run pytest -q` → 140 passed, `supabase test db` → PASS

깨어서 할 일
1. `apps/web/.env.local`에 `GEMINI_API_KEY`를 넣고 Task 14 진행(동시 5개 호출 실측 → 429면 `runDebate`에 동시 호출 수 제한).
2. 브랜치 4개(feat/debate-data → feat/debate-calc → feat/debate-api → feat/debate-ui) 검토 후 push·PR(쌓인 브랜치라 앞에서부터 머지).
3. 머지 후 원격 `supabase db push`(마이그레이션 `20261201000000`~`20261201000500`) → 수집(`shops`·`pois`·`zoning`, 키·CSV 준비되면 `subway_ridership`·`bus_stops`).
4. 그다음 5단계 토론 화면 스크린샷(1280·390)을 `docs/screenshots/stage5-debate/`에 저장하고 Figma와 대조.
5. 남겨 둔 작은 문제 7건은 `.superpowers/sdd/…/progress.md`의 `minor (deferred)` 줄 참고.
