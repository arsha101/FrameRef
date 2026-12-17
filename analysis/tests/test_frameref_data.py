import base64
import io
import json
import math

from PIL import Image

import frameref_data as fd


def png_data_url(w, h, color=(200, 30, 30)):
    buf = io.BytesIO()
    Image.new("RGB", (w, h), color).save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def test_parse_link_short_form():
    assert fd.parse_link("https://youtu.be/abc?t=61") == ("abc", 61)


def test_parse_link_watch_form():
    assert fd.parse_link("https://www.youtube.com/watch?v=abc&t=61s") == ("abc", 61)


def test_parse_link_empty():
    assert fd.parse_link("") == (None, None)
    assert fd.parse_link(None) == (None, None)


def test_load_export(tmp_path):
    frames = [
        {"savedAt": 1, "title": "A", "creator": "C1", "category": "Bar chart",
         "link": "https://www.youtube.com/watch?v=v1&t=10s", "duration": 100,
         "palette": ["#112233"], "shares": [1.0], "image": png_data_url(4, 2)},
        {"savedAt": 2, "title": "B", "creator": "", "category": "",
         "link": "https://youtu.be/v2?t=5", "palette": [], "shares": [], "image": png_data_url(4, 2)},
        {"savedAt": 3, "title": "C", "category": "Talking head", "link": "",
         "image": png_data_url(4, 2)},
    ]
    p = tmp_path / "export.json"
    p.write_text(json.dumps(frames))
    df = fd.load_export(p)
    assert len(df) == 3
    assert list(df["category"]) == ["Bar chart", "Uncategorized", "Talking head"]
    assert list(df["video_id"][:2]) == ["v1", "v2"]
    assert df["seconds"][0] == 10
    assert df["duration"][0] == 100
    assert math.isnan(df["duration"][1])
    assert df["palette"][2] == []
    for col in ["savedAt", "title", "creator", "category", "link", "video_id",
                "seconds", "duration", "palette", "shares", "image"]:
        assert col in df.columns


def test_decode_image():
    img = fd.decode_image(png_data_url(4, 2))
    assert img.size == (4, 2)
    assert img.mode == "RGB"
