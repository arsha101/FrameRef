"""Helpers for analysing a FrameRef library export.

The notebook only calls these and draws charts; every calculation lives here so it can be tested.
"""

from __future__ import annotations

import base64
import io
import json
import math
import re
from pathlib import Path

import numpy as np
import pandas as pd
from PIL import Image

COLUMNS = ["savedAt", "title", "creator", "category", "link", "video_id",
           "seconds", "duration", "palette", "shares", "image"]


def parse_link(link):
    """Return (video_id, seconds) from a youtu.be or youtube.com/watch link, else (None, None)."""
    s = link or ""
    m = re.search(r"[?&]v=([^&#]+)", s) or re.search(r"youtu\.be/([^?&#/]+)", s)
    if not m:
        return None, None
    t = re.search(r"[?&]t=(\d+)", s)
    return m.group(1), int(t.group(1)) if t else 0


def load_export(path) -> pd.DataFrame:
    """Load a FrameRef library export (JSON list of frames) into a DataFrame."""
    frames = json.loads(Path(path).read_text(encoding="utf-8"))
    rows = []
    for f in frames:
        vid, sec = parse_link(f.get("link"))
        dur = f.get("duration")
        rows.append({
            "savedAt": f.get("savedAt"),
            "title": f.get("title") or "",
            "creator": (f.get("creator") or "").strip(),
            "category": (f.get("category") or "").strip() or "Uncategorized",
            "link": f.get("link") or "",
            "video_id": vid,
            "seconds": sec,
            "duration": float(dur) if isinstance(dur, (int, float)) and dur > 0 else math.nan,
            "palette": list(f.get("palette") or []),
            "shares": list(f.get("shares") or []),
            "image": f.get("image") or "",
        })
    return pd.DataFrame(rows, columns=COLUMNS)


def decode_image(data_url: str) -> Image.Image:
    """Decode a data URL (as stored by the extension) into an RGB PIL image."""
    b64 = data_url.split(",", 1)[1]
    return Image.open(io.BytesIO(base64.b64decode(b64))).convert("RGB")
