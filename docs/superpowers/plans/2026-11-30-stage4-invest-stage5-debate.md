# 4단계 투자지표 + 5단계 AI 전문가 토론 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 4단계 후보 목록에 "투자지표로 보기"(용적률 × 연식 사분면 지도 + 투자성 순 목록)를 추가하고, 5단계에 전문가 AI 5명이 1순위를 고르고 반박하면 코드가 검증·집계하는 토론을 만든다.

**Architecture:** 숫자·판정·순위는 전부 `apps/web/lib/calc`의 순수 함수(사분면, 시세, 검증, 집계)가 만들고, AI는 `lib/agent/debate`에서 순위만 받은 데이터로 1순위·근거·반박·요약 문장만 쓴다. 새 지표는 collector가 미리 적재하고(원칙 3), 토론 결과는 `debates` 테이블에 입력 해시로 저장해 다시 열면 AI를 부르지 않는다. 화면은 기존 4단계 layout/page 구조와 5단계 page에 클라이언트 컴포넌트를 붙인다.

**Tech Stack:** Next.js 16 App Router, TypeScript, zod 4, vitest, openai SDK(Gemini `gemini-3.5-flash-lite`), Supabase Postgres(RPC·RLS), Python collector(uv, pytest, PublicDataReader, requests).

**Spec:** `docs/designs/stage5-ai-debate.md` (브랜치 `docs/stage5-ai-debate-spec`). 프롬프트 원문(6장), 검증 규칙(7장), 지도 규칙(9장), 화면 규칙(8장)은 스펙을 그대로 따른다. 이 계획은 파일·이름·순서·테스트를 정한다.

## Global Constraints
- 숫자는 코드만 만든다. AI 출력(`say`, `says`, `concede`, 요약)에 숫자가 있으면 버린다(CLAUDE.md 원칙 1, 스펙 7장).
- AI에는 단지 이름·주소를 보내지 않고 A~D 라벨과 지표 순위만 보낸다(원칙 9).
- 에이전트는 공공 API를 실시간 호출하지 않는다. 새 지표는 collector 배치로 적재(원칙 3).
- 툴·API 인자는 평평한 스키마 + zod(원칙 4). 스키마 변경은 `supabase/migrations/` 파일로만(원칙 6). 사용자 데이터 테이블은 RLS(원칙 7).
- Gemini 429 → 응답 503 `{ error: "llm_quota" }`. 토론 하루 한도 `DAILY_DEBATE_LIMIT = 3`, 채팅 한도(`DAILY_CHAT_LIMIT`)와 별도 카운터. 초과 → 429 `{ error: "debate_limited", limit: 3 }`.
- 키가 URL에 실리는 API(data.go.kr `serviceKey=`, 서울 열린데이터 경로 키)는 예외·로그에 URL을 남기지 않는다(`from None`, 상태코드·예외 이름만).
- 새 비밀값 `SEOUL_OPENAPI_KEY`는 collector 전용, `.env.example`에만 이름 추가.
- 사분면 상수: `FAR_LINE = 200`, `AGE_LINE = 30`, `FAR_AXIS_MAX = 500`, `SEMI_INDUSTRIAL_FAR_CAP = 400`. 경계: 용적률 `<= 200`이면 저용적, 연식 `>= 30`이면 노후.
- 단지 라벨 A~D(최대 4곳), 반박 익명 라벨 P/Q/R/S.
- 문구는 해요체, 이모지는 ✓ ✗ 🔒 ⭐만(스펙 8장). 단지 색 변수 A 파랑 · B 보라 · C 주황 · D 분홍.
- 원격 DB에 마이그레이션 적용(`supabase db push`)과 원격 수집 실행은 PR 머지 후 사용자 확인을 받고 한다(메모리: 원격 키 쓰는 법).

## Review Focus
- 관심 단지가 조건 변경 등으로 2곳 미만이 된 상태에서 토론 API를 부르면 AI를 부르지 않고 `400 { error: "need_two_or_more" }` → Task 11 테스트.
- 용적률·연식이 null인 후보, 준공업 여부가 아직 수집 안 된(null) 후보: 지도에서 빠지거나(null 축) 일반 점(준공업 null은 false 취급)으로 그려지고 제외 개수가 맞아야 함 → Task 1, Task 3 테스트.
- 모델이 깨진 JSON, 비교 대상에 없는 라벨("E"), 허용 안 된 지표, 근거 없는 1순위를 돌려줘도 그 전문가만 0점이고 토론은 끝까지 돈다 → Task 9 테스트.
- 같은 입력으로 다시 열거나 빠르게 두 번 누름: 저장된 `done` 결과면 AI 호출 0회·횟수 안 셈 → Task 11 테스트.
- 1라운드 중 Gemini 429: 끝난 전문가 결과는 `partial`로 저장되고, "남은 전문가만 다시 부르기"는 저장된 partial을 서버에서 읽어 이어 가며 횟수를 다시 세지 않는다(클라이언트가 보낸 결과는 믿지 않음) → Task 11 테스트.

---

## Part A. 4단계 투자지표 (PR 1)

### Task 1: 사분면 판정 순수 함수

**Files:**
- Create: `apps/web/lib/calc/quadrant.ts`
- Test: `apps/web/lib/calc/quadrant.test.ts`

**Interfaces:**
- Produces:
  - `export const FAR_LINE = 200, AGE_LINE = 30, FAR_AXIS_MAX = 500, SEMI_INDUSTRIAL_FAR_CAP = 400;`
  - `export type Quadrant = 1 | 2 | 3 | 4;`
  - `export function ageYears(approvalYear: number | null, todayYear: number): number | null` — `todayYear - approvalYear`(연 단위). `ComplexRow`에는 `approval_year`만 있어 연 단위로 정한다(스펙의 "만 나이처럼"은 연 단위로 바꿔 적는다, Step 5).
  - `export function classifyQuadrant(far: number | null, age: number | null, semiIndustrial: boolean | null): Quadrant | null` — 준공업 true면 null, 축 값 null이면 null.
  - `export const INVEST_ORDER: Quadrant[] = [2, 3, 1, 4];`
  - `export function compareInvest(a: InvestKey, b: InvestKey): number` where `type InvestKey = { quadrant: Quadrant | null; semi: boolean; far: number | null; age: number | null }` — 순서: INVEST_ORDER → 준공업 → 데이터 없음, 같은 사분면은 용적률 오름차순, 같으면 연식 내림차순.
  - `export function yAxisMax(ages: number[]): number` — `Math.ceil((Math.max(...ages, AGE_LINE) + 4) / 5) * 5`.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { ageYears, classifyQuadrant, compareInvest, yAxisMax } from "./quadrant";

