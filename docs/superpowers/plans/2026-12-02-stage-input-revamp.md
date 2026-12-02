# 1~4단계 입력 정리 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 1~4단계 입력을 버튼·슬라이더로 바꾸고, 갈아타기·취득세 구간을 1단계 예산에 넣고, 4단계 투자지표 보기를 손본다.

**Architecture:** 기존 화면(page.tsx)·스키마(actions.ts)·계산(lib/calc)을 고쳐 쓴다. 새로 만드는 것은 슬라이더+상관없음 컴포넌트(`RangeOrAny`), 출퇴근 버튼(`CommutePicker`), 가까운 버튼 고르기 함수(`nearestOption`) 셋과 마이그레이션 하나뿐.

**Tech Stack:** Next.js App Router, TypeScript, zod, vitest, Supabase 마이그레이션.

**Spec:** `docs/superpowers/specs/2026-12-02-stage-input-revamp-design.md`

## Global Constraints
- 작업은 `feat/stage-input-revamp` 브랜치의 **별도 worktree**에서 한다. 메인 트리에는 다른 세션의 blindspots 미커밋 작업(check.ts, condition-context.ts, search-complexes.ts, stage/4/layout.tsx)이 있어 섞이면 안 된다.
- 원칙 1·2: 금액은 lib/calc, 규제값 하드코딩 금지.
- 예산 계산식 유지: 보유 자금 = 집값 − 대출 + 취득세·중개보수. 최소~최대 = 금리 차이.
- 스키마 변경은 `supabase/migrations/`, 원격 db push가 PR B 머지보다 먼저.
- 테스트: `pnpm --filter web test`, 타입: `pnpm --filter web exec tsc --noEmit`, 린트: `pnpm --filter web lint`.
- 문구는 스펙의 따옴표 문장을 그대로 쓴다.
- 2단계 면적(area_min/max)은 계속 필터다. 3단계에서 빠지는 것은 면적 **표시와 우선순위 선택**뿐.

## Review Focus
- 예전에 희망 최고가·층·향을 저장한 계획: 4단계 후보가 그 값으로 걸러지지 않아야 한다 → Task 4 테스트.
- 예전에 연식 2003년·세대수 1,000을 저장한 계획: 3단계를 다시 열면 가장 가까운 버튼(30년 이하·500+)이 켜져야 한다 → Task 3 `nearestOption` 테스트.
- 보유 주택 0채인데 갈아타기 체크: 주택 수가 −1이 되면 안 된다(0 유지) → Task 1 테스트.
- 용적률 슬라이더를 "최대"까지 밀면 빈 값(제한 없음)으로 저장 → Task 3 테스트(스키마가 ""를 null로).
- 거리 슬라이더 0m 저장: 스키마가 받아야 하고, 100 단위가 아니면 거절 → Task 3 테스트.

---

## PR B (마이그레이션·계산)

### Task 1: 갈아타기 저장과 주택 수 −1

**Files:**
- Create: `supabase/migrations/20261202000000_selling_existing_home.sql`
- Modify: `apps/web/app/plans/[planId]/stage/1/actions.ts` (financialProfileSchema)
- Modify: `apps/web/lib/agent/tools/get-budget.ts` (`budgetInput`)
- Modify: `packages/db-types/` 생성 타입 (`supabase gen types` 또는 해당 행 수동 추가 — 기존 방식 따름)
- Test: `apps/web/app/plans/[planId]/stage/1/actions.test.ts`, `apps/web/lib/agent/tools/get-budget.test.ts`

**Interfaces:**
- Produces: `financial_profiles.selling_existing_home boolean not null default false`. `budgetInput()`가 `ownedHouseCount: Math.max(0, owned_house_count - (selling_existing_home ? 1 : 0))`를 돌려준다. buyerTypeOf·취득세·5단계 costsAt 모두 이 값을 쓰므로 다른 곳은 고치지 않는다.

- [ ] **Step 1: 실패 테스트**
  - actions.test: `financialProfileSchema.parse({...valid, selling_existing_home: "on"}).selling_existing_home === true`, 없으면 `false`.
  - get-budget.test: 프로필 `owned_house_count: 1, selling_existing_home: true` → `budgetInput(...).ownedHouseCount === 0`; `owned_house_count: 0, selling_existing_home: true` → `0`; `2, true` → `1`.
