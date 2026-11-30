from pathlib import Path

from jobs import bus_stops

FIX = Path(__file__).parent / "fixtures" / "bus_stops_sample.csv"


def test_load_points_drops_bad_rows():
    assert bus_stops.load_points(FIX) == [(127.0, 37.5), (127.003, 37.5), (127.1, 37.5)]


class _Rpc:
    def __init__(self, calls, name, args):
        self.calls, self.name, self.args = calls, name, args

    def range(self, *a):
        return self

    def execute(self):
        self.calls.append((self.name, self.args))
        data = [{"id": i, "lon": 127.0, "lat": 37.5} for i in range(1, 602)] if self.name == "complex_points" else 0
        return type("R", (), {"data": data})()


def test_run_counts_and_writes_in_chunks(monkeypatch):
    calls, fresh = [], []
    client = type("C", (), {"rpc": lambda self, name, args: _Rpc(calls, name, args)})()
    monkeypatch.setattr(bus_stops.db, "client", lambda: client)
    monkeypatch.setattr(bus_stops.db, "mark_freshness", lambda *a: fresh.append(a[0]))
    monkeypatch.setattr(bus_stops, "CSV", FIX)
    monkeypatch.setenv("BUS_STOPS_SGG", "11680")
    bus_stops.run()
    writes = [a for n, a in calls if n == "set_bus_stop_counts"]
    assert [len(w["ids"]) for w in writes] == [500, 101]
    assert set(writes[0]["counts"]) == {2}  # 127.0·127.003(약 264m) 안, 127.1 밖
    assert fresh == ["complexes:bus_stops"]
