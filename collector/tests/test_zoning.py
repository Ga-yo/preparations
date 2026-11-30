from pathlib import Path

import pytest
import requests
import xmltodict

from jobs import zoning

FIX = Path(__file__).parent / "fixtures" / "bldrgst_jijigu_sample.xml"


def items():
    return xmltodict.parse(FIX.read_text())["response"]["body"]["items"]["item"]


def test_semi_lots_only_semi_industrial_land_lots():
    # 준공업 2곳(271-25, 276-20), 주거 2곳은 빠지고, 산(platGbCd=1) 준공업 행도 빠진다
    assert zoning.semi_lots(items()) == {("1153010100", "271-25"), ("1153010100", "276-20")}


def test_fetch_hides_key(monkeypatch):
    def boom(url, params=None, **kw):
        raise requests.ConnectionError(f"{url}?serviceKey={params['serviceKey']}")
    monkeypatch.setattr(zoning.complexes.requests, "get", boom)
    monkeypatch.setattr(zoning.complexes.time, "sleep", lambda s: None)
    with pytest.raises(RuntimeError) as e:
        zoning.fetch_dong("SECRETKEY", "1153010100")
    assert "SECRETKEY" not in str(e.value) and e.value.__cause__ is None


class _Resp:
    status_code = 200

    def __init__(self, text):
        self.text = text


class _Table:
    def __init__(self, log, rows):
        self.log, self.rows, self.op = log, rows, None

    def select(self, *a):
        self.op = "select"
        return self

    def update(self, values):
        self.op, self.values = "update", values
        return self

    def in_(self, col, ids):
        self.ids = ids
        return self

    def __getattr__(self, name):  # like·gte·order·range 같은 필터는 그대로 이어 간다
        return lambda *a, **k: self

    def execute(self):
        if self.op == "update":
            self.log.append((self.values["semi_industrial"], sorted(self.ids)))
            return type("R", (), {"data": []})()
        return type("R", (), {"data": self.rows})()


def test_run_marks_semi_and_others(monkeypatch):
    log, fresh = [], []
    rows = [{"id": 1, "region_code": "1153010100", "jibun": "271-25"}, {"id": 2, "region_code": "1153010100", "jibun": "281-72"},
            {"id": 3, "region_code": "1153010100", "jibun": None}]
    client = type("C", (), {"table": lambda self, name: _Table(log, rows)})()
    monkeypatch.setattr(zoning.db, "client", lambda: client)
    monkeypatch.setattr(zoning.db, "mark_freshness", lambda *a: fresh.append(a[0]))
    monkeypatch.setattr(zoning.complexes.requests, "get", lambda url, params=None, **kw: _Resp(FIX.read_text()))
    monkeypatch.setenv("DATA_GO_KR_SERVICE_KEY", "k")
    monkeypatch.setenv("ZONING_SGG", "11530")
    zoning.run()
    assert log == [(True, [1]), (False, [2])]  # 지번이 없으면 판정하지 않고 null로 둔다
    assert fresh == ["complexes:zoning"]
