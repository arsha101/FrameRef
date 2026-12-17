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

const SCREEN_W = 1920;
const MIN_SCREEN_H = 1080;
const SCREEN_GAP = 240;
const MAP_COLS = 4;
const TOP = 150;
const NODE_H = 56;
const NODE_GAP = 14;
const ROOT_X = 80;
const ROOT_W = 220;
const CAT_X = 420;
const CAT_W = 400;
const FRAMES_X = 980;
const FRAMES_W = 860;
const STRIP_H = 8;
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

function navReaction(id) {
  return {
    actions: [{ type: "NODE", destinationId: id, navigation: "NAVIGATE", transition: null, resetVideoPosition: false }],
    trigger: { type: "ON_CLICK" }
  };
}

function urlReaction(url) {
  return { actions: [{ type: "URL", url: url }], trigger: { type: "ON_CLICK" } };
}

async function addMapNode(parent, x, y, w, title, sub, selected, destId) {
  const f = figma.createFrame();
  f.name = title;
  f.resize(w, NODE_H);
  f.cornerRadius = 10;
  f.fills = [{ type: "SOLID", color: hexToRgb(selected ? "#2d3270" : "#25262b") }];
  f.strokes = [{ type: "SOLID", color: hexToRgb(selected ? "#8794ff" : "#3d3f4a") }];
  f.strokeWeight = selected ? 2 : 1;
  f.clipsContent = false;
  addText(f, shorten(title, 34), 16, WHITE, 16, 10, w - 32);
  addText(f, sub, 12, GREY, 16, 33, w - 32);
  parent.appendChild(f);
  f.x = x;
  f.y = y;
  if (destId) await f.setReactionsAsync([navReaction(destId)]);
  return f;
}

async function addButton(parent, x, y, w, label, reaction) {
  const f = figma.createFrame();
  f.name = "Button: " + label;
  f.resize(w, 52);
  f.cornerRadius = 10;
  f.fills = [{ type: "SOLID", color: hexToRgb("#2d3270") }];
  f.strokes = [{ type: "SOLID", color: hexToRgb("#8794ff") }];
  f.strokeWeight = 1.5;
  f.clipsContent = false;
  addText(f, label, 16, WHITE, 18, 15);
  parent.appendChild(f);
  f.x = x;
  f.y = y;
  try {
    await f.setReactionsAsync([reaction]);
  } catch (e) {}
  return f;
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
  const palette = Array.isArray(it.palette) ? it.palette : [];
  const shares =
    Array.isArray(it.shares) && it.shares.length === palette.length
      ? it.shares
      : palette.map(() => 1 / Math.max(1, palette.length));
  const sum = shares.reduce((s, v) => s + v, 0);
  return {
    category: (it.category || "").trim() || "Uncategorized",
    title: it.title || "Untitled",
    link: it.link || "",
    note: it.note || "",
    palette: palette,
    shares: sum > 0 ? shares.map((v) => v / sum) : shares,
    hash: it.hash,
    aspect: it.aspect > 0 ? it.aspect : 9 / 16
  };
}

