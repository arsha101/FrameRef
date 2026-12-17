import csv

import fetch_durations as fdur


def read_csv(path):
    with open(path, newline="", encoding="utf-8") as f:
        return {r["video_id"]: int(r["duration"]) for r in csv.DictReader(f)}


def test_skips_ids_already_known(tmp_path):
    p = tmp_path / "durations.csv"
    p.write_text("video_id,duration\nold,300\n", encoding="utf-8")
    calls = []

    def lookup(vid):
        calls.append(vid)
        return 120

    got = fdur.fetch_missing(["old", "new"], p, lookup)
    assert calls == ["new"]
    assert got == {"new": 120}
    assert read_csv(p) == {"old": 300, "new": 120}


def test_unknown_length_is_not_written(tmp_path):
    p = tmp_path / "durations.csv"
    got = fdur.fetch_missing(["a", "b"], p, lambda vid: None if vid == "a" else 60)
    assert got == {"b": 60}
    assert read_csv(p) == {"b": 60}


def test_failed_lookup_does_not_stop_the_rest(tmp_path):
    p = tmp_path / "durations.csv"

    def lookup(vid):
        if vid == "bad":
            raise RuntimeError("video unavailable")
        return 42

    got = fdur.fetch_missing(["bad", "ok", "ok"], p, lookup)
    assert got == {"ok": 42}