describe("classifyQuadrant", () => {
  it.each([
    [199.99, 30, 2], [200, 30, 2], [200.01, 30, 1], [200, 29, 3], [200.01, 29, 4], [150, 31, 2],
  ])("far %s age %s -> %s", (far, age, q) => expect(classifyQuadrant(far, age, false)).toBe(q));
  it("준공업은 사분면을 매기지 않는다", () => expect(classifyQuadrant(150, 35, true)).toBeNull());
  it("준공업 미수집(null)은 일반 단지로 본다", () => expect(classifyQuadrant(150, 35, null)).toBe(2));
  it("축 값이 없으면 null", () => {
    expect(classifyQuadrant(null, 35, false)).toBeNull();
    expect(classifyQuadrant(150, null, false)).toBeNull();
  });
});
it("ageYears", () => { expect(ageYears(1991, 2026)).toBe(35); expect(ageYears(null, 2026)).toBeNull(); });
it("yAxisMax는 30년 기준선을 항상 담는다", () => { expect(yAxisMax([8, 12])).toBe(35); expect(yAxisMax([40])).toBe(45); expect(yAxisMax([])).toBe(35); });
it("투자성 순서", () => {
  const k = (quadrant: 1 | 2 | 3 | 4 | null, far: number | null, age: number | null, semi = false) => ({ quadrant, semi, far, age });
  const sorted = [k(4, 280, 8), k(null, 350, 31, true), k(2, 189, 35), k(null, null, 20), k(3, 185, 28), k(2, 140, 40), k(1, 225, 38)].sort(compareInvest);
  expect(sorted.map((x) => x.far)).toEqual([140, 189, 185, 225, 280, 350, null]);
});
```

- [ ] **Step 2: Run** `pnpm --filter web test -- quadrant` → FAIL (module not found).
- [ ] **Step 3: Implement** the functions above in `apps/web/lib/calc/quadrant.ts`. 상단 주석에 기준선 의미(200%: 더 지을 여유, 30년: 재건축 검토 최소 연한) 한 줄씩.
- [ ] **Step 4: Run** `pnpm --filter web test -- quadrant` → PASS.
- [ ] **Step 5: Spec sync + commit.** 스펙 5장 투자 표의 연식 계산을 "기준 연도 − 사용승인 연도(연 단위)"로 고친다.

```bash
git add apps/web/lib/calc/quadrant.ts apps/web/lib/calc/quadrant.test.ts docs/designs/stage5-ai-debate.md
git commit -m "feat(calc): 투자 사분면 판정·투자성 순서 순수 함수"
```

### Task 2: 준공업 여부·지번 주소를 후보 행에 싣기

**Files:**
- Create: `supabase/migrations/20261201000000_invest_view.sql`
- Modify: `apps/web/lib/calc/conditions.ts:23-30` (`ComplexRow`)
- Modify: `apps/web/lib/agent/tools/test-fixtures.ts:31` (`complex()` fixture)
- Modify: `packages/db-types` (supabase gen types 재생성)

**Interfaces:**
- Produces: `ComplexRow`에 `semi_industrial: boolean | null; jibun_address: string | null` 추가. `complexes.semi_industrial boolean`(기본 null = 미수집), `complexes.zoning_checked_on date`.

- [ ] **Step 1: Migration.** `alter table public.complexes add column semi_industrial boolean, add column zoning_checked_on date;` 그리고 `complexes_for_conditions`를 `20261125000000_route_points.sql`과 같은 방식(drop → create, 같은 인자·검증, 같은 revoke/grant)으로 다시 만들되 반환 열 끝에 `semi_industrial boolean, jibun_address text`를 추가한다. 다른 RPC가 이 함수 반환형에 의존하면(grep `complexes_for_conditions`) 같이 고친다.
- [ ] **Step 2: Apply locally** `supabase db reset` (로컬) → 성공. `supabase gen types typescript --local > packages/db-types/src/database.ts`(기존 생성 경로를 따른다).
- [ ] **Step 3: `ComplexRow`·fixture 갱신.** fixture `complex()`에 `semi_industrial: null, jibun_address: null`.
- [ ] **Step 4: Run** `pnpm --filter web typecheck && pnpm --filter web test` → PASS(기존 테스트 전부).
- [ ] **Step 5: Commit** `git commit -m "feat(db): 후보 행에 준공업 여부·지번 주소 추가"`

### Task 3: 투자성 정렬과 지도 점 계산

**Files:**
- Modify: `apps/web/lib/calc/fit.ts:45` (`rankComplexes`)
- Modify: `apps/web/lib/agent/tools/search-complexes.ts`
- Modify: `apps/web/app/plans/[planId]/stage/4/actions.ts` (`searchForPlan`, 새 `investMapForPlan`)
- Test: `apps/web/lib/calc/fit.test.ts`, `apps/web/lib/calc/quadrant.test.ts`, `apps/web/lib/agent/tools/search-complexes.test.ts`

**Interfaces:**
- Consumes: Task 1 `classifyQuadrant`, `ageYears`, `compareInvest`.
- Produces:
  - `export type RankOrder = { by: "fit" } | { by: "invest"; todayYear: number };`
  - `rankComplexes(c, rows, budgets, limit, offset = 0, order: RankOrder = { by: "fit" }): RankedComplex[]` — 필수 조건 거르기·fit 계산은 그대로, invest면 `compareInvest`로 전체 정렬한 뒤 자른다.
  - `export interface InvestPoint { complex_id: number; name: string; far: number; age: number; quadrant: Quadrant | null; semi: boolean }`
  - `export function investPoints(rows: ComplexRow[], todayYear: number): { points: InvestPoint[]; excluded: number }` (quadrant.ts) — 축 값 null은 `excluded`로 센다. 준공업 점은 배열 끝(맨 위에 그림).
  - `searchComplexes` 스키마에 `sort: z.enum(["fit", "invest"]).default("fit")`. 결과 행에 `quadrant`를 붙이지 않는다(화면이 Task 1 함수로 계산).
  - `searchForPlan(planId: string, offset = 0, sort: "fit" | "invest" = "fit"): Promise<ToolResult>`
  - `investMapForPlan(planId: string): Promise<{ points: InvestPoint[]; excluded: number; total: number } | { error: string }>` — `loadConditionContext` → 필수 조건 통과 행 → `investPoints`.

- [ ] **Step 1: Failing tests.**
  - `fit.test.ts`: `rankComplexes(c, rows, budgets, 2, 0, { by: "invest", todayYear: 2026 })`가 2사분면 단지를 fit 점수와 무관하게 먼저 준다. offset 2는 다음 순서를 준다.
  - `quadrant.test.ts`: `investPoints`에 `floor_area_ratio: null` 1곳, `approval_year: null` 1곳을 넣으면 `excluded === 2`, 준공업 true 행이 `points`의 마지막.
  - `search-complexes.test.ts`: `run({ sort: "invest" })`가 invest 순서, 인자 생략 시 기존 fit 순서 그대로(회귀).
- [ ] **Step 2: Run** `pnpm --filter web test -- fit quadrant search-complexes` → FAIL.
- [ ] **Step 3: Implement** as in Interfaces.
- [ ] **Step 4: Run** same → PASS. `pnpm --filter web typecheck` → PASS.
- [ ] **Step 5: Commit** `git commit -m "feat(stage4): 투자성 순 정렬과 지도 점 계산"`

### Task 4: 4단계 "리스트로 보기 / 투자지표로 보기" 화면

**Files:**
- Create: `apps/web/app/plans/[planId]/_components/InvestMap.tsx` (SVG, 4·5단계 공용)
- Create: `apps/web/app/plans/[planId]/stage/4/_components/ViewToggle.tsx` (client)
- Create: `apps/web/app/plans/[planId]/stage/4/_components/InvestView.tsx` (client: 지도 + 2×2 안내 + 사분면 묶음 목록)
- Modify: `apps/web/app/plans/[planId]/stage/4/layout.tsx` (토글, server action `loadInvest`, `loadMore`에 sort 전달)
- Modify: `apps/web/app/plans/[planId]/stage/4/_components/CandidateList.tsx` (`RowBody`에 용적률 표시 한 줄, 재사용)
- Test: `apps/web/app/plans/[planId]/stage/4/_components/invest-view.test.ts` (순수 헬퍼만)

**Interfaces:**
- Consumes: Task 3 `investMapForPlan`, `searchForPlan(..., "invest")`, `candidateItems`; Task 1 상수·`yAxisMax`·`classifyQuadrant`.
- Produces:
  - `InvestMap({ points, excluded, selectedId, favorites, compact, onSelect }: { points: InvestPoint[]; excluded: number; selectedId?: number; favorites: Record<number, "A" | "B" | "C" | "D">; compact?: boolean; onSelect?: (id: number) => void })`
  - `export function plotX(far: number, width: number): number` / `plotY(age: number, yMax: number, height: number): number` (InvestMap.tsx에서 export, 500% 초과는 상한에 붙임)
  - `export function groupByQuadrant<T extends { quadrant: Quadrant | null; semi: boolean }>(items: T[]): { key: Quadrant | "semi" | "none"; items: T[] }[]` (InvestView.tsx, INVEST_ORDER → semi → none 순)
  - localStorage 키 `"stage4-view"` 값 `"list" | "invest"`, 기본 `"list"`. 읽기/쓰기는 try/catch.

- [ ] **Step 1: Failing tests** (`invest-view.test.ts`): `plotX(600, 1000)`이 `plotX(500, 1000)`과 같다, `plotX(200, 1000) === 400`(왼쪽 여백 0 기준으로 테스트할 수 있게 여백은 호출부에서 더함), `groupByQuadrant` 순서가 2,3,1,4,semi,none이고 빈 묶음은 빠진다.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
  - `InvestMap`: 스펙 9장 시각 규칙 그대로(2사분면 빨간 빗금은 SVG `<pattern>`, 200%·30년 실선, 400% 초록 점선, 축 눈금, 사분면 라벨, 회색 점·관심 단지 배지·준공업 초록 점을 마지막에). `compact`면 점 옆에 "이름 (n년, n%)" 라벨, 아니면 선택된 점에만 말풍선. 차트 라이브러리 추가 금지.
  - 점·카드 클릭 → `router.push(`/plans/${planId}/stage/4?complex=${id}#complex-detail`)` (기존 목록 링크와 같은 주소, 상세는 기존 `page.tsx`가 그림).
  - `ViewToggle`: 세그먼트 버튼 2개("리스트로 보기", "투자지표로 보기"), `aria-pressed`.
  - `layout.tsx`: 목록 영역을 클라이언트 래퍼로 감싸 `list`면 기존 `CandidateList`, `invest`면 `InvestView`(처음 열 때 server action `loadInvest()` = `investMapForPlan` + `searchForPlan(planId, 0, "invest")` 행). `loadMore(offset, sort)`로 확장.
  - 문구는 Figma F9(`153:1329`)와 스펙 9장(안내 카드 해석 문장, "재건축 가능성을 확정하는 기준은 아니에요.", 제외 안내 "용적률이나 연식이 없는 n곳은 지도에서 뺐어요").
- [ ] **Step 4: Run** `pnpm --filter web test && pnpm --filter web typecheck && pnpm --filter web lint` → PASS.
- [ ] **Step 5: Run the app** `pnpm --filter web dev`, 테스트 계획(planId `9590b503-2077-4ef3-8f32-da10ccc70fda`)으로 4단계 열기 → 토글 전환, 점 클릭 시 오른쪽 상세 변경, 새로고침 후 토글 유지, 1280px·390px 스크린샷을 PR에 첨부.
- [ ] **Step 6: Commit** `git commit -m "feat(stage4): 리스트로 보기 / 투자지표로 보기"`

---

## Part B. 토론용 데이터 보강 (PR 2, collector + migration)

각 Task는 마이그레이션 → collector → 테스트 순서. 원격 적재는 PR 머지 후 사용자 확인을 받고 실행한다. 용량은 단지별 숫자 열과 역별 값 1개뿐(스펙 5장, 합계 1MB 미만).

### Task 5: 상가 유형별 개수(학원 포함)

**Files:**
- Create: `supabase/migrations/20261201000100_shop_counts.sql`
- Modify: `collector/jobs/shops.py`
- Test: `collector/tests/test_shops.py`

**Interfaces:**
- Produces:
  - `complexes.shop_counts jsonb` (`{"grocery":n,"daily":n,"medical":n,"food":n,"service":n,"academy":n}`), RPC `set_shop_type_counts(ids bigint[], counts jsonb[]) returns int` (service_role 전용, `set_shop_counts`와 같은 형태). 기존 `shop_count_500m`·`set_shop_counts`는 그대로 둔다.
  - `SHOP_TYPES: dict[str, tuple[tuple[str, str], ...]]` — (열 이름, 코드 접두사) 목록. 값은 스펙 5장 생활 표 그대로: grocery=`indsSclsCd` G20404 + `indsMclsCd` G205, daily=G20405·S209·G212, medical=Q101·Q102·`indsSclsCd` G21501, food=`indsLclsCd` I2, service=S207·R10307, academy=`indsSclsCd` P10501.
  - `def shop_type(row: dict) -> str | None`, `def typed_points(df) -> dict[str, list[tuple[float, float]]]`

- [ ] **Step 1: Failing tests:** `shop_type({"indsLclsCd":"G2","indsMclsCd":"G204","indsSclsCd":"G20405"}) == "daily"`, 약국 G21501 → `"medical"`, 화장품 G21503 → `None`, 카페 I21201 → `"food"`, 학원 P10501 → `"academy"`. `typed_points`가 좌표 오류 행을 버린다(`shop_points`와 같은 규칙).
- [ ] **Step 2: Run** `cd collector && uv run pytest tests/test_shops.py -q` → FAIL.
- [ ] **Step 3: Implement.** `run()`에서 `fetch` 결과 하나로 기존 전체 개수와 유형별 `count_within`을 함께 계산하고 500개씩 `set_shop_type_counts` 호출. freshness 키 `complexes:shop_types`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `git commit -m "feat(collector): 상가 유형별 개수와 학원 수"`

### Task 6: 역 환승 노선 수와 하루 승하차

**Files:**
- Create: `supabase/migrations/20261201000200_station_stats.sql`
- Modify: `collector/jobs/pois.py` (line_count)
- Create: `collector/jobs/subway_ridership.py`
- Modify: `collector/main.py` (`"subway_ridership": "jobs.subway_ridership"`)
- Modify: `collector/.env.example` (`SEOUL_OPENAPI_KEY=`)
- Test: `collector/tests/test_pois.py`, `collector/tests/test_subway_ridership.py`

**Interfaces:**
- Produces:
  - `pois.attrs.line_count`(subway_station): `subway_stations.csv`에서 `station_name()` 정규화한 같은 이름의 서로 다른 `line_label()` 수.
  - RPC `set_station_riders(names text[], riders int[]) returns int` — subway_station `pois` 중 같은 정규화 이름 행의 `attrs.daily_riders`를 갱신(service_role 전용).
  - `subway_ridership.daily_average(rows: list[dict]) -> dict[str, int]` — 행 `{"SBWY_STNS_NM", "GTON_TNOPE", "GTOFF_TNOPE", "USE_YMD"}`, 역 이름 정규화(`pois.station_name`) 후 노선 합산, (승차+하차) 합 ÷ 날짜 수, 반올림.
  - API: `http://openapi.seoul.go.kr:8088/{SEOUL_OPENAPI_KEY}/json/CardSubwayStatsNew/{start}/{end}/{YYYYMMDD}` (1000행씩). 확인된 응답 필드: `USE_YMD, SBWY_ROUT_LN_NM, SBWY_STNS_NM, GTON_TNOPE, GTOFF_TNOPE`(2026-11-30 sample 키로 조회). 최근 365일, 날짜당 1~2회 호출.