function collectLegacy() {
  const out = [];
  pageSections().forEach((s) => {
    if (baseName(s.name) === OLD_MAP_NAME) return;
    const name = s.name.replace(/\s*\(\d+\)\s*$/, "").trim() || "Uncategorized";
    s.children.filter((c) => c.type === "FRAME").forEach((f) => {
      const rect = f.children.find(
        (c) => c.type === "RECTANGLE" && Array.isArray(c.fills) && c.fills[0] && c.fills[0].type === "IMAGE"
      );
      if (!rect) return;
      const linkNode = f.children.find((c) => c.type === "TEXT" && /^https?:\/\//.test(c.characters));
      const pal = readPalette(f);
      out.push({
        category: name,
        title: f.name,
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
  return out;
}

function collectExisting() {
  const screens = figma.currentPage.children.filter(
    (n) => n.type === "FRAME" && n.getPluginData("frameref-map") === "1"
  );
  const items = [];
  screens
    .filter((n) => n.getPluginData("frameref-item"))
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .forEach((n) => {
      try {
        items.push(JSON.parse(n.getPluginData("frameref-item")));
      } catch (e) {}
    });
  return { screens: screens, items: items };
}

function mergeItems(existing, legacy, incoming) {
  const seen = new Set();
  const all = [];
  const stats = { added: 0, skipped: 0, absorbed: 0, artSkipped: 0 };

  const push = (raw, kind) => {
    const it = normalizeItem(raw);
    if (it.category.toLowerCase().indexOf("art direction / ") === 0) {
      if (kind === "new") stats.artSkipped++;
      return;
    }
    if (!it.hash) return;
    const key = it.link || it.hash;
    if (seen.has(key)) {
      if (kind === "new") stats.skipped++;
      return;
    }
    seen.add(key);
    all.push(it);
    if (kind === "new") stats.added++;
    if (kind === "legacy") stats.absorbed++;
  };

  existing.forEach((it) => push(it, "existing"));
  legacy.forEach((it) => push(it, "legacy"));
  incoming.forEach((it) => push(it, "new"));
  return { all: all, added: stats.added, skipped: stats.skipped, absorbed: stats.absorbed, artSkipped: stats.artSkipped };
}

function thumbLayout(n) {
  const gap = 14;
  const availH = MIN_SCREEN_H - TOP - 90;
  const start = Math.max(1, Math.min(n, 4));
  let best = null;
  for (let c = start; c <= 60; c++) {
    const w = Math.min(280, Math.floor((FRAMES_W - (c - 1) * gap) / c));
    const h = Math.round((w * 9) / 16);
    const rows = Math.ceil(n / c);
    const cell = h + STRIP_H + 4 + gap;
    best = { cols: c, w: w, h: h, gap: gap, cell: cell };
    if (rows * cell - gap <= availH) break;
  }
  return best;
}

async function fillDetail(s, item, categoryName, backScreen, screenH) {
  const PX = 1240;
  const PW = 600;
  addText(s, "FrameRef map", 28, WHITE, ROOT_X, 60);

  const aspect = item.aspect > 0 ? item.aspect : 9 / 16;
  const maxH = screenH - 150 - 140;
  let w = 1100;
  let h = Math.round(w * aspect);
  if (h > maxH) {
    h = maxH;
    w = Math.round(h / aspect);
  }
  const img = figma.createRectangle();
  img.name = item.title;
  img.resize(w, h);
  img.cornerRadius = 6;
  img.fills = [{ type: "IMAGE", imageHash: item.hash, scaleMode: "FILL" }];
  s.appendChild(img);
  img.x = ROOT_X;
  img.y = 150;

  let y = 150;
  const title = addText(s, item.title, 24, WHITE, PX, y, PW);
  y += title.height + 8;
  addText(s, categoryName, 14, GREY, PX, y);
  y += 40;

  if (item.link) {
    addText(s, "Link", 12, GREY, PX, y);
    y += 20;
    const lt = addText(s, item.link, 16, hexToRgb("#8794ff"), PX, y, PW);
    try {
      lt.setRangeHyperlink(0, item.link.length, { type: "URL", value: item.link });
    } catch (e) {}
    y += lt.height + 16;
    await addButton(s, PX, y, 300, "Open video at this moment", urlReaction(item.link));
    y += 52 + 36;
  }

  if (item.note) {
    addText(s, "Note", 12, GREY, PX, y);
    y += 20;
    const nt = addText(s, item.note, 16, WHITE, PX, y, PW);
    y += nt.height + 28;
  }

  if (item.palette.length) {
    addText(s, "Colors", 12, GREY, PX, y);
    y += 22;
    const n = item.palette.length;
    const cw = Math.min(108, Math.floor((PW - 14 * (n - 1)) / n));
    item.palette.forEach((hex, i) => {
      const x = PX + i * (cw + 14);
      const chip = figma.createRectangle();
      chip.name = hex;
      chip.resize(cw, 64);
      chip.cornerRadius = 6;
      chip.fills = [{ type: "SOLID", color: hexToRgb(hex) }];
      s.appendChild(chip);
      chip.x = x;
      chip.y = y;
      addText(s, hex.toUpperCase(), 13, WHITE, x, y + 72);
      addText(s, Math.round(item.shares[i] * 100) + "%", 12, GREY, x, y + 92);
    });
  }

  await addButton(s, ROOT_X, screenH - 100, 300, "Back to " + shorten(categoryName, 22), navReaction(backScreen.id));
}

async function buildClickMap(incoming, force) {
  await figma.loadFontAsync({ family: "Inter", style: "Regular" });

  const existing = collectExisting();
  const legacy = collectLegacy();
  const m = mergeItems(existing.items, legacy, incoming);
  const stats = { added: m.added, skipped: m.skipped, absorbed: m.absorbed, artSkipped: m.artSkipped };

  if (!m.all.length) return Object.assign({ screens: 0, frames: 0, nodes: [], rebuilt: false }, stats);
  if (!force && m.added === 0 && m.absorbed === 0) {
    return Object.assign({ screens: 0, frames: m.all.length, nodes: [], rebuilt: false }, stats);
  }

  const map = {};
  m.all.forEach((it) => {
    (map[it.category] = map[it.category] || []).push(it);
  });
  const names = Object.keys(map).sort((a, b) => categoryRank(a) - categoryRank(b) || a.localeCompare(b));
  const total = m.all.length;
  const count = names.length + 1;
  const screenH = Math.max(MIN_SCREEN_H, TOP + names.length * (NODE_H + NODE_GAP) + 80);
  const rowH = screenH + SCREEN_GAP;
  const catRows = Math.ceil(count / MAP_COLS);
  const detRows = Math.ceil(total / MAP_COLS);

  let originX;
  let originY;
  const oldHome = existing.screens.find((n) => n.name === "Map / Home");
  if (oldHome) {
    originX = oldHome.x;
    originY = oldHome.y;
  } else {
    let left = null;
    let top = null;
    pageSections().forEach((s) => {
      if (baseName(s.name) === OLD_MAP_NAME) return;
      if (left === null || s.x < left) left = s.x;
      if (top === null || s.y < top) top = s.y;
    });
    originX = left !== null ? left : Math.round(figma.viewport.center.x);
    originY = top !== null ? top - (catRows + detRows) * rowH - 600 : Math.round(figma.viewport.center.y);
  }
  const detailY = originY + catRows * rowH + 200;

  const makeScreen = (name, x, y) => {
    const s = figma.createFrame();
    s.name = name;
    s.resize(SCREEN_W, screenH);
    s.fills = [{ type: "SOLID", color: hexToRgb("#171719") }];
    s.clipsContent = true;
    s.setPluginData("frameref-map", "1");
    figma.currentPage.appendChild(s);
    s.x = x;
    s.y = y;
    return s;
  };

  const screens = [];
  for (let i = 0; i < count; i++) {
    screens.push(
      makeScreen(
        i === 0 ? "Map / Home" : "Map / " + names[i - 1],
        originX + (i % MAP_COLS) * (SCREEN_W + SCREEN_GAP),
        originY + Math.floor(i / MAP_COLS) * rowH
      )
    );
  }

  const details = names.map(() => []);
  let d = 0;
  names.forEach((n, ci) => {
    map[n].forEach((it) => {
      const s = makeScreen(
        "Frame / " + shorten(it.title, 40) + " (" + n + ")",
        originX + (d % MAP_COLS) * (SCREEN_W + SCREEN_GAP),
        detailY + Math.floor(d / MAP_COLS) * rowH
      );
      s.setPluginData("frameref-item", JSON.stringify(it));
      details[ci].push(s);
      d++;
    });
  });

  const catMid = (i) => TOP + i * (NODE_H + NODE_GAP) + NODE_H / 2;
  const listMid = (catMid(0) + catMid(names.length - 1)) / 2;

  for (let k = 0; k < count; k++) {
    const s = screens[k];
    const sel = k - 1;
    const items = sel >= 0 ? map[names[sel]] : [];
    const layout = items.length ? thumbLayout(items.length) : null;

    names.forEach((n, i) => {
      const on = i === sel;
      addCurve(s, ROOT_X + ROOT_W, listMid, CAT_X, catMid(i), on ? "#8794ff" : "#4a4d63", on ? 2 : 1, on ? 1 : 0.8);
    });
    if (layout) {
      const lim = Math.min(items.length, 40);
      for (let j = 0; j < lim; j++) {
        const col = j % layout.cols;
        const row = Math.floor(j / layout.cols);
        const ty = TOP + row * layout.cell + layout.h / 2;
        addCurve(s, CAT_X + CAT_W, catMid(sel), FRAMES_X + col * (layout.w + layout.gap), ty, "#8794ff", 1, 0.5);
      }
    }

    addText(s, "FrameRef map", 28, WHITE, ROOT_X, 60);
    await addMapNode(s, ROOT_X, listMid - NODE_H / 2, ROOT_W, "All frames", plural(total), sel < 0, k === 0 ? null : screens[0].id);
    for (let i = 0; i < names.length; i++) {
      await addMapNode(
        s, CAT_X, catMid(i) - NODE_H / 2, CAT_W, names[i], plural(map[names[i]].length),
        i === sel, i === sel ? screens[0].id : screens[i + 1].id
      );
    }

    if (sel >= 0) {
      addText(s, names[sel] + ", " + plural(items.length), 22, WHITE, FRAMES_X, 90);
      for (let j = 0; j < items.length; j++) {
        const it = items[j];
        const col = j % layout.cols;
        const row = Math.floor(j / layout.cols);
        const tx = FRAMES_X + col * (layout.w + layout.gap);
        const ty = TOP + row * layout.cell;
        const r = figma.createRectangle();
        r.name = it.title;
        r.resize(layout.w, layout.h);
        r.cornerRadius = 4;
        r.fills = [{ type: "IMAGE", imageHash: it.hash, scaleMode: "FILL" }];
        s.appendChild(r);
        r.x = tx;
        r.y = ty;
        if (it.palette.length) addStrip(s, tx, ty + layout.h + 4, layout.w, it.palette, it.shares, STRIP_H);
        try {
          await r.setReactionsAsync([navReaction(details[sel][j].id)]);
        } catch (e) {}
      }
    } else {
      addText(s, "Pick a category to see its frames", 22, GREY, FRAMES_X, TOP + 10);
    }
    addText(s, "Click a category. Click it again, or All frames, to go back. Click a frame for details.", 13, GREY, ROOT_X, screenH - 50);
  }

  for (let ci = 0; ci < names.length; ci++) {
    for (let j = 0; j < details[ci].length; j++) {
      await fillDetail(details[ci][j], map[names[ci]][j], names[ci], screens[ci + 1], screenH);
    }
  }

  try {
    await figma.currentPage.setFlowStartingPointsAsync([{ nodeId: screens[0].id, name: "FrameRef map" }]);
  } catch (e) {}

  existing.screens.forEach((n) => n.remove());
  pageSections()
    .filter((n) => baseName(n.name) === OLD_MAP_NAME)
    .forEach((n) => n.remove());

  return Object.assign({ screens: count, frames: total, nodes: screens, rebuilt: true }, stats);
}

function summary(r) {
  const parts = [];
  if (r.added) parts.push(r.added + " new");
  if (r.skipped) parts.push(r.skipped + " already in the map");
  if (r.absorbed) parts.push(r.absorbed + " taken from old sections");
  if (r.artSkipped) parts.push(r.artSkipped + " art direction skipped");
  return parts.length ? parts.join(", ") + ". " : "";
}

async function runMapCommand() {
  try {
    const r = await buildClickMap([], true);
    if (!r.screens) {
      figma.closePlugin("Nothing to build yet. Import frames first.");
      return;
    }
    figma.viewport.scrollAndZoomIntoView(r.nodes);
    figma.closePlugin(
      "Map rebuilt. " + summary(r) + r.frames + " frames in " + (r.screens - 1) + " categories. Select Map / Home, then press Present."
    );
  } catch (err) {
    figma.closePlugin("Map failed: " + err.message);
  }
}

async function handleMessage(msg) {
  if (msg.type === "frame") {
    try {
      if (msg.index === 0) pending.length = 0;
      const image = figma.createImage(msg.bytes);
      const size = await image.getSizeAsync();
      pending.push({
        category: msg.category || "Uncategorized",
        title: msg.title || "Untitled",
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
      const r = await buildClickMap(pending, false);
      if (r.rebuilt) {
        figma.viewport.scrollAndZoomIntoView(r.nodes);
        figma.closePlugin("Map updated. " + summary(r) + r.frames + " frames in " + (r.screens - 1) + " categories.");
      } else {
        figma.closePlugin("Nothing new. " + summary(r) + "The map is unchanged (" + r.frames + " frames).");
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
  } else if (figma.command === "fit") {
    figma.closePlugin("Fit sections was removed. Frames now go straight into the map. Use Rebuild map.");
  } else {
    figma.showUI(__html__, { width: 320, height: 220 });
    figma.ui.onmessage = handleMessage;
  }
}