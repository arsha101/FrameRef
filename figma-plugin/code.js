async function makeLinksClickable() {
  const roots = figma.currentPage.selection.length
    ? figma.currentPage.selection
    : [figma.currentPage];
  const texts = [];
  roots.forEach((n) => {
    if (n.type === "TEXT") texts.push(n);
    else if ("findAll" in n) n.findAll((x) => x.type === "TEXT").forEach((t) => texts.push(t));
  });

  let count = 0;
  for (const t of texts) {
    const urls = [...t.characters.matchAll(/https?:\/\/[^\s]+/g)];
    if (!urls.length) continue;
    try {
      const fonts = t.getRangeAllFontNames(0, t.characters.length);
      for (const f of fonts) await figma.loadFontAsync(f);
      for (const m of urls) {
        t.setRangeHyperlink(m.index, m.index + m[0].length, { type: "URL", value: m[0] });
      }
      count++;
    } catch (e) {}
  }
  figma.closePlugin(count + " links made clickable");
}

const OLD_MAP_NAME = "frameref map";

const CATEGORY_ORDER = [
  "Heading / Chapter cards",
  "Two elements",
  "Three elements",
  "Multiple elements",
  "Map animations",
  "Graph animations",
  "Text highlight animations",
  "Text behind / beside narrator",
  "Bar chart",
  "Pie chart",
  "Talking head",
  "Other"
];

const WHITE = { r: 1, g: 1, b: 1 };
const GREY = { r: 0.65, g: 0.65, b: 0.7 };

const pending = [];

const CARD_W = 320;
const CARD_INFO_H = 170;
const CARD_GAP = 28;
const HUB_R = 120;
const CAT_R = 95;
const CLUSTER_GAP = 120;
const MAP_PAD = 200;

// Positions only, no Figma API, so it can be tested in Node.
// groups: [{ name, items: [{ aspect }] }] in display order.
function layoutMap(groups) {
  const n = Math.max(1, groups.length);

  const clusters = groups.map((g) => {
    const k = g.items.length;
    const cols = Math.max(1, Math.ceil(Math.sqrt(k)));
    const cards = [];
    let y = 0;
    let w = 0;
    for (let start = 0; start < k; start += cols) {
      const row = g.items.slice(start, start + cols);
      let rowH = 0;
      row.forEach((it, c) => {
        const aspect = it.aspect > 0 ? it.aspect : 9 / 16;
        const h = Math.round(CARD_W * aspect) + CARD_INFO_H;
        cards.push({ x: c * (CARD_W + CARD_GAP), y: y, w: CARD_W, h: h });
        rowH = Math.max(rowH, h);
        w = Math.max(w, c * (CARD_W + CARD_GAP) + CARD_W);
      });
      y += rowH + CARD_GAP;
    }
    return { cards: cards, w: w, h: k ? y - CARD_GAP : 0 };
  });

  const box = (cx, cy, r) => ({ x: cx - r, y: cy - r, w: r * 2, h: r * 2 });
  const hit = (a, b) =>
    a.w > 0 && b.w > 0 && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const grow = (b, m) => ({ x: b.x - m, y: b.y - m, w: b.w + m * 2, h: b.h + m * 2 });

  const place = (R) =>
    groups.map((g, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const cl = clusters[i];
      const half = Math.abs(dx) * (cl.w / 2) + Math.abs(dy) * (cl.h / 2);
      const d = R + CAT_R + CLUSTER_GAP + half;
      return {
        name: g.name,
        cx: dx * R,
        cy: dy * R,
        box: { x: dx * d - cl.w / 2, y: dy * d - cl.h / 2, w: cl.w, h: cl.h }
      };
    });

  const clear = (placed) => {
    const shapes = [box(0, 0, HUB_R)];
    placed.forEach((p) => {
      shapes.push(box(p.cx, p.cy, CAT_R));
      shapes.push(p.box);
    });
    for (let i = 0; i < shapes.length; i++) {
      for (let j = i + 1; j < shapes.length; j++) {
        if (hit(grow(shapes[i], CARD_GAP), shapes[j])) return false;
      }
    }
    return true;
  };

  let R = HUB_R + CAT_R + 200;
  let placed = place(R);
  for (let tries = 0; tries < 2000 && !clear(placed); tries++) {
    R += 100;
    placed = place(R);
  }

  let minX = -HUB_R;
  let minY = -HUB_R;
  let maxX = HUB_R;
  let maxY = HUB_R;
  placed.forEach((p) => {
    minX = Math.min(minX, p.cx - CAT_R, p.box.x);
    minY = Math.min(minY, p.cy - CAT_R, p.box.y);
    maxX = Math.max(maxX, p.cx + CAT_R, p.box.x + p.box.w);
    maxY = Math.max(maxY, p.cy + CAT_R, p.box.y + p.box.h);
  });
  const ox = MAP_PAD - minX;
  const oy = MAP_PAD - minY;

  return {
    width: Math.ceil(maxX - minX + MAP_PAD * 2),
    height: Math.ceil(maxY - minY + MAP_PAD * 2),
    hub: { x: ox, y: oy, r: HUB_R },
    cats: placed.map((p, i) => ({
      name: p.name,
      x: p.cx + ox,
      y: p.cy + oy,
      r: CAT_R,
      cards: clusters[i].cards.map((c) => ({ x: p.box.x + ox + c.x, y: p.box.y + oy + c.y, w: c.w, h: c.h }))
    }))
  };
}