- [ ] **Step 1: Failing tests:** `daily_average`가 "서울역"(1호선)과 "서울역"(공항철도 1호선) 값을 합치고 2일치를 2로 나눈다. 키가 담긴 URL로 실패하면 예외 메시지에 키가 없다(`test_shops.py`의 `_Fail` 패턴). pois: 환승역 fixture에서 `line_count == 2`.
- [ ] **Step 2: Run** `uv run pytest tests/test_pois.py tests/test_subway_ridership.py -q` → FAIL.
- [ ] **Step 3: Implement.** 신분당선 역은 데이터가 없어 `daily_riders`가 안 생긴다(정상). 맞추지 못한 역 이름 수를 로그에 남긴다. freshness 키 `pois:subway_riders`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `git commit -m "feat(collector): 역 환승 노선 수와 하루 승하차"`

### Task 7: 500m 버스 정류장 수

**Files:**
- Create: `supabase/migrations/20261201000300_bus_stops.sql`
- Create: `collector/jobs/bus_stops.py`, `collector/data/bus_stops_capital.csv`
- Modify: `collector/main.py`, `collector/data/README.md`
- Test: `collector/tests/test_bus_stops.py`

**Interfaces:**
- Produces: `complexes.bus_stop_count_500m integer check (>= 0)`, RPC `set_bus_stop_counts(ids bigint[], counts int[])`(service_role). `bus_stops.load_points(path) -> list[tuple[float, float]]`.
- [ ] **Step 1: 데이터 준비(수동).** data.go.kr 15067528 CSV를 받아 `도시명`이 서울·인천·경기 시군인 행의 `경도,위도`만 남겨 `collector/data/bus_stops_capital.csv`(열 `lon,lat`)로 저장. README에 출처·받은 날짜·필터 기준을 적는다(`schools.csv`와 같은 방식).
- [ ] **Step 2: Failing tests:** `load_points`가 범위 밖 좌표를 버린다. `run()`이 `shops.count_within`을 재사용해 RPC를 500개씩 부른다(fake db).
- [ ] **Step 3: Run** `uv run pytest tests/test_bus_stops.py -q` → FAIL → **Implement** → PASS.
- [ ] **Step 4: Commit** `git commit -m "feat(collector): 500m 버스 정류장 수"`

