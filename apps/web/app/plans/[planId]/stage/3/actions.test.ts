import { describe, expect, test } from "vitest";
import { parsePrefill, stage3Row, stage3Schema } from "./actions";

describe("stage3Schema", () => {
  test("빈 폼은 전부 null/false/[]/{}", () => {
    expect(stage3Schema.parse({ housing_types: [] })).toEqual({
      housing_types: [], price_min: null, price_max: null,
      rooms_min: null, baths_min: null, floor_pref: null, direction_pref: null,
      approval_year_min: null, household_count_min: null, parking_required: false, parking_per_household_min: null,
      floor_area_ratio_max: null, station_distance_max_m: null, elementary_distance_max_m: null,
      redevelopment_interest: false, priorities: {},
    });
  });
  test("지운 가격·층·향 입력은 폼에 값이 있어도 null로 저장한다(예전 값이 후보를 거르지 않게)", () => {
    const v = stage3Schema.parse({ price_min: "50000", price_max: "90000", floor_pref: "high", direction_pref: "south" });
    expect([v.price_min, v.price_max, v.floor_pref, v.direction_pref]).toEqual([null, null, null, null]);
  });
  test("housing_types는 허용값만", () => {
    expect(stage3Schema.safeParse({ housing_types: ["apartment", "officetel", "row_house"] }).success).toBe(true);
    expect(stage3Schema.safeParse({ housing_types: ["villa"] }).success).toBe(false);
  });
  test("우선순위: 값이 있는 조건만 저장", () => {
    const v = stage3Schema.parse({
      station_distance_max_m: "500", "priority.station_distance_max": "must",
      "priority.elementary_distance_max": "must", // 초등학교 거리 미입력 → 저장 안 함
      floor_area_ratio_max: "250", "priority.floor_area_ratio_max": "prefer", // 용적률은 우선순위를 받지 않는다(입력하면 필수)
      "priority.household_count_min": "prefer", // 단지 조건은 우선순위를 받지 않는다(늘 필수)
      "priority.area": "prefer", // 면적 우선순위는 3단계에서 뺐다(2026-12-02)
    });
    expect(v.priorities).toEqual({ station_distance_max: "must" });
  });
  test("우선순위 값은 must|prefer|ignore만", () => {
    expect(stage3Schema.safeParse({ station_distance_max_m: "500", "priority.station_distance_max": "always" }).success).toBe(false);
  });
  test("숫자 범위: 세대당 주차 소수, 준공 1949 거부", () => {
    expect(stage3Schema.parse({ parking_required: "on", parking_per_household_min: "1.2" }).parking_per_household_min).toBe(1.2);
    expect(stage3Schema.safeParse({ approval_year_min: "1949" }).success).toBe(false);
  });
});

describe("주차 조건(2단계에서 옮김)", () => {
  test("체크를 끄면 칸에 숫자가 남아 있어도 대수는 null", () => {
    const v = stage3Schema.parse({ parking_per_household_min: "1.5" });
    expect([v.parking_required, v.parking_per_household_min]).toEqual([false, null]);
  });
  test("체크만 하고 대수를 비우면 필요 여부만 저장(필터는 preferences의 1대 이상 선호)", () => {
    const v = stage3Schema.parse({ parking_required: "on", parking_per_household_min: "" });
    expect([v.parking_required, v.parking_per_household_min]).toEqual([true, null]);
  });
  test("3단계 저장은 주차 값을 덮어쓴다", () => {
    const row = stage3Row({ id: "x", created_at: "t", parking_required: true, parking_per_household_min: 1.2 }, stage3Schema.parse({}), "p", "u");
    expect([row.parking_required, row.parking_per_household_min]).toEqual([false, null]);
  });
});

