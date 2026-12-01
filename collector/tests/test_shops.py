import pandas as pd
import pytest

from jobs import shops


def test_count_within_radius():
    # 위도 37.5에서 경도 0.001도 약 88m
    complexes = [(1, 127.0, 37.5), (2, 127.1, 37.5)]
    pts = [(127.003, 37.5), (127.0055, 37.5), (127.006, 37.5), (126.9995, 37.5003)]
    assert shops.count_within(complexes, pts) == {1: 3, 2: 0}  # 약 264m·484m·55m 안, 528m 밖


def test_count_within_crosses_grid_cells():
    pts = [(127.0 + 0.0001 * i, 37.5) for i in range(-50, 51)]  # 약 ±440m
    assert shops.count_within([(1, 127.0, 37.5)], pts) == {1: 101}


def test_shop_points_drops_bad_rows():
    df = pd.DataFrame({"lon": ["127.0", "", "200", "127.1"], "lat": ["37.5", "37.5", "37.5", "x"]})
    assert shops.shop_points(df) == [(127.0, 37.5)]


class _Fail:
    def get_data(self, *a, **kw):
        raise Exception("https://apis.data.go.kr/x?serviceKey=SECRET")


class _Big:
    def get_data(self, *a, **kw):
        return pd.DataFrame({"lon": ["127"] * shops.PAGE_SIZE, "lat": ["37.5"] * shops.PAGE_SIZE})


class _Paged:
    # 2,500건을 1,000건씩 나눠 준다
    def __init__(self):
        self.pages = []

    def get_data(self, *a, numOfRows, pageNo, **kw):
        self.pages.append(pageNo)
        n = max(0, min(numOfRows, 2500 - (pageNo - 1) * numOfRows))
        return pd.DataFrame({"lon": ["127"] * n, "lat": ["37.5"] * n})


def test_fetch_hides_url():
    with pytest.raises(RuntimeError) as e:
        shops.fetch(_Fail(), "11680")
    assert "SECRET" not in str(e.value) and e.value.__cause__ is None and "11680" in str(e.value)


def test_fetch_refuses_truncated_page(monkeypatch):
    monkeypatch.setattr(shops, "MAX_PAGES", 3)
    with pytest.raises(RuntimeError, match="truncated"):
        shops.fetch(_Big(), "11680")


def test_fetch_reads_every_page():
    api = _Paged()
    assert len(shops.fetch(api, "11680")) == 2500 and api.pages == [1, 2, 3]


class _Translating:
    # PublicDataReader SmallShop은 translate=True(기본)이면 lon/lat를 경도/위도로 바꾼다
    def get_data(self, *a, translate=True, **kw):
        cols = ("경도", "위도") if translate else ("lon", "lat")
        return pd.DataFrame({cols[0]: ["127.0"], cols[1]: ["37.5"]})


def test_fetch_keeps_original_column_names():
    assert shops.shop_points(shops.fetch(_Translating(), "11680")) == [(127.0, 37.5)]


def _row(l, m, s):
    return {"indsLclsCd": l, "indsMclsCd": m, "indsSclsCd": s}


@pytest.mark.parametrize("row, kind", [
    (_row("G2", "G204", "G20405"), "daily"),     # 편의점
    (_row("G2", "G204", "G20404"), "grocery"),   # 슈퍼마켓
    (_row("G2", "G205", "G20501"), "grocery"),   # 식료품 소매
    (_row("G2", "G215", "G21501"), "medical"),   # 약국
    (_row("G2", "G215", "G21503"), None),        # 화장품
    (_row("Q1", "Q101", "Q10101"), "medical"),
    (_row("I2", "I212", "I21201"), "food"),      # 카페
    (_row("P1", "P105", "P10501"), "academy"),   # 입시·교과학원
    (_row("R1", "R103", "R10307"), "service"),   # 헬스장
    (_row("S2", "S209", "S20901"), "daily"),     # 세탁소
])
def test_shop_type(row, kind):
    assert shops.shop_type(row) == kind


def test_typed_points_drops_bad_rows():
    df = pd.DataFrame({"lon": ["127.0", "", "127.1"], "lat": ["37.5", "37.5", "37.6"],
                       "indsLclsCd": ["I2", "I2", "G2"], "indsMclsCd": ["I212", "I212", "G215"], "indsSclsCd": ["I21201", "I21201", "G21503"]})
    assert shops.typed_points(df) == {"food": [(127.0, 37.5)]}


class _Rpc:
    def __init__(self, calls, name, args):
        self.calls, self.name, self.args = calls, name, args

    def range(self, *a):
        return self

    def execute(self):
        self.calls.append((self.name, self.args))
        data = [{"id": 1, "lon": 127.0, "lat": 37.5}] if self.name == "complex_points" else 1
        return type("R", (), {"data": data})()


def test_run_writes_type_counts(monkeypatch):
    calls, fresh = [], []
    client = type("C", (), {"rpc": lambda self, name, args: _Rpc(calls, name, args)})()
    monkeypatch.setattr(shops.db, "client", lambda: client)
    monkeypatch.setattr(shops.db, "mark_freshness", lambda *a: fresh.append(a[0]))
    monkeypatch.setenv("DATA_GO_KR_SERVICE_KEY", "k")
    monkeypatch.setenv("SHOPS_SGG", "11680")
    df = pd.DataFrame({"lon": ["127.0", "127.0005"], "lat": ["37.5", "37.5"],
                       "indsLclsCd": ["I2", "P1"], "indsMclsCd": ["I212", "P105"], "indsSclsCd": ["I21201", "P10501"]})
    monkeypatch.setattr(shops, "fetch", lambda api, sgg: df)
    shops.run()
    typed = [a for n, a in calls if n == "set_shop_type_counts"]
    assert typed == [{"ids": [1], "counts": [{"grocery": 0, "daily": 0, "medical": 0, "food": 1, "service": 0, "academy": 1}]}]
    assert fresh == ["complexes:shops", "complexes:shop_types"]
