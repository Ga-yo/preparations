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

## 2026-12-01 실데이터 검증 (Task 14, 로컬 DB + 실제 Gemini)

**Failed or skipped**
- 원격 DB는 건드리지 않았다(db push·원격 수집 안 함). 실데이터는 로컬 Supabase에 구로구(11530)만 적재했다.
- 역 하루 승하차: `SEOUL_OPENAPI_KEY`가 아직 없어 수집 안 함 → 화면·토론에서 "데이터 없음".
- Gemini 429 상황은 실제로 만들지 못했다(무료 한도 안에서 모두 200).

**Unverified**
- 원격(실서비스) 데이터와 Vercel 배포 환경에서의 토론.
- 구로구 외 지역, 관심 단지 2곳·4곳 조합.

**Also changed**
- `collector/jobs/bus_stops.py`: 넣어 주신 파일이 data.go.kr 원본(CP949, 전국 227,102행)이라 원본 그대로 읽고 서울·인천·경기(65,262개)만 쓰게 했다(테스트 추가). 추린 `lon,lat` 파일도 계속 읽는다. 데이터 파일 자체는 커밋하지 않았다(22MB).
- 실데이터에서 찾은 화면 문제 2건 수정: "초등학교 거리**이**"·"공원 거리**은**" 조사 오류 → "~에서는 비교한 단지 중 가장 아쉬워요", 모든 단지 값이 같은 지표(환승 노선 1개씩)에 "가장 유리"가 모두 붙던 것 → 표시 안 함.
- 데이터 기준일 줄에 새 데이터 이름(상가 유형별 수·버스 정류장·준공업지역·역 승하차) 라벨 추가.
- `apps/web/scripts/gemini-parallel.mjs` 추가(Task 14 Step 2).

결과
- Gemini 동시 5개 × 2회: 10개 모두 200, 묶음당 1.4초·0.9초 → 동시 호출 수 제한 불필요(`CONCURRENCY` 안 만듦).
- 로컬 적재(구로구): 실거래 3,513건, 단지 278곳(좌표 278 전부), 상가 유형·버스 정류장 278곳 전부, 준공업 41곳·일반 237곳, 정비사업 매칭 3곳.
- 토론 1회차(삼호·천왕연지타운1단지·천왕 이펜하우스 1단지): 4.4초, 전문가 5명 모두 응답, 근거 ✓6·✗3(생활 전문가 근거 2개가 숫자를 써서 지워짐, 교육 1개 순위 틀림), 점수 A 9·B 4·C 1, 요약은 모델 문장.
- 토론 2회차(순서 바꿈, 새 입력): 3.8초, 근거 ✓8·✗1, 같은 단지(삼호아파트)가 1위, 요약은 템플릿(모델 문장이 규칙에 걸림).
- 같은 계획 다시 열기: `/api/debate` 호출 0회로 저장 결과 표시. 같은 입력 재요청 마지막 줄 `{"type":"saved","status":"done","cached":true}`, 사용 횟수 그대로(1).
- 화면 숫자 대조: 버스 정류장(46·31·32곳), 학원(51·18·11곳), 용적률(398·171·153%), 연식(30·13·15년), 생활 시설 합계(558·130·115곳)가 DB 값과 모두 같음.
- 390px 가로 넘침 없음. 스크린샷 `docs/screenshots/stage5-debate/`(1280 결과·모두 펼침, 390 결과).
- 스트리밍: 4초 안팎이라 꼭 필요하지는 않지만, 끝난 전문가부터 보여 주는 화면이라 유지.

발견한 것(고치지 않음, 판단 필요)
- 모델 요약에 "코드 점수"라는 내부 말이 나왔다. 스펙 6장 요약 프롬프트 원문의 "코드가 매긴 점수예요"를 따라 쓴 것으로 보인다. 프롬프트 문구를 "데이터로 매긴 점수"로 바꿀지 결정 필요.
- 예산 상세의 "예산·대출 가능액 초과"(필요 대출 > 1단계 대출 가능액)는 "예산 안"인데, 비교표 위험 요소는 "예산 초과"(중위가 > 지역 최대 예산)로 나온다. 기준이 달라 같은 단지에 반대로 보인다.

## 2026-12-01 오후: 승하차 API 교체 · 버스 파일 · 원격 반영 확인
- 역 승하차: 서울 열린데이터 대신 data.go.kr 15143845 서울교통공사 역별승하차인원(`getStnPsgr`, 기존 공공데이터 키, 최근 7일만 제공)으로 바꿨다. 로컬 실행: 7일 426,725행, 원본 241역 중 239역을 우리 역 이름과 맞춤(괄호 설명을 떼고 비교, 당고개·뚝섬유원지는 개명으로 안 맞음). 서울교통공사 역만 있어 코레일·9호선·신분당선 역은 "데이터 없음". 커밋 029b060.
- 버스 정류장: 원본(22MB)을 `bus_stops_national_raw.csv`로 이름 바꿔 git 제외, 서울·인천·경기 `lon,lat` 65,250개(1.4MB)를 `bus_stops_capital.csv`로 커밋(c2624e8).
- 원격 db push 확인(공개 키 읽기만): 새 열(`semi_industrial`·`shop_counts`·`bus_stop_count_500m`)·`area_price_per_m2`·`debates`(anon 거부) 모두 있음. 새 열은 아직 전부 비어 있음 → 원격 수집 필요.