function hexToRgb(hex) {
  return {
    r: parseInt(hex.slice(1, 3), 16) / 255,
    g: parseInt(hex.slice(3, 5), 16) / 255,
    b: parseInt(hex.slice(5, 7), 16) / 255
  };
}

function baseName(name) {
  return name.replace(/\s*\(\d+\)\s*$/, "").trim().toLowerCase();
}

function pageSections() {
  return figma.currentPage.children.filter((n) => n.type === "SECTION");
}

function categoryRank(name) {
  if (name === "Uncategorized") return 1000;
  const i = CATEGORY_ORDER.indexOf(name);
  return i === -1 ? 500 : i;
}

function shorten(t, n) {
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
}

function plural(n) {
  return n + (n === 1 ? " frame" : " frames");
}

function addCurve(parent, x1, y1, x2, y2, hex, weight, opacity) {
  const v = figma.createVector();
  const minX = Math.min(x1, x2);
  const minY = Math.min(y1, y2);
  const dx = (x2 - x1) / 2;
  const d =
    "M " + (x1 - minX) + " " + (y1 - minY) +
    " C " + (x1 + dx - minX) + " " + (y1 - minY) +
    " " + (x2 - dx - minX) + " " + (y2 - minY) +
    " " + (x2 - minX) + " " + (y2 - minY);
  v.vectorPaths = [{ windingRule: "NONE", data: d }];
  v.fills = [];
  v.strokes = [{ type: "SOLID", color: hexToRgb(hex), opacity: opacity }];
  v.strokeWeight = weight;
  v.name = "line";
  parent.appendChild(v);
  v.x = minX;
  v.y = minY;
}

function addText(parent, str, size, color, x, y, w) {
  const t = figma.createText();
  t.fontName = { family: "Inter", style: "Regular" };
  t.fontSize = size;
  t.fills = [{ type: "SOLID", color: color }];
  t.characters = str;
  if (w) {
    t.textAutoResize = "HEIGHT";
    t.resize(w, size + 4);
  }
  parent.appendChild(t);
  t.x = x;
  t.y = y;
  return t;
}

function addStrip(parent, x, y, w, palette, shares, h) {
  let sx = 0;
  palette.forEach((hex, i) => {
    const wi = i === palette.length - 1 ? w - sx : Math.round(shares[i] * w);
    const r = figma.createRectangle();
    r.name = hex;
    r.resize(Math.max(1, wi), h);
    r.fills = [{ type: "SOLID", color: hexToRgb(hex) }];
    parent.appendChild(r);
    r.x = x + sx;
    r.y = y;
    sx += wi;
  });
}

