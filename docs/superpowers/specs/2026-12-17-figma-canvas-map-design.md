# FrameRef: Figma canvas map — design

Date: 2026-12-17

## Intent

FrameRef is for video editors and designers. They save YouTube frames with a category while watching (browser extension), then go to **Figma** to look for references. Figma is the one place they browse; they will not open a browser page to search.

The current Figma output is a Present-mode click-through: one 1920×1080 screen per category **and one per frame**. With a few dozen frames it is already very wide; with hundreds it is unusable, and searching it is slow.

Goal: replace it with **one map on the Figma canvas**, styled after the reference video (category hubs with curved lines fanning out to the frames that use them), where every frame card carries its colors and a clickable link to the exact moment in the video.

## Goals

- One compact map on a single Figma page, browsed by pan/zoom.
- Look: dark canvas, a central "All frames" hub, category nodes around it, each category's frames clustered beyond it, joined by curves (as in the video).
- Each frame card shows: thumbnail, color strip, hex codes with %, video title, channel, a clickable "Open at m:ss" link, and the note if any.
- Searchable with Figma's own find (Ctrl+F): every card's text and layer name include title, channel, category and note.
- Importing new frames adds them to the existing map without losing what is there.

## Non-goals

- No browser map page, no Creators view, no techniques.
- No Present-mode navigation and no per-frame screens.
- No search UI inside the plugin (Figma's find covers it).

## Anti-goals (failure even if it "works")

- A map that keeps growing sideways the way the current one does.
- Losing frames that are already in the Figma file when switching to the new map.
- Cards without the link back to the video moment.

## Approaches considered

1. **Canvas map (chosen by the user).** One map frame on the canvas, browsed by zooming; Ctrl+F for search. Stays compact; no click-through.
2. Present-mode click-through, made smaller. Keeps the app-like feel but still needs a screen per frame and cannot be searched while presenting. Rejected.
3. Map in the browser. Better live search, but the user does not browse in the browser. Rejected.

## Design

### Figma plugin (`figma-plugin/`)

- **Map frame.** One top-level frame named `FrameRef map`, dark background (`#171719`), sized to its content, tagged with plugin data so the plugin can find it again. Rebuilt in place (same top-left) on every import/rebuild.
- **Hub.** Circle node in the center: "All frames · N".
- **Category nodes.** Circles on a ring around the hub, in the existing `CATEGORY_ORDER` (unknown categories after, "Uncategorized" last). Label: category name and frame count. Curves from hub to each category.
- **Frame clusters.** Each category's cards sit in a compact grid further out, in that category's direction, so big categories grow outward. Clusters must not overlap each other or the nodes. One curve from the category node to each card.
- **Frame card.** A frame (auto layout is fine) containing:
  - thumbnail at the frame's real aspect ratio (about 320 px wide),
  - color strip (widths by share) and hex codes with %,
  - video title, channel,
  - "Open at m:ss" text hyperlinked to the YouTube watch URL at that second,
  - note, if any.
  Layer name: `title · channel · category · note`. Full item data stored as plugin data on the card, so rebuilds don't need the original export.
- **Merging.** On import: collect items from the existing map cards, from the **old click-map screens** (their `frameref-item` plugin data) and from old category sections (existing `collectLegacy`), plus the new file; dedupe by link (fallback: image hash); redraw. After a successful build, remove old map screens and old sections, and clear the old prototype starting point.
- **Menu:** "Import frames", "Rebuild map", "Make links clickable" (kept; harmless).
- **Import UI (`ui.html`)**: unchanged flow; sends `creator` through (already does).

### Browser extension

- Delete `map.html`, `map.js`, `map.css` and the "Open map" button in `library.html`.
- Stop writing `technique` on saved frames (`content.js`, library import); drop it from the export.
- Library export: send the saved `creator` (channel) instead of an empty string.

## Calls made by Claude (user can override)

- Channel name is kept as plain text on each card (useful for Ctrl+F), with no creator view.
- Link opens at the exact second (the library's "seconds early" setting is not applied to Figma links).
- Lines: one curve per card. If that proves too heavy for very large categories, the builder may draw one curve per cluster instead.
- Card width ~320 px; ring/cluster spacing is left to the builder as long as nothing overlaps.
- Art-direction frames remain skipped by the plugin, as today.

## Left to the builder

Exact spacing, sizes, fonts (Inter, as now), colors within the existing dark palette, and the cluster-placement math.
