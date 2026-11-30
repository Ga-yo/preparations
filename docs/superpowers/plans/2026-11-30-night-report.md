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
