import pytest

from jobs import subway_ridership as sr


def row(name, line, on, off, ymd):
    return {"SBWY_STNS_NM": name, "SBWY_ROUT_LN_NM": line, "GTON_TNOPE": on, "GTOFF_TNOPE": off, "USE_YMD": ymd}


def test_daily_average_sums_lines_and_divides_by_days():
    rows = [row("서울역", "1호선", 100, 50, "20261101"), row("서울역", "공항철도 1호선", 30, 20, "20261101"),
            row("서울역", "1호선", 110, 60, "20261102"), row("서울역", "공항철도 1호선", 31, 20, "20261102"),
            row("강남", "2호선", "10", "11", "20261101")]
    # 서울역 (200 + 221) / 2 = 210.5 → 반올림 210(은행원 반올림 아님: 211)
    assert sr.daily_average(rows) == {"서울역": 211, "강남": 21}


def test_daily_average_normalizes_name():
    assert sr.daily_average([row("선릉역", "2호선", 1, 1, "20261101")]) == {"선릉": 2}


def test_fetch_day_hides_key():
    def boom(url, **kw):
        raise ConnectionError(url)
    with pytest.raises(RuntimeError) as e:
        sr.fetch_day("SECRETKEY", "20261101", get=boom)
    assert "SECRETKEY" not in str(e.value) and e.value.__cause__ is None and "20261101" in str(e.value)


class _Resp:
    def __init__(self, status, body):
        self.status_code, self.body = status, body

    def json(self):
        return self.body


def test_fetch_day_pages_and_hides_key_on_http_error():
    pages = {1: [row("a", "1", 1, 1, "20261101")] * sr.PAGE, 1001: [row("b", "1", 1, 1, "20261101")]}

    def get(url, **kw):
        start = int(url.split("/")[-3])
        return _Resp(200, {"CardSubwayStatsNew": {"row": pages[start]}})
    assert len(sr.fetch_day("K", "20261101", get=get)) == sr.PAGE + 1
    with pytest.raises(RuntimeError) as e:
        sr.fetch_day("SECRETKEY", "20261101", get=lambda url, **kw: _Resp(500, {}))
    assert "SECRETKEY" not in str(e.value) and "500" in str(e.value)


def test_fetch_day_raises_on_api_error_result():
    # 키가 틀리면 200 + RESULT만 온다: 자료 없음(INFO-200)과 구분해 실패로 본다
    bad = lambda url, **kw: _Resp(200, {"RESULT": {"CODE": "INFO-100", "MESSAGE": "인증키가 유효하지 않습니다."}})
    with pytest.raises(RuntimeError, match="INFO-100"):
        sr.fetch_day("K", "20261101", get=bad)
    assert sr.fetch_day("K", "20261101", get=lambda url, **kw: _Resp(200, {"RESULT": {"CODE": "INFO-200"}})) == []


def test_fetch_day_hides_non_json():
    class _Html(_Resp):
        def json(self):
            raise ValueError("<html>")
    with pytest.raises(RuntimeError, match="20261101"):
        sr.fetch_day("SECRETKEY", "20261101", get=lambda url, **kw: _Html(200, None))
