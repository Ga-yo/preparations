"""역 하루 승하차(토론 교통 지표): 서울 열린데이터광장 CardSubwayStatsNew(교통카드 일별 역별 승하차)를
최근 365일 받아 역 이름(pois.station_name 정규화)별 (승차+하차) 일평균을 pois.attrs.daily_riders에 넣는다.
노선 이름이 우리 역 데이터와 달라 역 이름으로만 맞추고 노선별 값을 합친다. 신분당선은 원본에 없다(값이 안 생기는 게 정상).
원본 행은 저장하지 않는다(원칙 11). 키가 URL 경로에 들어가므로 예외·로그에 URL을 남기지 않는다(원칙 8)."""
import os
from collections import defaultdict
from datetime import timedelta

import requests

from jobs.pois import station_name
from jobs.transactions import FETCH_TIMEOUT_S, kst_today
from lib import db

SOURCE = "서울 열린데이터광장 지하철 호선별 역별 승하차 인원(CardSubwayStatsNew)"
URL = "http://openapi.seoul.go.kr:8088/{key}/json/CardSubwayStatsNew/{start}/{end}/{ymd}"
PAGE = 1000
DAYS = 365


def fetch_day(key: str, ymd: str, get=requests.get) -> list[dict]:
    out, start = [], 1
    while True:
        try:
            r = get(URL.format(key=key, start=start, end=start + PAGE - 1, ymd=ymd), timeout=FETCH_TIMEOUT_S)
        except Exception as e:
            raise RuntimeError(f"{ymd}: {type(e).__name__}") from None
        if r.status_code != 200:
            raise RuntimeError(f"{ymd}: HTTP {r.status_code}")
        try:
            body = r.json()
        except ValueError:
            raise RuntimeError(f"{ymd}: not json") from None
        # 키 오류 등도 200 + RESULT만 온다. 정상(INFO-000)·자료 없음(INFO-200) 말고는 실패
        code = ((body.get("CardSubwayStatsNew") or {}).get("RESULT") or body.get("RESULT") or {}).get("CODE", "INFO-000")
        if code not in ("INFO-000", "INFO-200"):
            raise RuntimeError(f"{ymd}: {code}")
        rows = (body.get("CardSubwayStatsNew") or {}).get("row") or []
        out += rows
        if len(rows) < PAGE:
            return out
        start += PAGE


def daily_average(rows: list[dict]) -> dict[str, int]:
    total: dict[str, float] = defaultdict(float)
    days: dict[str, set[str]] = defaultdict(set)
    for r in rows:
        name = station_name(str(r["SBWY_STNS_NM"]))
        total[name] += float(r["GTON_TNOPE"]) + float(r["GTOFF_TNOPE"])
        days[name].add(str(r["USE_YMD"]))
    return {n: int(total[n] / len(days[n]) + 0.5) for n in total}


def run() -> None:
    key = os.environ["SEOUL_OPENAPI_KEY"]
    today = kst_today()
    rows, failed = [], []
    for i in range(1, DAYS + 1):  # 당일 자료는 며칠 늦게 올라와 어제부터 센다
        ymd = (today - timedelta(days=i)).strftime("%Y%m%d")
        try:
            rows += fetch_day(key, ymd)
        except RuntimeError as e:
            failed.append(str(e))
    if len(failed) > DAYS // 10:
        raise RuntimeError(f"subway_ridership failed {len(failed)} days: {', '.join(failed[:5])}")
    avg = daily_average(rows)
    if not avg:
        raise RuntimeError("subway_ridership: no rows in 365 days")  # 빈 결과로 기준일을 올리지 않는다
    items = list(avg.items())
    matched = 0
    for i in range(0, len(items), 500):
        chunk = items[i:i + 500]
        matched += db.client().rpc("set_station_riders", {"names": [c[0] for c in chunk], "riders": [c[1] for c in chunk]}).execute().data or 0
    print(f"subway_ridership: {len(items)} stations in source, {matched} matched, {len(items) - matched} unmatched names, {len(failed)} days failed")
    db.mark_freshness("pois:subway_riders", today, SOURCE, f"{len(items)} stations")
