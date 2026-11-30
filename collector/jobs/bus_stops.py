"""500m 버스 정류장 수(토론 교통 지표): data.go.kr 15067528 국토교통부 전국 버스정류장 위치정보 CSV를
서울·인천·경기만 추려 둔 collector/data/bus_stops_capital.csv(lon,lat)에서 읽어, 단지별 반경 500m 정류장 수만
complexes.bus_stop_count_500m에 넣는다(shops.count_within 재사용). 정류장 원본은 DB에 저장하지 않는다(원칙 11)."""
import csv
import os
from pathlib import Path

from jobs.shops import complex_points, count_within
from jobs.transactions import kst_today, parse_sigungu, sigungu_codes
from lib import db

CSV = Path(__file__).parent.parent / "data" / "bus_stops_capital.csv"
SOURCE = "국토교통부 전국 버스정류장 위치정보 (data.go.kr 15067528)"


def load_points(path: Path) -> list[tuple[float, float]]:
    out = []
    with open(path, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            try:
                x, y = float(r["lon"]), float(r["lat"])
            except (TypeError, ValueError):
                continue
            if 124 <= x <= 132 and 33 <= y <= 39:
                out.append((x, y))
    return out


def run() -> None:
    stops = load_points(CSV)
    total = 0
    for sgg in parse_sigungu(os.environ.get("BUS_STOPS_SGG")) or sigungu_codes():
        pts = complex_points(sgg)
        if not pts:
            continue  # 좌표가 없으면 셀 단지가 없다(geocode 먼저)
        items = list(count_within(pts, stops).items())
        for i in range(0, len(items), 500):
            chunk = items[i:i + 500]
            db.client().rpc("set_bus_stop_counts", {"ids": [c[0] for c in chunk], "counts": [c[1] for c in chunk]}).execute()
        total += len(items)
        print(f"bus_stops {sgg}: {len(items)} complexes")
    db.mark_freshness("complexes:bus_stops", kst_today(), SOURCE, f"{total} complexes, {len(stops)} stops")
