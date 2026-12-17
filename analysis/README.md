# FrameRef analysis

A notebook that answers two questions about your saved frames:

1. **Similar frames:** a simple baseline (colours, brightness, contrast, edges) against CLIP, an image model, scored with your own categories as the answer key.
2. **Editing patterns:** where in a video each category appears, which channels use which categories, how frames spread across videos.

## Setup (once)

You need [uv](https://docs.astral.sh/uv/). From this folder:

```
uv sync
```

The first time, this downloads about 2 GB of libraries. The CLIP model (about 600 MB) downloads on the notebook's first run.

## Run

1. In the FrameRef library (browser), click **Export all**. Put the `.json` file in `analysis/data/`. If there are several, the newest is used.
2. Optional, to fill in video lengths for frames saved before lengths were recorded:
   ```
   uv run python fetch_durations.py data/<your export>.json
   ```
   This reads only public video metadata from YouTube, once per video.
3. Open the notebook:
   ```
   uv run jupyter lab frameref_analysis.ipynb
   ```
   Then choose **Run → Run All Cells**.

No export yet? `uv run python make_sample_export.py` writes a made-up one to try the notebook with.

## Files

- `frameref_analysis.ipynb`: the analysis.
- `frameref_data.py`: all calculations (loading, features, similarity, scores), tested in `tests/`.
- `fetch_durations.py`: video length lookup into `data/durations.csv`.
- `data/` and `cache/` are kept out of git: they hold your library and cached embeddings.

Tests: `uv run pytest -q`
