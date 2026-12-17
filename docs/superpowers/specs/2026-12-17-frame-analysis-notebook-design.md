# FrameRef: analysis notebook (similar frames + editing patterns) — design

Date: 2026-12-17

## Intent

FrameRef is meant to be a data science project, but so far it is mostly product work. The saved library (image, category, channel, video, timestamp, color palette per frame) is a dataset. This step adds a data science analysis on top of it, in a form that shows the work: one Python notebook.

Order agreed with the user: **notebook first**, then (separate, later spec) a "similar frames" button in Figma built on what the notebook proves.

## Goals

1. **Find similar frames.** Represent each frame as numbers two ways and compare them:
   - **Baseline:** hand-made features — FrameRef's palette (colors + shares), brightness, contrast/busyness (edge density), colorfulness.
   - **CLIP:** image embeddings from a pretrained CLIP model, run locally on CPU.
   - Show nearest neighbours for chosen frames side by side for both methods.
   - Measure which is better: using the user's categories as labels, leave-one-out **precision@k** (share of a frame's k nearest neighbours with the same category), for k = 1, 3, 5, per method; plus a 2-D map (t-SNE) of each method coloured by category.
2. **Analyze editing patterns.**
   - Where in a video each category appears: position = timestamp / video length; distribution per category.
   - Category × channel counts (who uses what).
   - Frames per video and per channel.
   - Each chart states the sample size; with small data the notebook says what can and cannot be concluded.
3. **Video length.** Needed for "position in video".
   - New frames: the extension saves `duration` (seconds) with each frame; the library export includes it.
   - Existing frames: a small script looks up each video's length once with `yt-dlp` (public metadata only) into `analysis/data/durations.csv`. Claude runs it only with the user's go-ahead.

## Non-goals

- No change to the Figma plugin in this step.
- No category-prediction model.
- No cloud services or paid APIs; everything runs locally (except the one-off `yt-dlp` length lookup).

## Anti-goals

- Conclusions the data can't support (e.g. "creators always…" from 5 frames).
- A notebook that only runs on this machine: it must run top to bottom from a fresh clone given an export file.
- Committing the user's library (images) to git.

## Approaches considered

1. **CLIP compared with a simple baseline — chosen by the user.** Classic data science framing (baseline vs strong model, measured). ~2 GB of libraries on first install; a few seconds per frame on CPU.
2. CLIP only. Same matching quality, but no comparison, so less of an analysis.
3. Simple features only. Light, but matches group by colour more than content.

## Design

- **Folder `analysis/`** (uv project):
  - `pyproject.toml` — Python 3.12 (torch wheels are reliable there), deps: `torch` (CPU), `transformers`, `pillow`, `numpy`, `pandas`, `scikit-learn`, `matplotlib`, `jupyter`, `yt-dlp`.
  - `frameref_analysis.ipynb` — the notebook, sections: 1 Load data · 2 Baseline features · 3 CLIP embeddings · 4 Similar frames (side by side) · 5 Which method is better (precision@k, t-SNE) · 6 Editing patterns · 7 Conclusions and limits.
  - `frameref_data.py` — small tested helpers the notebook imports: load export JSON → DataFrame, parse video id and seconds from a link, decode images, baseline features, precision@k, position-in-video.
  - `fetch_durations.py` — reads the export, looks up each unique video id with `yt-dlp` (no download, metadata only), writes `data/durations.csv` (`video_id,duration`). Skips ids already in the CSV.
  - `tests/` — pytest for the helpers.
  - `data/` and `cache/` git-ignored. The export file goes in `analysis/data/`; CLIP embeddings are cached in `cache/` keyed by frame `savedAt` so re-runs are fast.
  - `README.md` — how to run (export from library → put file in `data/` → `uv run jupyter lab`).
- **CLIP model:** `openai/clip-vit-base-patch32` via `transformers`, CPU, cosine similarity on normalised embeddings.
- **Baseline vector:** palette as a share-weighted Lab colour histogram plus the scalar features; standardised; cosine similarity.
- **Extension:** `content.js` adds `duration: Math.floor(video.duration)` to each saved frame; `library.js` export/import carry `duration`.

## Calls made by Claude (user can override)

- Python 3.12 via uv rather than the machine's 3.14 (library compatibility).
- CLIP ViT-B/32 (small, fast on CPU) rather than a larger model.
- Precision@k against the user's own categories as the quality measure.
- Work continues on a new branch `frame-analysis` cut from `figma-canvas-map`.

## Later (separate spec)

"Show similar frames" in Figma using the notebook's chosen method.