### Task 8: 준공업지역 여부

**확인 끝(2026-11-30):** 새 활용신청은 필요 없다. 이미 `complexes.py`가 쓰는 "국토교통부_건축HUB_건축물대장정보 서비스"(data.go.kr 15134735, `BldRgstHubService`)의 `getBrJijiguInfo`(지역지구구역 조회) 오퍼레이션이고, 같은 `DATA_GO_KR_SERVICE_KEY`로 200을 받았다. 앞서 본 403은 인코딩된 키를 한 번 더 인코딩해서 생긴 것이다 — 키는 `complexes.py:128`처럼 `urllib.parse.unquote(key)`를 `params`로 넘긴다. 표제부(`getBrTitleInfo`)에는 지역지구 정보가 없다.
- 법정동 단위로 부를 수 있다(번·지 생략): 구로구 신도림동(`sigunguCd=11530`, `bjdongCd=10100`) totalCount 484.
- 응답 필드: `sigunguCd, bjdongCd, platGbCd, bun, ji, platPlc, mgmBldrgstPk, jijiguGbCd, jijiguGbCdNm, jijiguCd, jijiguCdNm, etcJijigu, reprYn, crtnDay`. 예: `jijiguGbCdNm`="용도지역코드", `jijiguCdNm`="준공업지역"(그 밖에 "일반주거지역", "도시지역" 등).
- 이 API도 200 빈 본문·503 `SERVICETIMEOUT_ERROR`가 산발한다 → `complexes.py`의 재시도(1·2·4초)를 그대로 쓴다.