- [ ] **Step 2: 실행해 실패 확인** — `pnpm --filter web test stage/1/actions get-budget` → FAIL
- [ ] **Step 3: 구현** — 마이그레이션 `alter table financial_profiles add column selling_existing_home boolean not null default false;`. 스키마에 `selling_existing_home: check`. budgetInput 한 줄.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, `tsc --noEmit` 통과
- [ ] **Step 5: 커밋** — `feat(stage1): 갈아타기면 주택 수에서 1을 뺀다`

### Task 2: 취득세 구간과 1단계 화면

**Files:**
- Modify: `apps/web/lib/calc/budget.ts` (`BudgetResult`, `computeBudget`)
- Modify: `apps/web/app/plans/[planId]/_components/BudgetCard.tsx` (부대비용 문단)
- Modify: `apps/web/app/plans/[planId]/stage/1/page.tsx`
- Test: `apps/web/lib/calc/budget.test.ts`

**Interfaces:**
- Consumes: Task 1 컬럼.
- Produces: `BudgetResult.taxRange: { low: number; high: number }` — low = 예산 최소 가격(hi 스캔, 높은 금리)에서의 취득세, high = 예산 최대 가격(lo 스캔)에서의 취득세. `hi.costs.acquisitionTax`, `lo.costs.acquisitionTax`를 그대로 쓴다.

- [ ] **Step 1: 실패 테스트** — budget.test: 금리 상품이 둘 이상인 기존 픽스처로 `r.taxRange.low === costsAt(input, r.maxRatePrice).acquisitionTax`, `r.taxRange.high === costsAt(input, r.minRatePrice).acquisitionTax`, `low <= high`.
- [ ] **Step 2: 실패 확인** — `pnpm --filter web test calc/budget` FAIL
- [ ] **Step 3: 구현** — computeBudget 반환에 `taxRange` 추가.
- [ ] **Step 4: 화면**
  - BudgetCard 간단 보기 문구: `취득세 예상 {formatWon(low)}~{formatWon(high)}이에요. 예산은 취득세·중개보수를 낼 돈을 남기고 계산했어요.` (low===high면 한 값). 상세 보기 목록에도 같은 구간 한 줄.
  - stage1 page: 구매 목적 desc — live "직접 거주할 편한 집을 찾고 있어요", invest·both "당장은 불편하더라도 시세차익이 목적이에요". `money("extra_funds", "추가 가용 자금", ..., "선택")`(기존 tag 슬롯). 보유 주택 수 칸 아래 `checkbox("selling_existing_home", "신규 매수 시 처분 예정입니다(갈아타기)", p?.selling_existing_home)`. LABELS에 `selling_existing_home: "갈아타기 여부"`.
- [ ] **Step 5: 통과 확인** — test·tsc·lint PASS
- [ ] **Step 6: 커밋** — `feat(stage1): 취득세 예상 구간·갈아타기 체크·목적 문구`

---

## PR A (화면)

### Task 3: 3단계 입력 바꾸기

**Files:**
- Create: `apps/web/app/plans/[planId]/_components/RangeOrAny.tsx` (client)
- Create: `apps/web/app/plans/[planId]/stage/3/_components/options.ts` (`nearestOption`, 버튼 목록)
- Create: `apps/web/app/plans/[planId]/stage/3/_components/options.test.ts`
- Modify: `apps/web/app/plans/[planId]/stage/3/page.tsx`, `stage/3/actions.ts`, `stage/3/_components/readStage3.ts`
- Test: `apps/web/app/plans/[planId]/stage/3/actions.test.ts`

