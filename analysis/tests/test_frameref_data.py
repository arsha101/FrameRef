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


# ---- Task 2: features, similarity, scores ----
import numpy as np


def test_baseline_features_fixed_length_and_finite_without_palette():
    img = Image.new("RGB", (64, 36), (10, 200, 50))
    a = fd.baseline_features(img, [], [])
    b = fd.baseline_features(img, ["#ff0000", "#00ff00"], [0.7, 0.3])
    assert a.shape == (68,) and b.shape == (68,)
    assert np.isfinite(a).all() and np.isfinite(b).all()
    assert abs(b[:64].sum() - 1) < 1e-9


def test_baseline_features_ignore_bad_hex():
    img = Image.new("RGB", (8, 8))
    assert np.isfinite(fd.baseline_features(img, ["#abc", "nope"], [0.5, 0.5])).all()


def test_standardize_constant_column_becomes_zero():
    X = fd.standardize([[1, 5], [3, 5]])
    assert X[:, 1].tolist() == [0, 0]
    assert X[:, 0].tolist() == [-1, 1]


def test_cosine_neighbors_finds_the_twin_and_skips_self():
    X = [[1, 0], [0.99, 0.01], [0, 1], [0.01, 0.99]]
    nb = fd.cosine_neighbors(X, 1)
    assert nb[:, 0].tolist() == [1, 0, 3, 2]


def test_cosine_neighbors_k_capped():
    assert fd.cosine_neighbors([[1, 0], [0, 1]], 5).shape == (2, 1)


def test_precision_at_k_skips_single_item_categories():
    labels = ["a", "a", "b", "b", "c"]
    nb = np.array([[1], [0], [3], [2], [0]])
    assert fd.precision_at_k(nb, labels, 1) == (1.0, 4)


def test_chance_precision():
    # a: 2 items -> 1/4 each, b: 2 items -> 1/4 each, c skipped
    assert abs(fd.chance_precision(["a", "a", "b", "b", "c"]) - 0.25) < 1e-9


def test_position_in_video():
    assert fd.position_in_video(30, 120) == 0.25
    assert math.isnan(fd.position_in_video(30, float("nan")))
    assert math.isnan(fd.position_in_video(30, 0))
    assert fd.position_in_video(200, 120) == 1.0