describe("distance fields parse", () => {
  test("800 → 800, 빈 값 → null, 우선순위 저장", () => {
    const v = stage3Schema.parse({ station_distance_max_m: "800", elementary_distance_max_m: "", "priority.station_distance_max": "must", "priority.elementary_distance_max": "must" });
    expect(v.station_distance_max_m).toBe(800);
    expect(v.elementary_distance_max_m).toBeNull();
    expect(v.priorities).toEqual({ station_distance_max: "must" });
  });
  test("슬라이더: 100~2000m, 100m 단위", () => {
    expect(stage3Schema.parse({ station_distance_max_m: "100" }).station_distance_max_m).toBe(100);
    expect(stage3Schema.parse({ station_distance_max_m: "2000" }).station_distance_max_m).toBe(2000);
  });
  // Regression: ISSUE-001 — 슬라이더 맨 왼쪽(0m)으로 저장하면 DB check(100~5000)에 걸려 서버 오류 화면
  // Found by /qa on 2026-12-02
  test("150(100m 단위 아님)·2100(범위 밖)·0(DB 하한 100 미만) 거부", () => {
    for (const bad of ["150", "2100", "75", "0"]) {
      const r = stage3Schema.safeParse({ elementary_distance_max_m: bad });
      expect(r.success).toBe(false);
    }
  });
});

describe("stage3Row", () => {
  test("최신 행의 2단계 값은 보존하고 3단계 값만 덮는다(id·created_at 제외), 예전 희망 최고가는 지운다", () => {
    const latest = { id: "old", created_at: "x", plan_id: "p1", user_id: "u1", region_codes: ["1168000000"], household_size: 3, area_min: 59, price_max: 1 };
    const values = stage3Schema.parse({ rooms_min: "3", area_min: "84" }); // 3단계는 면적을 받지 않는다(M6-D4)
    const row = stage3Row(latest, values, "p1", "u1");
    expect(row).toMatchObject({ region_codes: ["1168000000"], household_size: 3, area_min: 59, price_max: null, rooms_min: 3, plan_id: "p1", user_id: "u1" });
    expect(row).not.toHaveProperty("id");
    expect(row).not.toHaveProperty("created_at");
  });
  test("이전 행이 없으면 3단계 값만", () => {
    expect(stage3Row(null, stage3Schema.parse({}), "p1", "u1")).toMatchObject({ plan_id: "p1", user_id: "u1", priorities: {} });
  });
});

describe("M6-D4 area lives in stage 2", () => {
  test("stage 3 ignores area fields", () => {
    expect(stage3Schema.parse({ area_min: "84", area_max: "90" })).not.toHaveProperty("area_min");
  });
  test("area priority is no longer set in stage 3 (2026-12-02)", () => {
    const latest = { id: "old", area_min: 59, area_max: null };
    const row = stage3Row(latest, stage3Schema.parse({ "priority.area": "must" }), "p1", "u1");
    expect(row.priorities).toEqual({});
  });
});

test("parsePrefill: 허용 키·값만 통과", () => {
  expect(parsePrefill("priority.station_distance_max:prefer")).toEqual({ key: "station_distance_max", value: "prefer" });
  expect(parsePrefill("priority.floor_area_ratio_max:prefer")).toBeNull(); // 용적률은 입력하면 필수
  expect(parsePrefill("priority.price_max:prefer")).toBeNull(); // 희망 가격대는 3단계에서 뺐다
  expect(parsePrefill("priority.rooms_min:prefer")).toBeNull();
  expect(parsePrefill("priority.floor_area_ratio_max:must")).toBeNull();
  expect(parsePrefill("priority.floor_area_ratio_max:prefer&x")).toBeNull();
  expect(parsePrefill(undefined)).toBeNull();
});

test("용적률 슬라이더를 최대(제한 없음)로 두면 빈 값 → null", () => {
  expect(stage3Schema.parse({ floor_area_ratio_max: "" }).floor_area_ratio_max).toBeNull();
  expect(stage3Schema.parse({ floor_area_ratio_max: "300" }).floor_area_ratio_max).toBe(300);
});

test("관리비 조건은 받지 않는다", () => {
  expect(stage3Schema.parse({ mgmt_fee_per_m2_max: "3000" })).not.toHaveProperty("mgmt_fee_per_m2_max");
});
