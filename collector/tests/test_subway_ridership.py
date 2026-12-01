import pytest

from jobs import subway_ridership as sr


def row(name, line, on, off, ymd, hr="08"):
    return {"stnNm": name, "lineNm": line, "rideNope": on, "gffNope": off, "pasngDe": ymd, "pasngHr": hr}


def test_daily_average_sums_lines_hours_and_divides_by_days():
    rows = [row("서울역", "1호선", 100, 50, "20261101"), row("서울역", "4호선", 30, 20, "20261101", "09"),
            row("서울역", "1호선", 110, 60, "20261102"), row("서울역", "4호선", 31, 20, "20261102"),
            row("강남", "2호선", "10", "11", "20261101")]
    # 서울역 (200 + 221) / 2 = 210.5 → 211(반올림)
    assert sr.daily_average(rows) == {"서울역": 211, "강남": 21}


def test_daily_average_strips_subtitle_and_suffix():
    # 원본은 "강변(동서울터미널)"처럼 괄호 설명이 붙는다. pois 역 이름(괄호·'역' 없음)과 맞춘다
    rows = [row("강변(동서울터미널)", "2호선", 1, 1, "20261101"), row("선릉역", "2호선", 1, 1, "20261101")]
    assert sr.daily_average(rows) == {"강변": 2, "선릉": 2}


class _Resp:
    def __init__(self, status, body):
        self.status_code, self.body = status, body

    def json(self):
        if isinstance(self.body, Exception):
            raise self.body
        return self.body


def ok(items, total):
    return {"response": {"header": {"resultCode": "00", "resultMsg": "NORMAL_CODE"}, "body": {"items": {"item": items}, "totalCount": total}}}


def test_fetch_day_pages_until_total():
    calls = []

    def get(url, params, **kw):
        calls.append(params["pageNo"])
        n = sr.PAGE if params["pageNo"] == 1 else 1
        return _Resp(200, ok([row("a", "1호선", 1, 1, "20261101")] * n, sr.PAGE + 1))
    assert len(sr.fetch_day("K", "20261101", get=get)) == sr.PAGE + 1 and calls == [1, 2]


def test_fetch_day_no_data_is_empty():
    body = {"response": {"header": {"resultCode": "03", "resultMsg": "NODATA_ERROR"}, "body": {"totalCount": 0}}}
    assert sr.fetch_day("K", "20261101", get=lambda url, params, **kw: _Resp(200, body)) == []


def test_fetch_day_hides_key():
    def boom(url, params, **kw):
        raise ConnectionError(f"{url}?serviceKey={params['serviceKey']}")
    with pytest.raises(RuntimeError) as e:
        sr.fetch_day("SECRETKEY", "20261101", get=boom)
    assert "SECRETKEY" not in str(e.value) and e.value.__cause__ is None and "20261101" in str(e.value)


def test_fetch_day_raises_on_error_code_http_or_non_json():
    err = {"response": {"header": {"resultCode": "30", "resultMsg": "SERVICE_KEY_IS_NOT_REGISTERED_ERROR"}}}
    with pytest.raises(RuntimeError, match="resultCode 30"):
        sr.fetch_day("K", "20261101", get=lambda url, params, **kw: _Resp(200, err))
    with pytest.raises(RuntimeError, match="HTTP 500"):
        sr.fetch_day("SECRETKEY", "20261101", get=lambda url, params, **kw: _Resp(500, {}))
    with pytest.raises(RuntimeError, match="not json"):
        sr.fetch_day("SECRETKEY", "20261101", get=lambda url, params, **kw: _Resp(200, ValueError("<html>")))


def test_to_poi_names_matches_on_base_name():
    # 우리 역 이름은 괄호를 그대로 두고 표기가 조금 다르다. 괄호를 뗀 이름끼리 맞춰 우리 이름으로 보낸다
    avg = {"강변": 10, "낙성대": 5, "개봉": 3}
    ours = ["강변(동서울터미널)", "낙성대(강감찬)", "강남", "서울역"]
    assert sr.to_poi_names(avg, ours) == {"강변(동서울터미널)": 10, "낙성대(강감찬)": 5}


def test_to_poi_names_keeps_exact_names():
    assert sr.to_poi_names({"강남": 7}, ["강남"]) == {"강남": 7}
