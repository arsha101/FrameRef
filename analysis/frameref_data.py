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


def decode_image(data_url: str, max_side: int | None = None) -> Image.Image:
    """Decode a data URL (as stored by the extension) into an RGB PIL image.
    With max_side, shrink so the longer side is at most that many pixels (saves memory)."""
    b64 = data_url.split(",", 1)[1]
    img = Image.open(io.BytesIO(base64.b64decode(b64))).convert("RGB")
    if max_side:
        img.thumbnail((max_side, max_side))
    return img


def pick_export(folder):
    """The newest FrameRef export in folder; the made-up sample only when there is no real one."""
    folder = Path(folder)
    if not folder.is_dir():
        return None
    exports = list(folder.glob("*.json"))
    real = [p for p in exports if p.name != "sample_export.json"]
    pool = real or exports
    return max(pool, key=lambda p: p.stat().st_mtime) if pool else None


# ---- Baseline features ----

def _hex_to_lab(hex_color: str):
    r, g, b = (int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5))

    def lin(v):
        return ((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92

    R, G, B = lin(r), lin(g), lin(b)
    x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047
    y = R * 0.2126 + G * 0.7152 + B * 0.0722
    z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883

    def f(t):
        return t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116

    fx, fy, fz = f(x), f(y), f(z)
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


def _bin(v, lo, hi, n=4):
    return int(min(n - 1, max(0, (v - lo) / (hi - lo) * n)))


def baseline_features(img: Image.Image, palette, shares) -> np.ndarray:
    """68 numbers: share-weighted Lab palette histogram (4x4x4) + brightness, contrast,
    edge density, colourfulness."""
    hist = np.zeros(64)
    pal = [p for p in (palette or []) if isinstance(p, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", p)]
    sh = list(shares or [])
    for i, hx in enumerate(pal):
        L, a, b = _hex_to_lab(hx)
        w = sh[i] if i < len(sh) and sh[i] else 1 / len(pal)
        hist[_bin(L, 0, 100) * 16 + _bin(a, -128, 128) * 4 + _bin(b, -128, 128)] += w
    if hist.sum() > 0:
        hist /= hist.sum()

    small = img.convert("RGB")
    small.thumbnail((128, 128))
    rgb = np.asarray(small, dtype=float)
    gray = rgb.mean(axis=2)
    brightness = gray.mean() / 255
    contrast = gray.std() / 255
    gx = np.abs(np.diff(gray, axis=1)).mean() if gray.shape[1] > 1 else 0.0
    gy = np.abs(np.diff(gray, axis=0)).mean() if gray.shape[0] > 1 else 0.0
    edges = (gx + gy) / 255
    rg = rgb[..., 0] - rgb[..., 1]
    yb = 0.5 * (rgb[..., 0] + rgb[..., 1]) - rgb[..., 2]
    colourfulness = (np.hypot(rg.std(), yb.std()) + 0.3 * np.hypot(rg.mean(), yb.mean())) / 100
    return np.concatenate([hist, [brightness, contrast, edges, colourfulness]])


def standardize(X) -> np.ndarray:
    """Column z-scores; columns that never vary become 0."""
    X = np.asarray(X, dtype=float)
    mean = X.mean(axis=0)
    std = X.std(axis=0)
    safe = np.where(std > 0, std, 1.0)
    return np.where(std > 0, (X - mean) / safe, 0.0)


# ---- Similarity and scores ----

def cosine_neighbors(X, k: int) -> np.ndarray:
    """For each row, the indices of its k most similar other rows (cosine), most similar first."""
    X = np.asarray(X, dtype=float)
    n = len(X)
    k = max(0, min(k, n - 1))
    norms = np.linalg.norm(X, axis=1, keepdims=True)
    Xn = np.divide(X, norms, out=np.zeros_like(X), where=norms > 0)
    sim = Xn @ Xn.T
    np.fill_diagonal(sim, -np.inf)
    return np.argsort(-sim, axis=1, kind="stable")[:, :k]


UNSCORED = "Uncategorized"


def _scorable(lab, count) -> bool:
    return lab != UNSCORED and count[lab] >= 2


def precision_at_k(neighbors, labels, k: int):
    """Mean share of each item's k nearest neighbours that have its label.
    Skipped: items whose label occurs only once, and Uncategorized items (no real label to match).
    Returns (score, items used)."""
    labels = np.asarray(labels)
    values, counts = np.unique(labels, return_counts=True)
    count = dict(zip(values, counts))
    scores = []
    for i, lab in enumerate(labels):
        if not _scorable(lab, count):
            continue
        nb = neighbors[i][:k]
        if len(nb) == 0:
            continue
        scores.append(np.mean(labels[nb] == lab))
    if not scores:
        return math.nan, 0
    return float(np.mean(scores)), len(scores)


def position_in_video(seconds, duration) -> float:
    """Where in the video a moment is, 0 = start, 1 = end; NaN when the length is unknown."""
    try:
        s = float(seconds)
        d = float(duration)
    except (TypeError, ValueError):
        return math.nan
    if math.isnan(s) or math.isnan(d) or d <= 0:
        return math.nan
    return min(1.0, max(0.0, s / d))


def chance_precision(labels) -> float:
    """Precision@k expected if neighbours were picked at random (same items as precision_at_k use)."""
    labels = np.asarray(labels)
    n = len(labels)
    values, counts = np.unique(labels, return_counts=True)
    count = dict(zip(values, counts))
    used = [(count[lab] - 1) / (n - 1) for lab in labels if _scorable(lab, count)]
    return float(np.mean(used)) if used else math.nan


def method_verdict(baseline: float, clip: float, chance: float, margin: float = 0.05) -> str:
    """One honest sentence comparing the two precision scores.
    A gap smaller than margin is reported as no clear difference, never as a win."""
    if math.isnan(baseline) or math.isnan(clip):
        return ("There are not enough categorised frames to score the methods yet "
                "(each category needs at least 2 frames).")
    gap = clip - baseline
    if abs(gap) < margin:
        verdict = f"no clear difference between the methods (CLIP {clip:.2f}, baseline {baseline:.2f})."
    else:
        better, worse = ("CLIP", "Baseline") if gap > 0 else ("Baseline", "CLIP")
        verdict = (f"{better} finds same-category matches more often "
                   f"(CLIP {clip:.2f}, baseline {baseline:.2f}).")
    weak = [name for name, v in (("CLIP", clip), ("Baseline", baseline)) if v <= chance + 1e-9]
    if weak:
        verdict += f" {' and '.join(weak)} did no better than chance ({chance:.2f})."
    return verdict[0].upper() + verdict[1:]


def tsne_perplexity(n: int) -> float:
    """A t-SNE perplexity that is always below the number of frames (t-SNE requires it)."""
    return float(min(30, max(1, (n - 1) // 3), n - 1)) if n > 1 else 1.0