function readPalette(f) {
  const chips = f.children
    .filter((c) => c.type === "RECTANGLE" && /^#[0-9a-fA-F]{6}$/.test(c.name))
    .sort((a, b) => a.x - b.x);
  const pcts = f.children
    .filter((c) => c.type === "TEXT" && /^\d+%$/.test(c.characters))
    .sort((a, b) => a.x - b.x);
  const palette = chips.map((c) => c.name);
  const shares =
    pcts.length === chips.length
      ? pcts.map((t) => parseInt(t.characters, 10) / 100)
      : chips.map(() => 1 / Math.max(1, chips.length));
  return { palette: palette, shares: shares };
}

function readNote(f) {
  const t = f.children.find(
    (c) =>
      c.type === "TEXT" &&
      !/^https?:\/\//.test(c.characters) &&
      !/^#[0-9a-fA-F]{6}$/.test(c.characters) &&
      !/^\d+%$/.test(c.characters)
  );
  return t ? t.characters.trim() : "";
}

function normalizeItem(it) {
  const rawPal = Array.isArray(it.palette) ? it.palette : [];
  const rawShares = Array.isArray(it.shares) && it.shares.length === rawPal.length ? it.shares : null;
  const keep = rawPal.map((hex) => typeof hex === "string" && /^#[0-9a-f]{6}$/i.test(hex));
  const palette = rawPal.filter((_, i) => keep[i]);
  const shares = rawShares
    ? rawShares.filter((_, i) => keep[i]).map((v) => (v > 0 ? v : 0))
    : palette.map(() => 1 / Math.max(1, palette.length));
  const sum = shares.reduce((s, v) => s + v, 0);
  return {
    category: (it.category || "").trim() || "Uncategorized",
    title: it.title || "Untitled",
    creator: (it.creator || "").trim(),
    link: it.link || "",
    note: it.note || "",
    palette: palette,
    shares: sum > 0 ? shares.map((v) => v / sum) : shares,
    hash: it.hash,
    small: it.small === true,
    aspect: it.aspect > 0 ? it.aspect : 9 / 16
  };
}

// Cards show images ~320 px wide; storing them at 640 keeps them sharp and makes Figma much faster
// to show a category again.
const IMAGE_MAX_W = 640;

function shrinkSize(w, h) {
  if (!(w > IMAGE_MAX_W)) return null;
  return { width: IMAGE_MAX_W, height: Math.max(1, Math.round((h * IMAGE_MAX_W) / w)) };
}

// resizer(bytes, { width, height }) -> Promise<bytes>, done by the plugin's (hidden) UI with a canvas.
// Returns how many images were replaced. A failed shrink keeps the original image.
async function shrinkImages(items, resizer) {
  if (!resizer) return 0;
  let changed = 0;
  for (const it of items) {
    if (it.small) continue;
    try {
      const img = figma.getImageByHash(it.hash);
      if (!img) continue;
      const size = await img.getSizeAsync();
      const target = shrinkSize(size.width, size.height);
      if (target) {
        const out = await resizer(await img.getBytesAsync(), target);
        it.hash = figma.createImage(out).hash;
        changed++;
      }
      it.small = true;
    } catch (e) {}
  }
  return changed;
}

// Frames from the old row layout (one section per category).
// Returns the items, the frames they came from and the sections holding them.
function collectLegacy() {
  const out = [];
  const nodes = [];
  const sections = [];
  pageSections().forEach((s) => {
    if (baseName(s.name) === OLD_MAP_NAME) return;
    const name = s.name.replace(/\s*\(\d+\)\s*$/, "").trim() || "Uncategorized";
    if (name.toLowerCase().indexOf("art direction") === 0) return;
    s.children.filter((c) => c.type === "FRAME").forEach((f) => {
      const rect = f.children.find(
        (c) => c.type === "RECTANGLE" && Array.isArray(c.fills) && c.fills[0] && c.fills[0].type === "IMAGE"
      );
      if (!rect) return;
      const linkNode = f.children.find(
        (c) => c.type === "TEXT" && /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(c.characters || "")
      );
      // Only frames the old FrameRef plugin made: it tagged them, or they carry a YouTube link.
      const tagged = !!(f.getPluginData("field") || f.getPluginData("creator"));
      if (!tagged && !linkNode) return;
      if (f.getPluginData("field") === "Art direction") return;
      nodes.push(f);
      if (sections.indexOf(s) === -1) sections.push(s);
      const pal = readPalette(f);
      out.push({
        category: name,
        title: f.name,
        creator: f.getPluginData("creator"),
        link: linkNode ? linkNode.characters.trim() : "",
        note: readNote(f),
        palette: pal.palette,
        shares: pal.shares,
        hash: rect.fills[0].imageHash,
        aspect: rect.width > 0 ? rect.height / rect.width : 9 / 16,
        sy: s.y,
        x: f.x,
        y: f.y
      });
    });
  });
  out.sort((a, b) => a.sy - b.sy || a.y - b.y || a.x - b.x);
  return { items: out, nodes: nodes, sections: sections };
}

const MAP_BG = "#171719";
const CARD_BG = "#222327";
const LINK_BLUE = "#8794ff";
const CAT_COLORS = [
  "#e4572e", "#8794ff", "#2f9e8f", "#d4a017", "#b5499b", "#5c9e3a",
  "#e07a5f", "#3fa7d6", "#c2410c", "#9b7ede", "#0e9f6e", "#d94f70"
];

function videoMoment(link) {
  const s = link || "";
  const id =
    (s.match(/[?&]v=([^&#]+)/) || [])[1] ||
    (s.match(/youtu\.be\/([^?&#/]+)/) || [])[1] ||
    "";
  const t = parseInt((s.match(/[?&]t=(\d+)/) || [])[1] || "0", 10) || 0;
  return { id: id, seconds: t };
}

function watchUrl(link) {
  const m = videoMoment(link);
  if (!m.id) return link || "";
  return "https://www.youtube.com/watch?v=" + m.id + "&t=" + m.seconds + "s";
}

function mmss(seconds) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function itemKey(it) {
  const m = videoMoment(it.link);
  return m.id ? m.id + "@" + m.seconds : it.hash;
}

function collectExisting() {
  const page = figma.currentPage;
  const mapFrames = page.children.filter(
    (n) => n.type === "FRAME" && n.getPluginData("frameref-canvas") === "1"
  );
  const oldScreens = page.children.filter(
    (n) => n.type === "FRAME" && n.getPluginData("frameref-map") === "1"
  );
  const items = [];
  const read = (n) => {
    try {
      items.push(JSON.parse(n.getPluginData("frameref-item")));
    } catch (e) {}
  };
  mapFrames.forEach((f) =>
    f.findAll((n) => n.type === "FRAME" && !!n.getPluginData("frameref-item")).forEach(read)
  );
  oldScreens
    .filter((n) => n.getPluginData("frameref-item"))
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .forEach(read);
  return { mapFrames: mapFrames, oldScreens: oldScreens, items: items };
}

function mergeItems(existing, legacy, incoming) {
  const at = new Map();
  const all = [];
  const stats = { added: 0, skipped: 0, updated: 0, absorbed: 0, artSkipped: 0 };
  const sameText = (a, b) =>
    a.category === b.category && a.note === b.note && a.title === b.title && a.creator === b.creator;

  const push = (raw, kind) => {
    const it = normalizeItem(raw);
    if (it.category.toLowerCase().indexOf("art direction / ") === 0) {
      if (kind === "new") stats.artSkipped++;
      return;
    }
    if (!it.hash) return;
    const key = itemKey(it);
    if (at.has(key)) {
      if (kind !== "new") return;
      // A re-exported frame: the library's category, note, title and channel win.
      const i = at.get(key);
      if (sameText(all[i], it)) stats.skipped++;
      else {
        all[i] = it;
        stats.updated++;
      }
      return;
    }
    at.set(key, all.length);
    all.push(it);
    if (kind === "new") stats.added++;
    if (kind === "legacy") stats.absorbed++;
  };

  existing.forEach((it) => push(it, "existing"));
  legacy.forEach((it) => push(it, "legacy"));
  incoming.forEach((it) => push(it, "new"));
  return Object.assign({ all: all }, stats);
}

function groupItems(all) {
  const map = {};
  all.forEach((it) => {
    (map[it.category] = map[it.category] || []).push(it);
  });
  return Object.keys(map)
    .sort((a, b) => categoryRank(a) - categoryRank(b) || a.localeCompare(b))
    .map((name) => ({ name: name, items: map[name] }));
}

function addCircle(parent, cx, cy, r, title, sub, hex, filled) {
  const e = figma.createEllipse();
  e.name = title;
  e.resize(r * 2, r * 2);
  e.fills = [{ type: "SOLID", color: hexToRgb(filled ? hex : "#1f2026") }];
  e.strokes = [{ type: "SOLID", color: hexToRgb(hex) }];
  e.strokeWeight = 3;
  parent.appendChild(e);
  e.x = cx - r;
  e.y = cy - r;
  const w = r * 2 - 30;
  const t = addText(parent, shorten(title, 40), 20, WHITE, cx - w / 2, cy - 26, w);
  t.textAlignHorizontal = "CENTER";
  const s = addText(parent, sub, 14, filled ? WHITE : GREY, cx - w / 2, cy - 26 + t.height + 6, w);
  s.textAlignHorizontal = "CENTER";
}

async function addCard(parent, it, rect) {
  const f = figma.createFrame();
  f.name = [it.title, it.creator, it.category, it.note].filter(Boolean).join(" · ");
  f.resize(rect.w, rect.h);
  f.cornerRadius = 8;
  f.fills = [{ type: "SOLID", color: hexToRgb(CARD_BG) }];
  f.clipsContent = true;
  f.setPluginData("frameref-item", JSON.stringify(it));
  parent.appendChild(f);
  f.x = rect.x;
  f.y = rect.y;

  const w = rect.w;
  const imgH = Math.round(w * (it.aspect > 0 ? it.aspect : 9 / 16));
  const img = figma.createRectangle();
  img.name = "image";
  img.resize(w, imgH);
  img.fills = [{ type: "IMAGE", imageHash: it.hash, scaleMode: "FILL" }];
  f.appendChild(img);
  img.x = 0;
  img.y = 0;

  const pad = 12;
  const inner = w - pad * 2;
  let y = imgH + 10;
  if (it.palette.length) {
    // Equal boxes, whatever the share; the share is written under each box.
    const gap = 4;
    const bw = (inner - gap * (it.palette.length - 1)) / it.palette.length;
    it.palette.forEach((hex, i) => {
      const bx = pad + i * (bw + gap);
      const box = figma.createRectangle();
      box.name = hex;
      box.resize(bw, 20);
      box.cornerRadius = 2;
      box.fills = [{ type: "SOLID", color: hexToRgb(hex) }];
      f.appendChild(box);
      box.x = bx;
      box.y = y;
      addText(f, hex.toUpperCase(), 10, WHITE, bx, y + 26);
      addText(f, Math.round(it.shares[i] * 100) + "%", 10, GREY, bx, y + 40);
    });
  }
  y += 60;
  addText(f, shorten(it.title, 44), 14, WHITE, pad, y);
  y += 22;
  if (it.creator) addText(f, shorten(it.creator, 48), 12, GREY, pad, y);
  y += 22;
  const m = videoMoment(it.link);
  if (m.id) {
    const url = watchUrl(it.link);
    const label = "Open at " + mmss(m.seconds) + " ↗";
    const lt = addText(f, label, 13, hexToRgb(LINK_BLUE), pad, y);
    try {
      lt.setRangeHyperlink(0, label.length, { type: "URL", value: url });
    } catch (e) {}
  }
  y += 22;
  if (it.note) addText(f, shorten(it.note, 50), 12, WHITE, pad, y);
}

// Like addCurve, but bends along whichever axis the line mostly travels.
function addLink(parent, x1, y1, x2, y2, hex, weight, opacity) {
  if (Math.abs(x2 - x1) >= Math.abs(y2 - y1)) {
    addCurve(parent, x1, y1, x2, y2, hex, weight, opacity);
    return;
  }
  const v = figma.createVector();
  const minX = Math.min(x1, x2);
  const minY = Math.min(y1, y2);
  const dy = (y2 - y1) / 2;
  const d =
    "M " + (x1 - minX) + " " + (y1 - minY) +
    " C " + (x1 - minX) + " " + (y1 + dy - minY) +
    " " + (x2 - minX) + " " + (y2 - dy - minY) +
    " " + (x2 - minX) + " " + (y2 - minY);
  v.vectorPaths = [{ windingRule: "NONE", data: d }];
  v.fills = [];
  v.strokes = [{ type: "SOLID", color: hexToRgb(hex), opacity: opacity }];
  v.strokeWeight = weight;
  v.name = "line";
  parent.appendChild(v);
  v.x = minX;
  v.y = minY;
}

function mapOrigin(existing, legacySections) {
  if (existing.mapFrames.length) return { x: existing.mapFrames[0].x, y: existing.mapFrames[0].y };
  const home = existing.oldScreens.find((n) => n.name === "Map / Home");
  if (home) return { x: home.x, y: home.y };
  if (legacySections.length) {
    return {
      x: Math.min(...legacySections.map((s) => s.x)),
      y: Math.min(...legacySections.map((s) => s.y))
    };
  }
  return { x: Math.round(figma.viewport.center.x), y: Math.round(figma.viewport.center.y) };
}

async function buildCanvasMap(incoming, force, resizer) {
  await figma.loadFontAsync({ family: "Inter", style: "Regular" });

  const existing = collectExisting();
  const legacy = collectLegacy();
  const m = mergeItems(existing.items, legacy.items, incoming);
  const stats = { added: m.added, skipped: m.skipped, updated: m.updated, absorbed: m.absorbed, artSkipped: m.artSkipped };

  if (!m.all.length) return Object.assign({ frames: 0, categories: 0, node: null, rebuilt: false }, stats);
  const shrunk = await shrinkImages(m.all, resizer);
  const needed =
    force || m.added > 0 || m.updated > 0 || m.absorbed > 0 || shrunk > 0 ||
    existing.oldScreens.length > 0 || existing.mapFrames.length === 0;
  if (!needed) return Object.assign({ frames: m.all.length, categories: 0, node: null, rebuilt: false }, stats);

  const groups = groupItems(m.all);
  const L = layoutMap(groups);
  const origin = mapOrigin(existing, legacy.sections);
  const hiddenBefore = existing.mapFrames.length
    ? categoryState(existing.mapFrames[0]).filter((s) => !s.on).map((s) => s.name)
    : [];

  const map = figma.createFrame();
  try {
    map.name = "FrameRef map";
    map.resize(L.width, L.height);
    map.fills = [{ type: "SOLID", color: hexToRgb(MAP_BG) }];
    map.clipsContent = false;
    map.setPluginData("frameref-canvas", "1");
    figma.currentPage.appendChild(map);
    map.x = origin.x;
    map.y = origin.y;

    addText(map, "FrameRef map", 48, WHITE, 80, 60);
    addText(map, plural(m.all.length) + " in " + groups.length + (groups.length === 1 ? " category" : " categories") +
      ". Ctrl+F finds a frame by title, channel, category or note.", 20, GREY, 80, 124);

    // Draws into map and wraps what was drawn in one group.
    const groupOf = async (draw) => {
      const before = map.children.length;
      await draw();
      return figma.group(map.children.slice(before), map);
    };

    L.cats.forEach((c, i) => addLink(map, L.hub.x, L.hub.y, c.x, c.y, CAT_COLORS[i % CAT_COLORS.length], 3, 0.9));

    // Per category: its lines and cards (hidden by the filter) ...
    for (let i = 0; i < L.cats.length; i++) {
      const c = L.cats[i];
      const hex = CAT_COLORS[i % CAT_COLORS.length];
      const g = await groupOf(async () => {
        c.cards.forEach((k) => addLink(map, c.x, c.y, k.x + k.w / 2, k.y + k.h / 2, hex, 1.5, 0.55));
        for (let j = 0; j < c.cards.length; j++) await addCard(map, groups[i].items[j], c.cards[j]);
      });
      g.name = "Frames: " + c.name;
      g.setPluginData("frameref-cat-frames", c.name);
    }

    // ... and its circle, which always stays visible and works as an on/off button.
    const hub = await groupOf(() =>
      addCircle(map, L.hub.x, L.hub.y, L.hub.r, "All frames", plural(m.all.length), "#8794ff", true)
    );
    hub.name = "All frames";
    hub.setPluginData("frameref-cat-all", "1");
    for (let i = 0; i < L.cats.length; i++) {
      const c = L.cats[i];
      const hex = CAT_COLORS[i % CAT_COLORS.length];
      const g = await groupOf(() => addCircle(map, c.x, c.y, c.r, c.name, plural(groups[i].items.length), hex, true));
      g.name = "Category: " + c.name;
      g.setPluginData("frameref-cat-button", c.name);
      g.setPluginData("frameref-color", hex);
    }
    map.children.forEach((n) => n.setPluginData("frameref-gen", "1"));
    setShown(map, groups.map((g) => g.name).filter((n) => hiddenBefore.indexOf(n) === -1));
  } catch (err) {
    map.remove();
    throw err;
  }

  // Anything the user added inside the old map (notes, stickies, shapes) moves to the new one.
  existing.mapFrames.forEach((old) => {
    old.children
      .filter((n) => !n.getPluginData("frameref-gen") && !n.getPluginData("frameref-item"))
      .forEach((n) => {
        const x = n.x;
        const y = n.y;
        map.appendChild(n);
        n.x = x;
        n.y = y;
      });
  });

  const removedIds = new Set(existing.mapFrames.concat(existing.oldScreens).map((n) => n.id));
  existing.mapFrames.forEach((n) => n.remove());
  existing.oldScreens.forEach((n) => n.remove());
  // Only the old FrameRef frames go; a section is removed only once it is empty,
  // so anything else the user put in it stays.
  legacy.nodes.forEach((n) => n.remove());
  legacy.sections.filter((s) => s.children.length === 0).forEach((s) => s.remove());
  pageSections()
    .filter((n) => baseName(n.name) === OLD_MAP_NAME)
    .forEach((n) => n.remove());
  // Drop only the old FrameRef prototype start; keep the user's other flows.
  try {
    const flows = figma.currentPage.flowStartingPoints || [];
    const kept = flows.filter((f) => !removedIds.has(f.nodeId));
    if (kept.length !== flows.length) await figma.currentPage.setFlowStartingPointsAsync(kept);
  } catch (e) {}

  return Object.assign({ frames: m.all.length, categories: groups.length, node: map, rebuilt: true }, stats);
}

// ---- Category filter ----

const OFF_FILL = "#1f2026";

function findMap() {
  return (
    figma.currentPage.children.find((n) => n.type === "FRAME" && n.getPluginData("frameref-canvas") === "1") || null
  );
}

function catNodes(map, kind) {
  return map.children.filter((n) => !!n.getPluginData("frameref-" + kind));
}

// [{ name, color, on, count }] in map order.
function categoryState(map) {
  const frames = catNodes(map, "cat-frames");
  return catNodes(map, "cat-button").map((b) => {
    const name = b.getPluginData("frameref-cat-button");
    const f = frames.find((x) => x.getPluginData("frameref-cat-frames") === name);
    return {
      name: name,
      color: b.getPluginData("frameref-color"),
      on: !!f && f.visible !== false,
      count: f ? f.findAll((n) => !!n.getPluginData("frameref-item")).length : 0
    };
  });
}

// Shows the frames of the named categories, hides the rest; circles stay, filled when on.
function setShown(map, names) {
  const on = new Set(names);
  catNodes(map, "cat-frames").forEach((f) => {
    f.visible = on.has(f.getPluginData("frameref-cat-frames"));
  });
  catNodes(map, "cat-button").forEach((b) => {
    const isOn = on.has(b.getPluginData("frameref-cat-button"));
    const e = b.children.find((c) => c.type === "ELLIPSE");
    if (e) e.fills = [{ type: "SOLID", color: hexToRgb(isOn ? b.getPluginData("frameref-color") : OFF_FILL) }];
  });
}

let filterOpen = false;

function postState(map) {
  if (filterOpen) figma.ui.postMessage({ type: "state", cats: categoryState(map) });
}

// Clicking a category circle on the canvas switches it on or off; the "All frames" circle shows everything.
function onSelectionChange() {
  const map = findMap();
  if (!map) return;
  const hits = [];
  let all = false;
  figma.currentPage.selection.forEach((n) => {
    for (let p = n; p && p !== map; p = p.parent) {
      if (p.getPluginData("frameref-cat-all")) {
        all = true;
        return;
      }
      const name = p.getPluginData("frameref-cat-button");
      if (name) {
        hits.push(name);
        return;
      }
    }
  });
  if (!hits.length && !all) return;
  const state = categoryState(map);
  const on = new Set(state.filter((s) => s.on).map((s) => s.name));
  if (all) state.forEach((s) => on.add(s.name));
  hits.forEach((h) => (on.has(h) ? on.delete(h) : on.add(h)));
  setShown(map, Array.from(on));
  figma.currentPage.selection = [];
  postState(map);
}

function filterPanelHtml() {
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
  body{margin:0;padding:12px;font:13px Inter,Arial,sans-serif;background:#1e1e1e;color:#fff}
  p{margin:0 0 10px;color:#aaa;font-size:12px;line-height:1.4}
  .top{display:flex;gap:6px;margin-bottom:10px}
  button{font:inherit;cursor:pointer;border-radius:8px}
  .top button{flex:1;padding:6px;background:#2c2c2c;color:#fff;border:1px solid #444}
  .cat{display:flex;align-items:center;gap:8px;width:100%;margin-bottom:6px;padding:8px 10px;
    background:#2c2c2c;color:#ccc;border:1px solid #444;text-align:left}
  .cat .dot{width:12px;height:12px;border-radius:50%;border:2px solid var(--c);flex:none}
  .cat.on{color:#fff;border-color:var(--c)}
  .cat.on .dot{background:var(--c)}
  .cat .n{margin-left:auto;color:#888}
</style></head><body>
<p>Click categories to show or hide their frames. Pick as many as you like. Clicking a circle on the map works too.</p>
<div class="top"><button id="all">All</button><button id="none">None</button></div>
<div id="list"></div>
<script>
  const send = (m) => parent.postMessage({ pluginMessage: m }, "*");
  document.getElementById("all").onclick = () => send({ type: "all" });
  document.getElementById("none").onclick = () => send({ type: "none" });
  onmessage = (e) => {
    const m = e.data.pluginMessage;
    if (!m || m.type !== "state") return;
    const list = document.getElementById("list");
    list.innerHTML = "";
    m.cats.forEach((c) => {
      const b = document.createElement("button");
      b.className = "cat" + (c.on ? " on" : "");
      b.style.setProperty("--c", c.color);
      b.setAttribute("aria-pressed", c.on);
      const dot = document.createElement("span"); dot.className = "dot";
      const name = document.createElement("span"); name.textContent = c.name;
      const n = document.createElement("span"); n.className = "n"; n.textContent = c.count;
      b.append(dot, name, n);
      b.onclick = () => send({ type: "toggle", name: c.name });
      list.appendChild(b);
    });
  };
</script></body></html>`;
}

function filterMessage(msg) {
  const map = findMap();
  if (!map) return;
  const state = categoryState(map);
  let on = state.filter((s) => s.on).map((s) => s.name);
  if (msg.type === "all") on = state.map((s) => s.name);
  else if (msg.type === "none") on = [];
  else if (msg.type === "toggle") {
    on = on.indexOf(msg.name) === -1 ? on.concat([msg.name]) : on.filter((n) => n !== msg.name);
  }
  setShown(map, on);
  postState(map);
}

function runFilter() {
  const map = findMap();
  if (!map || !catNodes(map, "cat-button").length) {
    figma.closePlugin("No filterable FrameRef map on this page. Run Rebuild map first.");
    return;
  }
  filterOpen = true;
  figma.showUI(filterPanelHtml(), { width: 300, height: 480, title: "Filter map" });
  figma.ui.onmessage = filterMessage;
  figma.on("selectionchange", onSelectionChange);
  postState(map);
}

function summary(r) {
  const parts = [];
  if (r.added) parts.push(r.added + " new");
  if (r.updated) parts.push(r.updated + " updated");
  if (r.skipped) parts.push(r.skipped + " already in the map");
  if (r.absorbed) parts.push(r.absorbed + " taken from old sections");
  if (r.artSkipped) parts.push(r.artSkipped + " art direction skipped");
  return parts.length ? parts.join(", ") + ". " : "";
}

function doneMessage(r) {
  return "Map updated. " + summary(r) + plural(r.frames) + " in " + r.categories +
    (r.categories === 1 ? " category." : " categories.");
}

// Asks the plugin UI (which has a canvas) to resize image bytes.
const shrinkWaiters = {};
let shrinkSeq = 0;

function uiResizer(bytes, size) {
  return new Promise((resolve, reject) => {
    const id = ++shrinkSeq;
    shrinkWaiters[id] = { resolve: resolve, reject: reject };
    figma.ui.postMessage({ type: "shrink", id: id, bytes: bytes, width: size.width, height: size.height });
    setTimeout(() => {
      if (!shrinkWaiters[id]) return;
      delete shrinkWaiters[id];
      reject(new Error("shrink timed out"));
    }, 20000);
  });
}

function onShrunk(msg) {
  const w = shrinkWaiters[msg.id];
  if (!w) return;
  delete shrinkWaiters[msg.id];
  if (msg.bytes) w.resolve(msg.bytes);
  else w.reject(new Error(msg.error || "shrink failed"));
}

async function runMapCommand() {
  try {
    figma.showUI(__html__, { visible: false });
    figma.ui.onmessage = handleMessage;
    const r = await buildCanvasMap([], true, uiResizer);
    if (!r.rebuilt) {
      figma.closePlugin("Nothing to build yet. Import frames first.");
      return;
    }
    figma.viewport.scrollAndZoomIntoView([r.node]);
    figma.closePlugin(doneMessage(r));
  } catch (err) {
    figma.closePlugin("Map failed: " + err.message);
  }
}

async function handleMessage(msg) {
  if (msg.type === "shrunk") {
    onShrunk(msg);
  } else if (msg.type === "frame") {
    try {
      if (msg.index === 0) pending.length = 0;
      const image = figma.createImage(msg.bytes);
      const size = await image.getSizeAsync();
      pending.push({
        category: msg.category || "Uncategorized",
        title: msg.title || "Untitled",
        creator: msg.creator || "",
        link: msg.link || "",
        note: msg.note || "",
        palette: msg.palette || [],
        shares: msg.shares || [],
        hash: image.hash,
        aspect: size.width > 0 ? size.height / size.width : 9 / 16
      });
    } catch (err) {
      figma.notify("Error: " + err.message, { error: true });
    }
    figma.ui.postMessage({ type: "ack" });
  } else if (msg.type === "finish") {
    try {
      const r = await buildCanvasMap(pending, false, uiResizer);
      if (r.rebuilt) {
        figma.viewport.scrollAndZoomIntoView([r.node]);
        figma.closePlugin(doneMessage(r));
      } else {
        figma.closePlugin("Nothing new. " + summary(r) + "The map is unchanged (" + plural(r.frames) + ").");
      }
    } catch (err) {
      figma.closePlugin("Map failed: " + err.message);
    }
  }
}

if (typeof figma !== "undefined") {
  if (figma.command === "links") {
    makeLinksClickable();
  } else if (figma.command === "map" || figma.command === "test") {
    runMapCommand();
  } else if (figma.command === "filter") {
    runFilter();
  } else if (figma.command === "fit") {
    figma.closePlugin("Fit sections was removed. Frames now go straight into the map. Use Rebuild map.");
  } else {
    figma.showUI(__html__, { width: 320, height: 220 });
    figma.ui.onmessage = handleMessage;
  }
}