**Interfaces:**
- Produces:
  - `nearestOption(value: number | null, options: number[]): number | null` — null이면 null, 아니면 차이가 가장 작은 값(동률이면 작은 값).
  - `ageOptions(thisYear: number): [string, string][]` → `[["", "상관없음"], [String(thisYear-10), "10년 이하"], …, [String(thisYear-40), "40년 이하"]]`. thisYear는 `kstToday()` 앞 4자리.
  - `HOUSEHOLD_OPTIONS = [["", "상관없음"], ["100","100세대 이상"], ["200",…], ["300",…], ["400",…], ["500","500세대+"]]`
  - `RangeOrAny({ name, label, min, max, step, unit, ticks, value, anyAtMax? }: { name: string; label: string; min: number; max: number; step: number; unit: string; ticks: { at: number; text: string }[]; value: number | null; anyAtMax?: boolean })` — hidden input `name`에 값, 상관없음이면 `""`. "상관없음" 버튼이 켜져 있으면 슬라이더는 흐리게, 슬라이더를 움직이면 상관없음이 꺼진다. `anyAtMax`면 슬라이더가 max에 있을 때 `""`를 보낸다.

- [ ] **Step 1: 실패 테스트**
  - options.test: `nearestOption(null,[…])===null`; `nearestOption(2003,[2016,2006,1996,1986])===2006`; `nearestOption(1000,[100,200,300,400,500])===500`; `nearestOption(150,[100,200])===100`.
  - actions.test: `station_distance_max_m: "0"` → 0; `"150"` → 에러; `"2000"` → 2000; `"2100"` → 에러; `floor_area_ratio_max: ""` → null; 파싱 결과에 `price_min/price_max/floor_pref/direction_pref`가 모두 null(폼에 값을 넣어도).
- [ ] **Step 2: 실패 확인** — `pnpm --filter web test stage/3` FAIL
- [ ] **Step 3: 스키마** — `dist = num(0, 2000).refine(n => n === null || n % 100 === 0, { message: "100m 단위로 입력하세요" })`. price_min/price_max/floor_pref/direction_pref 입력 제거, transform 결과에 네 값을 null로 고정(stage3Row가 예전 값을 복사하지 않게). price refine 제거. `PRIORITY_KEYS`에서 `"price_max"`, `"area"` 제거.
- [ ] **Step 4: 화면** (page.tsx)
  - 기본 조건: 주택 유형 + 방 개수·욕실 개수(`unitField` 그대로). 가격대·면적 표시·층·향·향 안내문 삭제. LABELS 정리. `areaText`는 StageProgress가 쓰면 유지.
  - 연식: `<ChoiceCards name="approval_year_min" legend="연식" value={String(nearestOption(c?.approval_year_min, years) ?? "")} options={ageOptions(thisYear)} cols="grid-cols-3 sm:grid-cols-5" />`
  - 세대수: 같은 방식, `HOUSEHOLD_OPTIONS`, cols `grid-cols-3 sm:grid-cols-6`.
  - 세대당 주차 대수 라벨 `"세대당 주차 대수 (선택)"`.
  - 용적률: `RangeOrAny name="floor_area_ratio_max" min=0 max=800 step=100 unit="% 이하" anyAtMax ticks=[0,100,300,500,700,{at:800,text:"최대"}]` + 기존 `prio("floor_area_ratio_max")`·tip.
  - 지하철역·초등학교: `RangeOrAny min=0 max=2000 step=100 unit="m 이내" ticks=[0,500,1000,1500,2000]` + 기존 prio·tip.
  - readStage3.ts: price·floor·direction 항목 제거, 연식은 "n년 이하"로 표시.
- [ ] **Step 5: 통과 확인** — test·tsc·lint PASS. 브라우저로 3단계 열어 저장→다시 열기에서 버튼·슬라이더 값이 복원되는지 확인(스크린샷).
- [ ] **Step 6: 커밋** — `feat(stage3): 연식·세대수 버튼, 용적률·거리 슬라이더, 기본 조건 정리`

### Task 4: 지운 조건이 후보를 거르지 않게

**Files:**
- Modify: `apps/web/lib/agent/tools/condition-context.ts` (conditions 생성부)
- Modify: `apps/web/lib/agent/check.ts` (조건키 목록 문구), `apps/web/lib/agent/suggestions.ts` (희망 최고가 질문 칩), `apps/web/app/plans/[planId]/report/page.tsx` (희망 최고가 줄)
- Test: 기존 condition-context/search-complexes 테스트 파일(fakeDb 사용)

