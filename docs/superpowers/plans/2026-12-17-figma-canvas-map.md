# Figma Canvas Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Figma Present-mode click-through (a screen per category and per frame) with one radial map on the canvas, and remove the unused browser map.

**Architecture:** `figma-plugin/code.js` gets a pure layout function (positions only, no Figma API) plus a drawing function that turns the layout into one `FrameRef map` frame. Items persist as plugin data on each card, so every import merges and redraws. Browser-side changes are deletions.

**Tech Stack:** Plain JavaScript; Figma Plugin API; Chrome MV3 extension; Node 24 for layout tests (no dependencies).

**Spec:** `docs/superpowers/specs/2026-12-17-figma-canvas-map-design.md`

## Global Constraints

- No build step, no npm dependencies: `code.js` stays a single plain script.
- Font: Inter Regular (already loaded by the plugin). Map background `#171719`.
- Category order: existing `CATEGORY_ORDER` in `code.js`; unknown categories after it alphabetically; "Uncategorized" last.
- Links open at the exact second (`https://www.youtube.com/watch?v=ID&t=Ns`); no lead seconds.
- Art-direction categories (prefix `art direction / `) stay skipped.
- Nothing already in the Figma file may be lost when switching over.

## Review Focus

- A category with 200+ frames: its cluster grows outward and does not overlap a neighbour's cluster.
- A single category, or a single frame: layout still valid (no NaN, no zero-size frame).
- Re-importing the same export twice: no duplicate cards (dedupe by link, then image hash).
- File that still has the old click-map screens and old sections: their items appear in the new map, then the old nodes are removed.
- Frame with no palette or no link: card still renders, just without that row.

---

### Task 1: Remove the browser map, techniques; export the channel

**Files:**
- Delete: `map.html`, `map.js`, `map.css`
- Modify: `library.html` (remove the `<a href="map.html" …>Open map</a>` line)
- Modify: `content.js` (drop `technique: ""` from the saved frame object)
- Modify: `library.js` (export: `creator: f.creator || ""`, drop `technique`; import: drop `technique`)
- Modify: `figma-plugin/ui.html` (stop sending `technique`; drop it from `sortByCategory`)

- [ ] **Step 1:** Make the edits above.
- [ ] **Step 2:** Verify: `rg -n "technique|map\.html" --glob "!docs/**"` returns nothing; `node --check content.js library.js` exits 0.
- [ ] **Step 3:** Commit `Remove browser map and techniques; export channel`.

### Task 2: Pure radial layout

**Files:**
- Modify: `figma-plugin/code.js` (add layout function; guard the bottom-of-file command dispatch with `if (typeof figma !== "undefined")`)
- Create: `figma-plugin/test/layout.test.js`

**Interfaces:**
- Produces: `layoutMap(groups)` where `groups` is `[{ name: string, items: [{ aspect: number }] }]` already in display order. Returns
  `{ width, height, hub: {x,y,r}, cats: [{ name, x, y, r, cards: [{x, y, w, h}] }] }`, all coordinates ≥ 0 inside `width × height`. Card `w` = `CARD_W` (320); `h` = card height including image (`w*aspect`) plus a fixed `CARD_INFO_H` for text rows.

- [ ] **Step 1: Write failing tests** in `layout.test.js`, loading `code.js` with `vm.runInNewContext` (no `figma` global), using `node:test` and `node:assert`:
  - `one category, one frame`: all numbers finite, `width>0`, `height>0`, one card.
  - `every item gets exactly one card`: groups sizes `[3, 0, 12, 1]` → card counts match.
  - `no overlaps`: groups sizes `[250, 40, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5]` → no two rectangles among all cards, category circles and hub intersect (allow 0 gap).
  - `inside bounds`: every rect within `[0,width]×[0,height]`.
  - `order kept`: `cats[i].name === groups[i].name`.
- [ ] **Step 2:** Run `node --test figma-plugin/test`; expect failures (`layoutMap is not defined`).
- [ ] **Step 3: Implement `layoutMap`.** Approach: hub at origin; categories on a ring at angles spread evenly; each cluster is a grid with `ceil(sqrt(n))` columns (min 1) placed outward along its category's angle, beyond the category circle. Grow the ring radius until no cluster bounding box overlaps another (simple loop, step 200 px), then translate everything so the min corner is `(PAD, PAD)`; `PAD = 200`.
- [ ] **Step 4:** `node --test figma-plugin/test` passes.
- [ ] **Step 5:** Commit `Add radial map layout with tests`.

### Task 3: Draw the canvas map and switch commands to it

**Files:**
- Modify: `figma-plugin/code.js` (replace `buildClickMap`, `fillDetail`, `thumbLayout`, screen/prototype code with `buildCanvasMap`; keep `addCurve`, `addText`, `addStrip`, `normalizeItem`, `collectLegacy`, `mergeItems`, `makeLinksClickable`)
- Modify: `figma-plugin/manifest.json` (fix indentation of `"menu"`; commands unchanged: import, map, links)

**Interfaces:**
- Consumes: `layoutMap(groups)` from Task 2.
- Produces: `buildCanvasMap(incoming: item[], force: boolean) -> { frames, categories, node, rebuilt, added, skipped, absorbed, artSkipped }`. Plugin-data keys: map frame `frameref-canvas = "1"`; each card `frameref-item = JSON(item)`.

- [ ] **Step 1:** `collectExisting()` reads items from cards inside the `frameref-canvas` frame **and** from old screens with `frameref-map = "1"` (their `frameref-item`). Merge order: existing → legacy sections → incoming (existing `mergeItems`).
- [ ] **Step 2:** Implement `buildCanvasMap`: group by category in display order → `layoutMap` → create `FrameRef map` frame (fill `#171719`, `clipsContent=false`) at the old map frame's position, else old Home screen's, else viewport center. Draw hub circle ("All frames", N frames), category circles (name, count), curves hub→category and category→each card (`addCurve`, category colour at 0.6 opacity), then cards.
- [ ] **Step 3:** Card = frame named `title · channel · category · note` containing: image rectangle (`FILL`, real aspect), `addStrip`, hex + % row, title, channel, `Open at m:ss` text with `setRangeHyperlink` to the watch URL, note if present. Store `frameref-item`.
- [ ] **Step 4:** After a successful draw: remove the previous map frame, all `frameref-map` screens, old `frameref map` sections and legacy sections whose items were absorbed; set `figma.currentPage.flowStartingPoints = []` inside try/catch. On error, remove the half-built frame and leave old nodes.
- [ ] **Step 5:** Point `runMapCommand` and the `finish` handler at `buildCanvasMap`; messages: `Map updated. <summary> N frames in K categories.` / `Nothing new …`. `scrollAndZoomIntoView([node])`.
- [ ] **Step 6:** Verify: `node --check figma-plugin/code.js` and `node --test figma-plugin/test` pass. Manual in Figma desktop: run **Rebuild map** on the user's file → one `FrameRef map` frame, old screens gone, a card's link opens YouTube at the right second; run **Import frames** with the same export twice → frame count unchanged.
- [ ] **Step 7:** Commit `Draw FrameRef map on the canvas instead of screens`.
