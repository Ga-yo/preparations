"""준공업지역 여부(토론 투자 지표): 건축HUB 건축물대장 지역지구구역 조회(BldRgstHubService/getBrJijiguInfo)를
단지가 있는 법정동마다 받아, 대지(platGbCd=0) 지번에 jijiguCdNm="준공업지역" 항목이 있으면 complexes.semi_industrial=true,
없으면 false로 넣는다. 지번이 없는 단지는 판정하지 않고 null로 둔다. 응답 원본은 저장하지 않는다(원칙 11).
키·재시도(1·2·4초)·URL 숨김은 complexes.fetch를 그대로 쓴다(원칙 8)."""
import os
import time
from collections import defaultdict

from jobs import complexes
from jobs.transactions import kst_today, parse_sigungu, sigungu_codes
from lib import db

EP = "getBrJijiguInfo"
SOURCE = "국토교통부 건축물대장 지역지구구역 (건축HUB BldRgstHubService getBrJijiguInfo)"
SEMI = "준공업지역"


def semi_lots(items: list[dict]) -> set[tuple[str, str]]:
    out = set()
    for i in items:
        if i.get("jijiguCdNm") != SEMI or i.get("platGbCd") != "0":
            continue
        jibun = complexes.normalize_jibun(i.get("bun"), i.get("ji"))
        if jibun:
            out.add((f"{i['sigunguCd']}{i['bjdongCd']}", jibun))
    return out


def fetch_dong(key: str, region: str) -> list[dict]:
    return complexes.fetch(key, EP, sigunguCd=region[:5], bjdongCd=region[5:]).to_dict("records")


def complex_lots(sgg: str, only_unchecked: bool) -> list[dict]:
    rows, start = [], 0
    while True:
        q = (db.client().table("complexes").select("id, region_code, jibun")
             .gte("region_code", f"{sgg}00000").lte("region_code", f"{sgg}99999"))
        if only_unchecked:  # 이어 하기: 이미 확인한 단지는 건너뛴다
            q = q.is_("zoning_checked_on", "null")
        page = q.order("id").range(start, start + 999).execute().data
        rows += page
        if len(page) < 1000:
            return rows
        start += 1000


def run() -> None:
    key = os.environ["DATA_GO_KR_SERVICE_KEY"]
    today = kst_today().isoformat()
    only_unchecked = os.environ.get("ZONING_REFRESH") != "1"
    # Actions 6시간 제한 안에서 끝내고, 남은 단지는 다음 실행이 이어 한다
    deadline = time.monotonic() + float(os.environ.get("ZONING_MAX_MINUTES") or 330) * 60
    failed, total, stopped = [], 0, False
    for sgg in parse_sigungu(os.environ.get("ZONING_SGG")) or sigungu_codes():
        if stopped:
            break
        by_dong = defaultdict(list)
        for r in complex_lots(sgg, only_unchecked):
            if r["jibun"]:
                by_dong[r["region_code"]].append(r)
        for region, rows in by_dong.items():
            if time.monotonic() >= deadline:
                stopped = True
                break
            try:
                lots = semi_lots(fetch_dong(key, region))
            except RuntimeError as e:
                failed.append(str(e))
                continue
            semi = [r["id"] for r in rows if (region, r["jibun"]) in lots]
            other = [r["id"] for r in rows if (region, r["jibun"]) not in lots]
            for flag, ids in ((True, semi), (False, other)):
                for i in range(0, len(ids), 500):
                    db.client().table("complexes").update({"semi_industrial": flag, "zoning_checked_on": today}).in_("id", ids[i:i + 500]).execute()
            total += len(rows)
        print(f"zoning {sgg}: {sum(len(v) for v in by_dong.values())} complexes in {len(by_dong)} dongs")
    if stopped:
        print(f"zoning: time budget reached after {total} complexes; the next run continues with unchecked ones")
        return  # 끝까지 못 했으니 기준일은 올리지 않는다
    if failed:
        raise RuntimeError(f"zoning failed: {', '.join(failed[:10])}")  # 일부 실패면 기준일을 올리지 않는다
    db.mark_freshness("complexes:zoning", kst_today(), SOURCE, f"{total} complexes")
