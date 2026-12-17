"""Look up the length of each video in a FrameRef export, once, into data/durations.csv.

Usage:  uv run python fetch_durations.py data/<your export>.json

Only public video metadata is read (nothing is downloaded). Videos already in the CSV are skipped.
"""

from __future__ import annotations

import csv
import sys
from pathlib import Path

HERE = Path(__file__).parent
DEFAULT_CSV = HERE / "data" / "durations.csv"


def read_known(csv_path) -> dict[str, int]:
    p = Path(csv_path)
    if not p.exists():
        return {}
    with p.open(newline="", encoding="utf-8") as f:
        return {r["video_id"]: int(r["duration"]) for r in csv.DictReader(f)}


def fetch_missing(video_ids, csv_path, lookup) -> dict[str, int]:
    """Call lookup(video_id) -> seconds | None for ids not yet in the CSV; append what was found.
    A lookup that fails or returns None is skipped. Returns the newly found lengths."""
    p = Path(csv_path)
    known = read_known(p)
    found: dict[str, int] = {}
    for vid in dict.fromkeys(v for v in video_ids if v):
        if vid in known or vid in found:
            continue
        try:
            secs = lookup(vid)
        except Exception as err:  # one unavailable video should not stop the rest
            print(f"  {vid}: skipped ({err})")
            continue
        if secs:
            found[vid] = int(secs)
    if found:
        p.parent.mkdir(parents=True, exist_ok=True)
        new_file = not p.exists()
        with p.open("a", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            if new_file:
                w.writerow(["video_id", "duration"])
            for vid, secs in found.items():
                w.writerow([vid, secs])
    return found


def youtube_length(video_id: str):
    """Video length in seconds from YouTube's public metadata, via yt-dlp (no download)."""
    from yt_dlp import YoutubeDL

    with YoutubeDL({"quiet": True, "skip_download": True, "no_warnings": True}) as ydl:
        info = ydl.extract_info("https://www.youtube.com/watch?v=" + video_id, download=False)
    return info.get("duration")


def main(argv):
    if len(argv) != 2:
        print(__doc__)
        return 1
    from frameref_data import load_export

    df = load_export(argv[1])
    ids = [v for v in df["video_id"].dropna().unique()]
    print(f"{len(ids)} videos in the export; looking up the ones not in {DEFAULT_CSV.name} ...")
    found = fetch_missing(ids, DEFAULT_CSV, youtube_length)
    print(f"Added {len(found)} video lengths.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
