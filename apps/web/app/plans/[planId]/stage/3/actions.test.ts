import { describe, expect, test } from "vitest";
import { parsePrefill, stage3Row, stage3Schema } from "./actions";

describe("stage3Schema", () => {
  test("빈 폼은 전부 null/false/[]/{}", () => {
    expect(stage3Schema.parse({ housing_types: [] })).toEqual({
      housing_types: [], price_min: null, price_max: null,
      rooms_min: null, baths_min: null, floor_pref: null, direction_pref: null,
      approval_year_min: null, household_count_min: null, parking_per_household_min: null,
      floor_area_ratio_max: null, station_distance_max_m: null, elementary_distance_max_m: null,
      redevelopment_interest: false, priorities: {},
    });
  });
  test("가격은 만원 입력 → 원", () => {
    expect(stage3Schema.parse({ price_max: "90000" }).price_max).toBe(900_000_000);
    expect(stage3Schema.parse({ price_max: "90,000" }).price_max).toBe(900_000_000); // 입력칸이 붙이는 천 단위 콤마
    expect(stage3Schema.safeParse({ price_max: "9억" }).success).toBe(false);
  });
  test("price_min > price_max → price_max 오류", () => {
    const r = stage3Schema.safeParse({ price_min: "90000", price_max: "50000" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["price_max"]);
  });
  test("housing_types·floor_pref는 허용값만", () => {
    expect(stage3Schema.safeParse({ housing_types: ["apartment", "officetel", "row_house"] }).success).toBe(true);
    expect(stage3Schema.safeParse({ housing_types: ["villa"] }).success).toBe(false);
    expect(stage3Schema.safeParse({ floor_pref: "top" }).success).toBe(false);
  });
  test("우선순위: 값이 있는 조건만 저장", () => {
    const v = stage3Schema.parse({
      floor_area_ratio_max: "250", "priority.floor_area_ratio_max": "must",
      "priority.station_distance_max": "must", // 역 거리 미입력 → 저장 안 함
      "priority.household_count_min": "prefer", // 단지 조건은 우선순위를 받지 않는다(늘 필수)
      "priority.area": "prefer", // 면적은 2단계 값이라 여기서는 받아 두고 stage3Row가 판단
    });
    expect(v.priorities).toEqual({ floor_area_ratio_max: "must", area: "prefer" });
  });
  test("우선순위 값은 must|prefer|ignore만", () => {
    expect(stage3Schema.safeParse({ floor_area_ratio_max: "250", "priority.floor_area_ratio_max": "always" }).success).toBe(false);
  });
  test("숫자 범위: 세대당 주차 소수, 준공 1949 거부", () => {
    expect(stage3Schema.parse({ parking_per_household_min: "1.2" }).parking_per_household_min).toBe(1.2);
    expect(stage3Schema.safeParse({ approval_year_min: "1949" }).success).toBe(false);
  });
});

describe("distance fields parse", () => {
  test("800 → 800, 빈 값 → null, 우선순위 저장", () => {
    const v = stage3Schema.parse({ station_distance_max_m: "800", elementary_distance_max_m: "", "priority.station_distance_max": "must", "priority.elementary_distance_max": "must" });
    expect(v.station_distance_max_m).toBe(800);
    expect(v.elementary_distance_max_m).toBeNull();
    expect(v.priorities).toEqual({ station_distance_max: "must" });
  });
  test("75(50m 단위 아님)·6000(범위 밖)·50(범위 밖) 거부", () => {
    for (const bad of ["75", "6000", "50"]) {
      const r = stage3Schema.safeParse({ elementary_distance_max_m: bad });
      expect(r.success).toBe(false);
    }
  });
});

describe("stage3Row", () => {
  test("최신 행의 2단계 값은 보존하고 3단계 값만 덮는다(id·created_at 제외)", () => {
    const latest = { id: "old", created_at: "x", plan_id: "p1", user_id: "u1", region_codes: ["1168000000"], household_size: 3, area_min: 59, price_max: 1 };
    const values = stage3Schema.parse({ price_max: "90000", area_min: "84" }); // 3단계는 면적을 받지 않는다(M6-D4)
    const row = stage3Row(latest, values, "p1", "u1");
    expect(row).toMatchObject({ region_codes: ["1168000000"], household_size: 3, area_min: 59, price_max: 900_000_000, plan_id: "p1", user_id: "u1" });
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
  test("area priority dropped when stage 2 has no area", () => {
    const row = stage3Row({ area_min: null, area_max: null }, stage3Schema.parse({ "priority.area": "must" }), "p1", "u1");
    expect(row.priorities).toEqual({});
  });
  test("area priority kept when stage 2 has area", () => {
    const row = stage3Row({ area_min: 59, area_max: null }, stage3Schema.parse({ "priority.area": "must" }), "p1", "u1");
    expect(row.priorities).toEqual({ area: "must" });
  });
});

test("parsePrefill: 허용 키·값만 통과", () => {
  expect(parsePrefill("priority.price_max:prefer")).toEqual({ key: "price_max", value: "prefer" });
  expect(parsePrefill("priority.rooms_min:prefer")).toBeNull();
  expect(parsePrefill("priority.price_max:must")).toBeNull();
  expect(parsePrefill("priority.price_max:prefer&x")).toBeNull();
  expect(parsePrefill(undefined)).toBeNull();
});

test("희망 향은 동·서·남·북 버튼 값만, 빈 값(상관없음)은 null", () => {
  for (const d of ["east", "west", "south", "north"]) expect(stage3Schema.parse({ direction_pref: d }).direction_pref).toBe(d);
  expect(stage3Schema.parse({ direction_pref: "" }).direction_pref).toBeNull();
  expect(stage3Schema.safeParse({ direction_pref: "남향" }).success).toBe(false);
});

test("관리비 조건은 받지 않는다", () => {
  expect(stage3Schema.parse({ mgmt_fee_per_m2_max: "3000" })).not.toHaveProperty("mgmt_fee_per_m2_max");
});