- [ ] **Step 1: 실패 테스트** — condition_sets 행에 `price_max: 1억, floor_pref: "high"`가 있어도 `loadConditionContext` 결과 `conditions.price_max === null && conditions.floor_pref === null`이고 search_complexes 후보 수가 그 값이 없을 때와 같다.
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현** — conditions 객체에서 `price_min, price_max, floor_pref, direction_pref`를 null로. stage3Empty 목록에서 두 price 제거. check.ts 프롬프트 조건키에서 price_max·area 제거. suggestions의 희망 최고가 칩 제거. 리포트 희망 최고가 줄 제거.
- [ ] **Step 4: 통과 확인** — 전체 `pnpm --filter web test` PASS
- [ ] **Step 5: 커밋** — `fix(stage3): 지운 가격·층·향 조건은 후보를 거르지 않는다`

### Task 5: 2단계 출퇴근 버튼

**Files:**
- Create: `apps/web/app/plans/[planId]/stage/2/_components/CommutePicker.tsx` (client)
- Modify: `apps/web/app/plans/[planId]/stage/2/page.tsx:115`

**Interfaces:**
- `CommutePicker({ defaultValue }: { defaultValue: string })` — 버튼 강남역·여의도역·광화문역·마곡나루역·판교역 + 텍스트 입력 하나(`name="commute_region_name"`, placeholder "그 외: 예) 서울특별시 중구 또는 시청역"). 버튼을 누르면 입력칸 값이 그 역 이름이 되고, 입력값과 같은 버튼이 켜진다. 서버·스키마 변경 없음(기존 역 이름 인식).

- [ ] **Step 1: 구현**
- [ ] **Step 2: 확인** — 다섯 역 이름이 모두 기존 `resolveStation`(또는 2단계 저장 경로)에서 한 역으로 인식되는지 2단계 actions.test에 케이스 추가 후 PASS. 브라우저에서 버튼 클릭→저장→다시 열기.
- [ ] **Step 3: 커밋** — `feat(stage2): 출퇴근 지역을 버튼으로 고른다`

### Task 6: 4단계 투자지표 보기와 첫 화면 스크롤

**Files:**
- Modify: `apps/web/app/plans/[planId]/stage/4/_components/InvestView.tsx` (Card, 안내문 118행)
- Modify: 스크롤 원인 파일(조사 후 결정)

- [ ] **Step 1: ⭐ 버튼** — Card를 `<li className="relative">` 안에 Link와 `<FavoriteButton complexId={x.complex_id} name={x.name} />`를 형제로 둔다(링크 안에 버튼을 넣지 않는다). 위치는 CandidateList와 같은 오른쪽 위.
- [ ] **Step 2: 안내문** — 118행을 같은 클래스(`text-xs text-chb-muted`)로 `용적률이 낮을수록, 재건축 시 추가로 지을 수 있는 세대가 많아 사업성이 좋아요`로 바꾼다.
- [ ] **Step 3: 스크롤 재현** — superpowers:systematic-debugging. `/plans/<id>/stage/4`를 새로 열어 `window.scrollY`를 확인. 의심: `#complex-detail` 해시 링크, 자동 선택 시 `router.push`/`scrollIntoView`, autofocus. 원인을 찾아 한 곳에서 고친다.
- [ ] **Step 4: 확인** — 4단계 첫 진입 scrollY 0, 카드 ⭐ 클릭 시 목록 보기와 같이 후보 A~D가 붙고 지도 점 색이 바뀜(스크린샷). test·tsc·lint PASS.
- [ ] **Step 5: 커밋** — `fix(stage4): 투자지표 카드 ⭐·안내문·첫 화면 스크롤`

### Task 7: 준공업 판정 수집(코드 없음)

- [ ] **Step 1:** 사용자에게 zoning 수집 Actions 실행 확인을 받는다.
- [ ] **Step 2:** 승인되면 기존 collect 워크플로를 zoning 작업으로 실행(`gh workflow run` — 예전 run 46600121747과 같은 입력). 끝나면 `semi_industrial=is.null` 개수를 다시 세어 보고한다(현재 9,113).

---

## 마무리
- PR A(Task 3~6), PR B(Task 1~2) 각각 push·PR. PR B 설명에 "원격 db push 먼저" 명시.
- 메모리에 상태 기록.
