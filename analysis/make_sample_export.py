"""Write a small made-up export (data/sample_export.json) for trying the notebook without a real library.

Four kinds of drawn frames stand in for categories, so similar-frame search has something to find.
Usage:  uv run python make_sample_export.py
"""

from __future__ import annotations

import base64
import io
import json
import random
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).parent / "data" / "sample_export.json"
W, H = 480, 270


def bar_chart(rnd):
    img = Image.new("RGB", (W, H), (rnd.randint(230, 250),) * 3)
    d = ImageDraw.Draw(img)
    color = rnd.choice([(40, 90, 200), (220, 80, 40), (40, 160, 90)])
    n = rnd.randint(4, 7)
    for i in range(n):
        h = rnd.randint(40, 220)
        x = 40 + i * (400 // n)
        d.rectangle([x, H - 20 - h, x + 400 // n - 12, H - 20], fill=color)
    return img


def pie_chart(rnd):
    img = Image.new("RGB", (W, H), (20, 20, 28))
    d = ImageDraw.Draw(img)
    start = 0
    for c in [(230, 90, 70), (80, 140, 230), (240, 200, 60), (90, 200, 140)]:
        end = start + rnd.randint(50, 120)
        d.pieslice([140, 30, 340, 230], start, min(end, 360), fill=c)
        start = end
    return img


def talking_head(rnd):
    img = Image.new("RGB", (W, H), (rnd.randint(60, 110), rnd.randint(50, 80), rnd.randint(40, 60)))
    d = ImageDraw.Draw(img)
    cx = rnd.randint(180, 300)
    d.ellipse([cx - 60, 50, cx + 60, 190], fill=(220, 180, 150))
    d.rectangle([cx - 110, 190, cx + 110, H], fill=(rnd.randint(30, 200), 60, 80))
    return img


def chapter_card(rnd):
    img = Image.new("RGB", (W, H), rnd.choice([(10, 10, 10), (245, 240, 230)]))
    d = ImageDraw.Draw(img)
    ink = (240, 240, 240) if img.getpixel((0, 0))[0] < 128 else (20, 20, 20)
    d.rectangle([60, 110, 60 + rnd.randint(200, 360), 140], fill=ink)
    d.rectangle([60, 160, 60 + rnd.randint(100, 200), 172], fill=ink)
    return img


KINDS = [("Bar chart", bar_chart), ("Pie chart", pie_chart),
         ("Talking head", talking_head), ("Heading / Chapter cards", chapter_card)]
CHANNELS = ["Channel A", "Channel B", "Channel C"]


def palette_of(img, n=5):
    q = img.quantize(colors=n)
    pal = q.getpalette()[: n * 3]
    counts = sorted(q.getcolors(), reverse=True)
    total = sum(c for c, _ in counts)
    hexes, shares = [], []
    for c, idx in counts[:n]:
        r, g, b = pal[idx * 3: idx * 3 + 3]
        hexes.append(f"#{r:02x}{g:02x}{b:02x}")
        shares.append(c / total)
    return hexes, shares


def main(n_per_kind=6, seed=7):
    rnd = random.Random(seed)
    frames = []
    for k, (category, draw) in enumerate(KINDS):
        for i in range(n_per_kind):
            img = draw(rnd)
            buf = io.BytesIO()
            img.save(buf, format="JPEG", quality=85)
            pal, shares = palette_of(img)
            vid = f"sample{(k * n_per_kind + i) % 8}"
            duration = 600
            frames.append({
                "savedAt": 1_700_000_000_000 + k * 100 + i,
                "title": f"Sample video {vid}",
                "creator": rnd.choice(CHANNELS),
                "category": category,
                "link": f"https://www.youtube.com/watch?v={vid}&t={rnd.randint(0, duration)}s",
                "duration": duration if i % 3 else 0,  # some frames have no length, like old saves
                "palette": pal,
                "shares": shares,
                "image": "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode(),
            })
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(frames), encoding="utf-8")
    print(f"Wrote {len(frames)} sample frames to {OUT}")


if __name__ == "__main__":
    main()
