"""역 하루 승하차(토론 교통 지표): data.go.kr 15143845 "서울교통공사_역별승하차인원"(B553766/psgr/getStnPsgr)을
최근 7일(원본이 최근 일주일만 제공) 하루씩 받아, 역 이름별 (승차+하차) 일평균을 pois.attrs.daily_riders에 넣는다.
원본은 시간대·교통카드 종류별 행이라 역 이름으로 모두 합친다. 역 이름의 괄호 설명("강변(동서울터미널)")은 떼고
pois.station_name으로 정규화해 우리 역과 맞춘다.
알려진 한계: 서울교통공사 운영 역(1~8호선 서울 구간)만 있다. 코레일·9호선·신분당선 등 다른 운영사 역은 값이 없고,
환승역은 서울교통공사 노선 인원만 센다. 원본 행은 저장하지 않는다(원칙 11).
키가 URL 쿼리(serviceKey=)에 실리므로 예외·로그에 URL을 남기지 않는다(원칙 8)."""
import os
import re
import urllib.parse
from collections import defaultdict
from datetime import timedelta

import requests

from jobs.pois import station_name
from jobs.transactions import FETCH_TIMEOUT_S, kst_today
from lib import db

SOURCE = "서울교통공사 역별승하차인원 (data.go.kr 15143845, getStnPsgr)"
URL = "https://apis.data.go.kr/B553766/psgr/getStnPsgr"
PAGE = 10_000  # 하루 약 6만 행. 10,000행 페이지가 동작한다(2026-12-01 실측)
DAYS = 7
SUBTITLE = re.compile(r"\(.*\)$")


def fetch_day(key: str, ymd: str, get=requests.get) -> list[dict]:
    out, page = [], 1
    while True:
        params = {"serviceKey": urllib.parse.unquote(key), "pasngYmd": ymd, "dataType": "JSON", "numOfRows": PAGE, "pageNo": page}
        try:
            r = get(URL, params=params, timeout=FETCH_TIMEOUT_S)
        except Exception as e:
            raise RuntimeError(f"{ymd}: {type(e).__name__}") from None
        if r.status_code != 200:
            raise RuntimeError(f"{ymd}: HTTP {r.status_code}")
        try:
            res = r.json().get("response") or {}
        except ValueError:
            raise RuntimeError(f"{ymd}: not json") from None
        code = str((res.get("header") or {}).get("resultCode"))
        if code == "03":  # NODATA
            return out
        if code != "00":
            raise RuntimeError(f"{ymd}: resultCode {code}")
        body = res.get("body") or {}
        items = (body.get("items") or {}).get("item") or []
        out += items if isinstance(items, list) else [items]
        if not items or len(out) >= int(body.get("totalCount") or 0):
            return out
        page += 1


def daily_average(rows: list[dict]) -> dict[str, int]:
    total: dict[str, float] = defaultdict(float)
    days: dict[str, set[str]] = defaultdict(set)
    for r in rows:
        name = base_name(str(r["stnNm"]))
        total[name] += float(r["rideNope"]) + float(r["gffNope"])
        days[name].add(str(r["pasngDe"]))
    return {n: int(total[n] / len(days[n]) + 0.5) for n in total}


def base_name(name: str) -> str:
    return station_name(SUBTITLE.sub("", name).strip())


# 우리 역 이름(pois.name)은 괄호 설명을 그대로 둬서 원본과 표기가 다르다. 괄호를 뗀 이름끼리 맞춰 우리 이름으로 보낸다
def to_poi_names(avg: dict[str, int], ours: list[str]) -> dict[str, int]:
    return {n: avg[base_name(n)] for n in ours if base_name(n) in avg}


def run() -> None:
    key = os.environ["DATA_GO_KR_SERVICE_KEY"]
    today = kst_today()
    rows, failed = [], []
    for i in range(1, DAYS + 1):  # 당일 자료는 아직 없어 어제부터
        ymd = (today - timedelta(days=i)).strftime("%Y%m%d")
        try:
            rows += fetch_day(key, ymd)
        except RuntimeError as e:
            failed.append(str(e))
    if failed:
        raise RuntimeError(f"subway_ridership failed: {', '.join(failed)}")  # 일부 실패면 기준일을 올리지 않는다
    avg = daily_average(rows)
    if not avg:
        raise RuntimeError("subway_ridership: no rows in 7 days")
    ours = [r["name"] for r in db.client().table("pois").select("name").eq("category", "subway_station").execute().data]
    named = to_poi_names(avg, ours)
    items = list(named.items())
    for i in range(0, len(items), 500):
        chunk = items[i:i + 500]
        db.client().rpc("set_station_riders", {"names": [c[0] for c in chunk], "riders": [c[1] for c in chunk]}).execute()
    matched = {base_name(n) for n in named}
    print(f"subway_ridership: {len(avg)} stations in source, {len(matched)} matched, unmatched: {sorted(set(avg) - matched)}")
    db.mark_freshness("pois:subway_riders", today, SOURCE, f"{len(items)} stations, {DAYS} days")
