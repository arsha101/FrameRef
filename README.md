# FrameRef

Save frames from YouTube videos as visual references, browse them as a map in Figma, and analyse the collection with Python.

FrameRef is for video editors and designers who collect references. Every saved frame keeps its timestamp link, category, channel and main colours, so you can find it again and reopen the video at that exact moment.

```mermaid
flowchart LR
    A[YouTube video] -->|Alt+S| B[Chrome extension]
    B --> C[Library page]
    C -->|Export .json| D[Figma plugin<br/>category map]
    C -->|Export .json| E[Python notebook<br/>similarity and patterns]
```

## What it does

| Part | Purpose |
|---|---|
| **Chrome extension** | Captures the current frame, extracts up to 5 main colours, and stores the frame with its category and timestamp |
| **Figma plugin** | Draws the library as a radial map: categories around a centre, each with its frame cards. Filter by category and merge new exports into the same map |
| **Analysis notebook** | Compares two ways of finding similar frames, and charts where in videos each type of shot appears |

## The data science part

**Question 1: can a computer find frames that look alike?** Each frame is turned into numbers in two ways:

- **Baseline:** 68 hand-made features: a 64-bin colour histogram in Lab colour space, plus brightness, contrast, edge density and colourfulness.
- **CLIP:** a 512-number embedding from the pretrained `openai/clip-vit-base-patch32` model.

Similar frames are found with cosine similarity. The methods are scored with **precision@k** (k = 1, 3, 5): of a frame's k closest matches, the share that have the same category. Both are compared with the score random matching would get.

**Question 2: what editing patterns appear?** Where in a video each category is used (timestamp ÷ video length), which channels use which categories, and how frames are spread across videos.

**Colour extraction** uses k-means clustering in Lab colour space: shrink the frame, ignore black bars, group the pixels into 8 clusters, merge colours closer than 16 Lab units, and keep the 5 largest.

## Setup

### 1. Chrome extension

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder (the one containing `manifest.json`).
3. Refresh any YouTube tabs that were already open.

After changing or updating the code, click the reload icon on the FrameRef card and refresh YouTube.

| Shortcut on a YouTube video | Action |
|---|---|
| `Alt+S` | Save the frame, then pick a category |
| `Alt+L` | Copy the timestamp link |
| `Alt+O` | Open the library |

In the library, **Export all** downloads your frames as a `.json` file.

### 2. Figma plugin

1. In the Figma desktop app, open **Plugins → Development → Import plugin from manifest**.
2. Choose `figma-plugin/manifest.json`.
3. Run **Import frames** and choose your export.

| Command | What it does |
|---|---|
| Import frames | Adds an export to the map, skipping frames already there |
| Rebuild map | Redraws the map from its existing frames |
| Filter map | Shows or hides categories |
| Make links clickable | Turns links in text layers into real links |

### 3. Analysis notebook

You need [uv](https://docs.astral.sh/uv/). It installs Python 3.12 and the libraries for you.

```
cd analysis
uv sync
uv run python make_sample_export.py
uv run jupyter lab frameref_analysis.ipynb
```

Then choose **Run → Run All Cells**. The sample data is computer-drawn, so it only shows that the notebook works. To analyse your own library, put your export in `analysis/data/`. More detail is in [analysis/README.md](analysis/README.md).

## Project structure

```
manifest.json, background.js     Chrome extension setup
content.js                       Frame capture, colours and category picker on YouTube
library.html, .css, .js          Library page: browse, categorise, import and export
figma-plugin/                    Figma plugin and its tests
analysis/                        Notebook, Python helpers and their tests
docs/                            Design notes and build plans
```

## Tests

```
node --test figma-plugin/test/*.test.js
```
```
cd analysis
uv run pytest -q
```

## Limitations

- Categories are chosen by the person saving the frames, so they are subjective, and scores depend on them.
- Results describe the frames you chose to save, not YouTube in general.
- Frames from the same video tend to look alike, which can raise the similarity scores.
- Small libraries give unreliable scores. Aim for 20 or more frames, with several per category.

## Privacy and content

The library is stored in your browser, and the analysis runs on your computer. Your exports and images are kept out of this repository. Saved frames belong to their original creators, so use them as private reference and link to the source.

## Next steps

- A "similar frames" button in the Figma plugin, using whichever method scores better.
- Suggesting a category automatically.
- Searching frames by text with CLIP.

## Licence

© 2026 arsha101. Shared under [CC BY-ND 4.0](https://creativecommons.org/licenses/by-nd/4.0/). The full text is in [LICENSE](LICENSE).

- **You can** use FrameRef for anything, including paid work.
- **You can** share it, if you keep the copyright note, give credit and link to the licence.
- **You can't** share a changed version of it.

This covers FrameRef itself, not the frames you save with it or the separate libraries it uses.
