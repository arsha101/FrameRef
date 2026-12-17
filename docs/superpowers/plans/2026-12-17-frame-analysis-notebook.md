# Frame Analysis Notebook Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Python notebook that finds similar frames (simple features vs CLIP, measured) and analyzes editing patterns from a FrameRef library export.

**Architecture:** Tested helper module `analysis/frameref_data.py` does all calculations; `frameref_analysis.ipynb` only calls helpers and draws charts. `fetch_durations.py` fills video lengths. The extension records `duration` for new frames.

**Tech Stack:** Python 3.12 via uv; torch (CPU), transformers, pillow, numpy, pandas, scikit-learn, matplotlib, jupyter, yt-dlp, pytest.

**Spec:** `docs/superpowers/specs/2026-12-17-frame-analysis-notebook-design.md`

## Global Constraints

- Everything runs locally; the only network use is `yt-dlp` metadata lookups and the one-time model/library downloads.
- `analysis/data/` and `analysis/cache/` are git-ignored; no library images in git.
- CLIP model: `openai/clip-vit-base-patch32`, CPU.
- Precision@k for k = 1, 3, 5, leave-one-out, against the user's categories.
- Notebook must run top to bottom from a fresh clone given an export file in `analysis/data/`.
- Branch `frame-analysis`, cut from `figma-canvas-map`.

## Review Focus

- Export frames with links in either form (`youtu.be/ID?t=N`, `watch?v=ID&t=Ns`) or no link: parsed or left blank, never crash.
- Category with a single frame: excluded from precision@k (no same-category neighbour possible), counted and reported.
- Fewer than ~30 frames: t-SNE perplexity adapts (must be < n); charts state n.
- Frame without `duration` and missing from `durations.csv`: position is NaN and dropped from position charts, with the count shown.
- Frames with empty palette: baseline features still computed (zero colour histogram).

---

### Task 1: uv project and data loading helpers

**Files:**
- Create: `analysis/pyproject.toml`, `analysis/.python-version` (`3.12`), `analysis/README.md`, `analysis/frameref_data.py`, `analysis/tests/test_frameref_data.py`
- Modify: `.gitignore` (add `analysis/data/`, `analysis/cache/`, `analysis/.venv/`)

**Interfaces:**
- Produces: `parse_link(link: str) -> tuple[str | None, int | None]` (video id, seconds); `load_export(path) -> pandas.DataFrame` with columns `savedAt, title, creator, category, link, video_id, seconds, duration, palette, shares, image` (image = data URL string; `category` blank → `"Uncategorized"`); `decode_image(data_url) -> PIL.Image.Image` (RGB).

- [ ] **Step 1: Failing tests:** `parse_link` for `https://youtu.be/abc?t=61` → `("abc", 61)`, `https://www.youtube.com/watch?v=abc&t=61s` → `("abc", 61)`, `""` → `(None, None)`; `load_export` on a 3-frame JSON written in `tmp_path` (one blank category, one missing `duration`) → 3 rows, `"Uncategorized"`, duration NaN; `decode_image` of a 4×2 PNG data URL → size `(4, 2)`, mode `RGB`.
- [ ] **Step 2:** `uv run pytest -q` → fails (module missing).
- [ ] **Step 3:** Implement the three functions.
- [ ] **Step 4:** `uv run pytest -q` → all pass.
- [ ] **Step 5:** Commit `analysis: project setup and export loading`.

### Task 2: Baseline features, similarity and scores

**Files:** Modify `analysis/frameref_data.py`, `analysis/tests/test_frameref_data.py`

**Interfaces:**
- Produces: `baseline_features(img: Image, palette: list[str], shares: list[float]) -> np.ndarray` (fixed length: Lab-binned palette histogram 4×4×4 = 64, weighted by shares, + brightness, contrast, edge density, colourfulness → 68); `standardize(X) -> X'` (column z-score, zero-variance columns → 0); `cosine_neighbors(X, k) -> np.ndarray[n, k]` (indices, self excluded); `precision_at_k(neighbors, labels, k) -> (score: float, used: int)` excluding items whose label occurs once; `position_in_video(seconds, duration) -> float` in [0,1] or NaN.

- [ ] **Step 1: Failing tests:** feature length 68 and finite for empty palette; `cosine_neighbors` on 4 points where 0≈1 and 2≈3 → nearest of 0 is 1; `precision_at_k` with labels `[a,a,b,b,c]` and perfect neighbours → `(1.0, 4)`; `position_in_video(30, 120) == 0.25`, `(30, nan)` → NaN, `(200, 120)` → 1.0 (clipped).
- [ ] **Step 2:** run → fail. **Step 3:** implement. **Step 4:** run → pass.
- [ ] **Step 5:** Commit `analysis: baseline features and similarity scores`.

### Task 3: Video lengths

**Files:** Create `analysis/fetch_durations.py`, `analysis/tests/test_fetch_durations.py`; Modify `content.js` (save `duration: Math.floor(video.duration) || 0`), `library.js` (export and import carry `duration`).

**Interfaces:**
- Produces: `fetch_missing(video_ids: list[str], csv_path, lookup) -> dict[str, int]` where `lookup(video_id) -> int | None`; appends new rows to `durations.csv`, skips ids already present, skips `None`. CLI: `uv run python fetch_durations.py data/<export>.json` uses yt-dlp (`skip_download`, `quiet`) as `lookup`.
- Consumes: `load_export`, `parse_link` (Task 1).

- [ ] **Step 1: Failing tests** with a fake `lookup`: two ids, one already in the CSV → lookup called once; `None` result not written.
- [ ] **Step 2:** fail. **Step 3:** implement + extension edits. **Step 4:** pass; `node --check content.js library.js`.
- [ ] **Step 5:** Commit `Record video length; add duration lookup script`.

### Task 4: The notebook

**Files:** Create `analysis/frameref_analysis.ipynb`, `analysis/make_sample_export.py` (writes a synthetic 24-frame export with generated images to `data/sample_export.json` for smoke runs).

**Interfaces:** Consumes everything above. Notebook config cell: `EXPORT_PATH` (first `*.json` in `data/` by default), `DURATIONS_CSV = "data/durations.csv"`, `EXAMPLE_FRAMES = 3`.

- [ ] **Step 1:** Write the notebook sections from the spec (1 Load · 2 Baseline · 3 CLIP with embedding cache in `cache/clip_<savedAt>.npy` · 4 Similar frames grids, query + top-5 per method · 5 precision@k table/bar chart + t-SNE side by side, perplexity `min(30, max(2, (n-1)//3))` · 6 Editing patterns: position histogram per category, category × channel heatmap, frames per video · 7 Conclusions and limits, markdown with n stated).
- [ ] **Step 2:** `uv run python make_sample_export.py` then `uv run jupyter nbconvert --to notebook --execute frameref_analysis.ipynb --output /tmp/check.ipynb` → exits 0.
- [ ] **Step 3:** Commit `analysis: similar frames and editing patterns notebook` (notebook committed without outputs).