**Files:**
- Create: `collector/jobs/zoning.py`, `collector/tests/fixtures/bldrgst_jijigu_sample.xml`
- Modify: `collector/main.py` (`"zoning": "jobs.zoning"`)
- Test: `collector/tests/test_zoning.py`

**Interfaces:**
- Produces:
  - `zoning.semi_lots(items: list[dict]) -> set[tuple[str, str]]` — `jijiguCdNm == "준공업지역"`인 항목의 `(sigunguCd+bjdongCd, normalize_jibun(bun, ji))`(대지구분 `platGbCd == "0"`만, `complexes.normalize_jibun` 재사용).
  - `run()`: 단지가 있는 법정동(`complexes.region_code` distinct)마다 `getBrJijiguInfo`를 `numOfRows=100`로 끝까지 읽고, 그 법정동 단지 중 `(region_code, jibun)`이 `semi_lots`에 있으면 `semi_industrial=true`, 아니면 `false`, `zoning_checked_on=오늘`로 update(service_role). `complexes.jibun` 열을 쓴다. `ZONING_SGG` 환경변수로 시군구를 좁힐 수 있게(`SHOPS_SGG`와 같은 방식). freshness 키 `complexes:zoning`.
- [ ] **Step 1: Fixture.** 신도림동 응답에서 `item` 몇 개(준공업 1개 포함)만 남겨 `bldrgst_jijigu_sample.xml`로 저장(키 없음).
- [ ] **Step 2: Failing tests:** fixture로 `semi_lots`가 준공업 지번만 담는다, `platGbCd != "0"`(산) 항목은 뺀다, 403/키가 담긴 예외 메시지에 키가 없다(`test_shops.py`의 `_Fail` 패턴).
- [ ] **Step 3: Run** `uv run pytest tests/test_zoning.py -q` → FAIL → **Implement** → PASS.
- [ ] **Step 4: Commit** `git commit -m "feat(collector): 준공업지역 여부"`

---

## Part C. 토론 계산 엔진 (PR 3, LLM 없음)

### Task 9a: 시세·월 상환액 계산

**Files:**
- Create: `apps/web/lib/calc/market.ts`
- Create: `supabase/migrations/20261201000400_area_price.sql`
- Test: `apps/web/lib/calc/market.test.ts`

**Interfaces:**
- Consumes: `eligibleProducts`(budget.ts), `monthlyPayment`, `DEFAULT_TERM_YEARS`, `ownFunds`.
- Produces:
  - `export function avgBankRate(products: LoanProduct[]): number | null` — `product_type === "bank"`만, 상품마다 (rate_min+rate_max)/2(한쪽만 있으면 그 값), 평균. 상품 0개면 null.
  - `export function neededLoan(totalNeeded: number, own: number): number` — `Math.max(0, totalNeeded - own)`.
  - `export function priceTrend(dealsRecent3m: number[], deals12m: number[]): number | null` — 12개월 거래 3건 미만이면 null, 아니면 `median(3m)/median(12m) - 1`(3개월 0건이면 null).
  - `export function vsNeighborhood(complexPerM2: number | null, areaPerM2: number | null): number | null`
  - RPC `area_price_per_m2(p_region_code text, area_min numeric, area_max numeric, months int) returns numeric` — 같은 법정동(10자리)·면적 범위·기간·해제/직거래 제외(`complexes_for_conditions`와 같은 거래 필터) ㎡당 중위가. anon·authenticated 실행 허용.
- [ ] **Step 1: Failing tests:** `avgBankRate([{bank, 3.8, 4.4}, {bank, 4.0, null}, {policy, 2.0, 2.5}]) === 4.05`; `neededLoan(5.3575e8, 3.5e8) === 1.8575e8`; `priceTrend([6e8], [5e8, 6e8]) === null`(3건 미만); `vsNeighborhood(9e6, 1e7) ≈ -0.1`.
- [ ] **Step 2: Run** `pnpm --filter web test -- market` → FAIL → **Implement** → PASS. 마이그레이션은 `supabase db reset`(로컬)으로 적용 확인.
- [ ] **Step 3: Commit** `git commit -m "feat(calc): 토론 예산 지표(금리 평균·필요 대출·시세)"`

### Task 9b: 발언권·지표·검증·집계

**Files:**
- Create: `apps/web/lib/calc/debate.ts`
- Test: `apps/web/lib/calc/debate.test.ts`

**Interfaces:**
- Produces:
  - `export type ExpertId = "transit" | "budget" | "school" | "living" | "invest";`
  - `export type Label = "A" | "B" | "C" | "D";`
  - `export type MetricKey` = 스펙 6장 역할 블록의 허용 지표 키: `station_daily_riders | nearest_station_m | station_lines | bus_stops_500m | over_budget | monthly_payment | total_needed | vs_neighborhood | nearest_elementary_m | academies_500m | grocery | daily | medical | food | service | nearest_park_m | parking_per_household | quadrant | floor_area_ratio | age_years | land_share_m2 | redevelopment`.
  - `export const METRICS: Record<MetricKey, { expert: ExpertId; better: "high" | "low"; label: string }>` — `quadrant`는 2사분면=1·그 외 0(high), `over_budget`은 초과=1(low), `redevelopment`는 정비구역=1(high), `age_years` high(투자 관점).
  - `export type DebateValues = Record<Label, Partial<Record<MetricKey, number | null>>>;`
  - `export interface WeightInput { usesTransit: boolean | null; schoolImportance: number | null; infraImportance: number | null; pricePriority: "must" | "prefer" | "ignore" | null; purpose: "live" | "invest" | "both" | null; redevelopmentInterest: boolean | null }`
  - `export function weightsFor(w: WeightInput): Record<ExpertId, number>` — transit: true 4 · false 1 · null 3 (스펙 11장 "대중교통 발언권"을 이 값으로 정하고 스펙에 기록), school/living: 값 또는 3, budget: must 5 · prefer 3 · ignore 1 · null 3, invest: invest 5 · both 3 · live 1 · null 1, redevelopmentInterest true면 invest 최소 3.
  - `export function rankSlice(values: DebateValues, labels: Label[], metric: MetricKey): { rank: Partial<Record<Label, number>>; gap: "큰 차이" | "작은 차이" } | null` — 값이 2곳 미만이면 null. gap은 (최대−최소)/최대 ≥ 0.2면 큰 차이.
  - `export const BANNED = ["학군", "호재", "전망", "오를", "상승할", "떨어질", "수익률", "투자 수익"];`
  - `export function hasNumber(text: string): boolean` — `/[0-9０-９]/` 또는 한글 수사+단위 `/(?:[일이삼사오육칠팔구십백천만억]+)\s*(?:원|명|곳|분|년|퍼센트|미터|평|층|세대|개)/`.
  - `export interface Claim { complex: string; metric: string; direction: string; says: string }`
  - `export type ClaimCheck = { ok: true } | { ok: false; reason: "metric_not_allowed" | "unknown_complex" | "no_data" | "rank_mismatch" | "has_number" | "banned_word" };`
  - `export function verifyClaim(expert: ExpertId, claim: Claim, values: DebateValues, labels: Label[]): ClaimCheck` — 방향 `best | worst | not_best`, 동점은 모두 best/worst.
  - `export function cleanSentence(text: string): string` — 숫자·금지어가 있으면 `""`.
  - `export interface ExpertOutcome { expert: ExpertId; pick: Label | null; claims: (Claim & { check: ClaimCheck })[] }`
  - `export function countedPick(o: ExpertOutcome): Label | null` — pick 단지의 best 주장 중 ✓가 하나 이상일 때만.
  - `export function tally(outcomes: ExpertOutcome[], weights: Record<ExpertId, number>, fitScore: Partial<Record<Label, number>>, labels: Label[]): { scores: Record<Label, number>; ranking: Label[]; breakdown: Record<Label, ExpertId[]> }`
  - `export function alternatives(outcomes, weights, fitScore, labels): { withoutBudget: Label; boosts: { expert: ExpertId; winner: Label }[] }` — boosts는 발언권 5로 올렸을 때 1위가 바뀌는 경우만.
  - `export function tradeoffs(winner: Label, values: DebateValues, labels: Label[]): MetricKey[]` — 1위가 꼴찌인 지표 최대 2개(`METRICS` 선언 순서).
- [ ] **Step 1: Failing tests** — 스펙 예시 숫자로:
  - `weightsFor({usesTransit:true, schoolImportance:3, infraImportance:3, pricePriority:"prefer", purpose:"both", redevelopmentInterest:false})` → `{transit:4, budget:3, school:3, living:3, invest:3}`.
  - A(교통·예산 1순위), B(교육), C(생활·투자) → `tally` scores `{A:7, B:3, C:6}`, ranking `["A","C","B"]`; `alternatives.withoutBudget === "C"`; boosts에 `{expert:"invest", winner:"C"}` 포함.
  - `verifyClaim("budget", {complex:"C", metric:"total_needed", direction:"best", says:"C가 가장 싸요"}, ...)` → `{ok:false, reason:"rank_mismatch"}`; 다른 전문가 지표 → `metric_not_allowed`; `"E"` → `unknown_complex`; 값 1곳뿐 → `no_data`; `says`에 "350m" → `has_number`; "학군이 좋아요" → `banned_word`.
  - `countedPick`: pick 근거가 모두 ✗면 null → tally에서 그 전문가 0점.
  - 동점: A·C 7점 동률이면 fitScore 높은 쪽이 앞.
  - `hasNumber("일상 시설이 많아요") === false`, `hasNumber("삼백 미터") === true`.
- [ ] **Step 2: Run** `pnpm --filter web test -- debate` → FAIL → **Implement** → PASS.
- [ ] **Step 3: Spec sync + commit.** 스펙 11장의 "대중교통 이용 여부 발언권" 항목을 결정값(4/1/3)으로 옮긴다.

```bash
git commit -m "feat(calc): 토론 발언권·검증·집계 순수 함수"
```

### Task 9c: 토론 입력 만들기 (DB → 순위 데이터)

**Files:**
- Create: `apps/web/lib/agent/debate/input.ts`
- Test: `apps/web/lib/agent/debate/input.test.ts`

**Interfaces:**
- Consumes: `compareComplexesTool`의 내부 조회(`loadConditionContext`, `costsAt`, `budgetInput`, `loadBudgetData`), Task 9a·9b·1 함수.
- Produces:
  - `export interface DebateInput { labels: Label[]; ids: Record<Label, number>; names: Record<Label, string>; values: DebateValues; weights: Record<ExpertId, number>; fitScore: Partial<Record<Label, number>>; rate: { avg: number | null; count: number }; asOf: Record<string, string> }`
  - `export async function loadDebateInput(ctx: ToolContext, ids: number[]): Promise<DebateInput | { error: "need_two_or_more" | "conditions_required" }>` — 라벨은 `ids` 순서대로 A~D. 새 지표는 `complexes`(shop_counts, bus_stop_count_500m, semi_industrial)와 `pois`(가까운 역 이름으로 line_count·daily_riders)에서 `in(ids)`로 읽는다(RPC 변경 없음).
  - `export function sliceFor(expert: ExpertId, input: DebateInput): { complexes: Label[]; metrics: Record<string, { label: string; better: string; rank: Partial<Record<Label, number>>; gap: string }>; missing: string[] }` — 스펙 6장 JSON 모양. 숫자 값은 넣지 않는다.
- [ ] **Step 1: Failing tests** (`fakeDb` 사용): 관심 단지 1곳 → `need_two_or_more`; `sliceFor("transit", ...)` 결과 JSON 문자열에 원래 값(예: `42000`, `350`)이 없다; 값 없는 지표는 `missing`에 "C의 역 승하차(데이터 없음)"처럼 들어간다; 이름·주소가 슬라이스에 없다.
- [ ] **Step 2: Run** `pnpm --filter web test -- debate/input` → FAIL → **Implement** → PASS.
- [ ] **Step 3: Commit** `git commit -m "feat(agent): 토론 입력과 전문가별 순위 데이터"`

---

## Part D. AI 라운드 (PR 4)

### Task 10: 패널·프롬프트·라운드 실행

**Files:**
- Create: `apps/web/lib/agent/debate/panel.ts`, `apps/web/lib/agent/debate/run-debate.ts`
- Test: `apps/web/lib/agent/debate/run-debate.test.ts`

**Interfaces:**
- Consumes: Task 9b·9c, `LLM_MODEL`(orchestrator.ts), `parseCheckReply`의 "첫 `{` ~ 마지막 `}`" 방식.
- Produces:
  - `panel.ts`: `export const COMMON_RULES: string`(스펙 6장 공통 규칙 원문, `{분야}` 치환), `export const PANEL: Record<ExpertId, { name: string; view: string; order: string; dont: string }>`(스펙 4장 표), `export function systemPrompt(expert: ExpertId): string`, `export function roundOnePrompt(slice): string`, `export function rebuttalPrompt(slice, others: { alias: "P"|"Q"|"R"|"S"; pick: Label; claim: string }[]): string`, `export const SUMMARY_PROMPT: string`.
  - zod: `RoundOne = z.object({ pick: z.enum(["A","B","C","D"]), say: z.string().max(120).catch(""), claims: z.array(Claim).min(1).max(3), concede: z.string().max(120).catch("") })`, `Rebuttal = z.object({ target: z.enum(["P","Q","R","S"]).nullable(), complex: z.string().optional(), metric: z.string().optional(), direction: z.string().optional(), says: z.string().max(80).optional() })`.
  - `export type DebateEvent = { type: "pick"; expert: ExpertId; outcome: ExpertResult } | { type: "rebuttal"; expert: ExpertId; rebuttal: RebuttalResult | null } | { type: "tally"; tally: TallyResult } | { type: "summary"; text: string };`
  - `export interface DebateResult { input: Omit<DebateInput, "values"> & { values: DebateValues }; experts: Partial<Record<ExpertId, ExpertResult>>; rebuttals: Partial<Record<ExpertId, RebuttalResult | null>>; tally?: TallyResult; summary?: string }` (화면이 그대로 그림)
  - `export class DebateQuotaError extends Error { constructor(public partial: DebateResult) }`
  - `export async function runDebate(p: { client: Pick<OpenAI, "chat">; input: DebateInput; resume?: DebateResult; onEvent: (e: DebateEvent) => void }): Promise<DebateResult>` — 1라운드 5회 `Promise.allSettled`(resume에 있는 전문가는 건너뜀), 검증, 반박 5회(다른 전문가 1순위가 모두 같으면 호출 안 함, 익명 라벨은 호출마다 섞음), 반박 검증, 집계·다시 계산, 요약 1회(실패 시 템플릿 "내 우선순위로 보면 {1위}가 앞서요. 다만 {아쉬운 점}."). 429(`OpenAI.APIError` status 429)면 그때까지 결과를 담아 `DebateQuotaError`.
- [ ] **Step 1: Failing tests** (fake client = 전문가별 정해진 응답):
  - 정상 응답 5개 → `onEvent` 순서 pick×5 → rebuttal×n → tally → summary, tally가 Task 9b 기대값과 같다.
  - 한 전문가가 `"not json"` → 그 전문가 `pick: null`, 점수 0, 나머지 정상.
  - `pick: "E"` / 허용 안 된 metric → 해당 주장 ✗, 근거 없으면 0점.
  - 요약에 숫자 포함 → 템플릿 문장으로 대체.
  - 반박 프롬프트 문자열에 전문가 실제 이름("예산 전문가")이 없고 P/Q만 있다.
  - 3번째 1라운드 호출에서 429 → `DebateQuotaError.partial.experts`에 끝난 전문가만; 같은 partial로 `resume`하면 끝난 전문가는 다시 호출하지 않는다(fake client 호출 횟수로 확인).
- [ ] **Step 2: Run** `pnpm --filter web test -- run-debate` → FAIL → **Implement** → PASS.
- [ ] **Step 3: Commit** `git commit -m "feat(agent): 전문가 패널 프롬프트와 토론 라운드"`

---

## Part E. 저장·한도·API (PR 4에 포함)

### Task 11: debates 테이블, 하루 한도, `/api/debate`

**Files:**
- Create: `supabase/migrations/20261201000500_debates.sql`
- Create: `apps/web/app/api/debate/route.ts`
- Test: `apps/web/app/api/debate/route.test.ts`

**Interfaces:**
- Consumes: Task 9c `loadDebateInput`, Task 10 `runDebate`, `DebateQuotaError`, `inputHash`(check.ts) 패턴.
- Produces:
  - 테이블 `debates(id uuid pk, plan_id uuid, user_id uuid default auth.uid(), input_hash text, status text check in ('partial','done'), result jsonb, created_at, updated_at, unique (plan_id, input_hash), foreign key (plan_id, user_id) references plans)`, RLS owner select/insert/update/delete(`ai_checks`와 같은 스타일, anon 전부 revoke).
  - `debate_usage` + `bump_debate_usage() returns int` — `chat_usage`/`bump_chat_usage` 복사(별도 카운터).
  - `export const DAILY_DEBATE_LIMIT = 3;`
  - `POST /api/debate` body `z.object({ plan_id: z.uuid(), ids: z.array(z.number().int().positive()).min(2).max(4), resume: z.boolean().default(false) })` → 응답 `application/x-ndjson` 스트림, 줄마다 `DebateEvent` 또는 `{type:"saved", status}` / `{type:"error", error}`.
  - 해시: `inputHash({ profile, cond, favoriteIds: ids, today })`(check.ts의 `inputHash` 재사용).
  - 흐름: 인증(401) → plan 확인(404) → `loadDebateInput`(2곳 미만 400 `need_two_or_more`) → 같은 해시 `done` 행이 있으면 그 결과를 이벤트로 바로 흘리고 끝(한도 안 셈) → `resume`이고 같은 해시 `partial`이 있으면 한도 안 세고 그 partial로 이어서 → 아니면 `bump_debate_usage`(초과 429 `debate_limited`) → `runDebate` → 끝나면 `done` upsert. `DebateQuotaError`면 `partial` upsert 후 `{type:"error", error:"llm_quota"}`(스트림 시작 전이면 503 JSON). `GEMINI_API_KEY` 없으면 502 `llm_unavailable`.
- [ ] **Step 1: Failing tests** (`/api/chat` 테스트 방식을 따르고, `runDebate`는 vi.mock):
  - ids 1개 → 400.
  - 저장된 `done` 결과 있음 → `bump_debate_usage`·`runDebate` 호출 0회.
  - 4번째 실행 → 429 `debate_limited`.
  - `runDebate`가 `DebateQuotaError` → `partial` 저장, 마지막 줄 `{"type":"error","error":"llm_quota"}`.
  - `resume: true` + 저장된 partial → `bump_debate_usage` 0회, `runDebate`에 `resume` 전달. body로 보낸 결과는 받지 않는다(스키마에 없음).
- [ ] **Step 2: Run** `pnpm --filter web test -- api/debate` → FAIL → **Implement** → PASS. 마이그레이션 로컬 적용·타입 재생성.
- [ ] **Step 3: Commit** `git commit -m "feat(api): 토론 저장·하루 한도·NDJSON 스트림"`

---

## Part F. 5단계 화면 (PR 5)

### Task 12: 토론 패널과 결과 카드

**Files:**
- Create: `apps/web/app/plans/[planId]/stage/5/_components/debate/DebatePanel.tsx` (client: 시작·스트림·상태)
- Create: `.../debate/ExpertRow.tsx`, `ExpertDetail.tsx`, `RebuttalThread.tsx`, `VerdictCard.tsx`, `copy.ts`
- Create: `.../debate/stream.ts` (+ `stream.test.ts`)
- Modify: `apps/web/app/plans/[planId]/stage/5/page.tsx` (저장된 결과 미리 읽기, 패널 배치)
- Modify: `apps/web/app/plans/[planId]/stage/5/actions.ts` (`savedDebateForPlan`)

**Interfaces:**
- Consumes: `DebateResult`, `DebateEvent`, Task 4 `InvestMap`(compact), Task 9b `METRICS`(라벨), `formatWon`.
- Produces:
  - `export function applyEvent(state: DebateResult, e: DebateEvent): DebateResult` (stream.ts, 순수)
  - `export async function* readNdjson(body: ReadableStream<Uint8Array>): AsyncGenerator<unknown>` (stream.ts)
  - `savedDebateForPlan(planId: string, ids: number[]): Promise<{ status: "partial" | "done"; result: DebateResult } | null>`
  - `copy.ts`: 화면 문구 상수(스펙 8·10장과 Figma 문구): 범례 "데이터로 확인한 주장"/"데이터와 다른 주장", 반박 안내 "{A} 전문가가 {B} 전문가의 선택에 반박했어요", 예외 문구 4종, "오늘 n번 더 할 수 있어요" 등.
- [ ] **Step 1: Failing tests** (`stream.test.ts`): `readNdjson`이 줄이 청크 경계에서 잘려도 객체를 온전히 낸다; `applyEvent`가 pick → tally → summary 순으로 상태를 채운다; `{type:"error"}` 줄은 상태를 바꾸지 않는다.
- [ ] **Step 2: Run** `pnpm --filter web test -- debate/stream` → FAIL → **Implement** → PASS.
- [ ] **Step 3: Implement components** (Figma `09 Stage5 Redesign`: 토론 완료 `90:374`, 토론 전 `95:799`, 토론 중 `95:920`, 예외 `95:1093`, 모두 펼침 `117:981`):
  - 전문가 한 줄 목록 + 펼치기(하나씩, "모두 펼치기"), 펼침 순서 = 한마디 → 상세 표 → (투자 전문가만) `InvestMap compact` → 근거 → 반박 스레드 → 아쉬운 점.
  - 반박 스레드: 왼쪽 회색(상대), 오른쪽 초록(이 전문가), 이름 위·값 칩 아래.
  - 결과 카드: 1위, 점수 막대(단지 색), 점수 내역 "A = 교통 4 + 예산 3", 대신 아쉬운 점, 이렇게 보면 달라져요(예산을 빼고 보면 먼저), AI 요약, 다시 토론하기, 남은 횟수.
  - 화면의 모든 숫자는 `result.input.values`와 `names`에서 코드가 렌더한다. AI 문장은 이미 서버에서 걸러졌지만 렌더 직전에 `cleanSentence`를 한 번 더 건다.
  - 예외: 2곳 미만(버튼 숨김 + 4단계 링크), 429 `debate_limited`, 503 `llm_quota`("남은 전문가만 다시 부르기" → `resume: true`), 근거 모두 ✗.
  - 모바일: 결과 카드 → 전문가 목록 → 더 묻기 → 비교표 한 열, 말풍선 최대 너비 80%.
  - "더 궁금한 점 물어보기" 칩은 기존 `AssistantPanel`에 질문을 넘긴다(새 API 없음).
- [ ] **Step 4: Run** `pnpm --filter web test && pnpm --filter web typecheck && pnpm --filter web lint` → PASS.
- [ ] **Step 5: Commit** `git commit -m "feat(stage5): AI 전문가 토론 패널"`

### Task 13: 항목별 비교표 확장

**Files:**
- Modify: `apps/web/app/plans/[planId]/stage/5/_components/CompareTable.tsx`
- Modify: `apps/web/app/plans/[planId]/stage/5/actions.ts` (`compareForPlan`이 `loadDebateInput` 값도 함께 반환)
- Test: `apps/web/app/plans/[planId]/stage/5/actions.test.ts`

**Interfaces:**
- Consumes: Task 9c `loadDebateInput`, Task 9b `METRICS`.
- Produces: 비교표가 전문가 다섯 묶음(예산·교통·교육·생활·투자)과 스펙 8장 지표를 담는다. 생활은 시설 합계만, 시세 흐름은 "참고"(가장 유리 표시 없음), 통근 시간은 교통 묶음에만, 열 머리 단지 색, 열 수 = 관심 단지 수(2~4).
- [ ] **Step 1: Failing test:** `compareForPlan` 결과에 `debate.values`가 있고 3곳이면 라벨 A·B·C.
- [ ] **Step 2: Run** → FAIL → **Implement** → PASS → `pnpm --filter web typecheck`.
- [ ] **Step 3: Commit** `git commit -m "feat(stage5): 비교표에 토론 지표 묶음"`

---

## Part G. 실검증 (PR 5에 결과 첨부)

### Task 14: Gemini 동시 호출 실측과 끝까지 돌리기

**Files:**
- Create: `apps/web/scripts/gemini-parallel.mjs` (scratchpad의 `gemini-parallel.mjs`를 옮김, 키는 `apps/web/.env.local`에서 읽고 출력하지 않음)

- [ ] **Step 1: 사용자에게 `apps/web/.env.local`에 `GEMINI_API_KEY`를 넣어 달라고 요청**(git 제외 확인됨).
- [ ] **Step 2: Run** `node apps/web/scripts/gemini-parallel.mjs apps/web/.env.local 5 2` → 각 줄 상태 200이면 동시 5개 유지. 429가 섞이면 `runDebate`의 1라운드·반박을 2개씩 나눠 보내도록 바꾸고(상수 `CONCURRENCY`) 테스트를 다시 돌린다. 결과(상태·ms)를 PR 설명에 붙인다.
- [ ] **Step 3: 끝까지 돌리기.** 로컬 앱 + 원격 데이터로 테스트 계획의 관심 단지 3곳 토론 1회 → 기록: 총 소요 시간, ✗ 비율, 429 여부, 화면의 숫자가 DB 값과 같은지(비교표와 결과 카드 숫자 5개 대조), 같은 입력 재요청 시 호출 0회(서버 로그). 30초를 넘으면 스트리밍 유지, 스펙 11장 "스트리밍 필요 여부"를 결과로 갱신.
- [ ] **Step 4: Commit** `git commit -m "chore: Gemini 동시 호출 실측 스크립트와 결과"`
