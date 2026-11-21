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

const WIDTH = 480;
const GAP = 40;
const COLUMNS = 20;
const CHIP_GAP = 4;
const CHIP_HEIGHT = 40;
const PAD = 60;
const SECTION_GAP = 160;
const LABEL_HEIGHT = 44;

let current = null;
let touched = [];
let newSections = 0;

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

function findSection(category) {
  const key = category.toLowerCase();
  const matches = pageSections().filter((n) => baseName(n.name) === key);
  matches.sort((a, b) => a.y - b.y);
  return matches[0] || null;
}

function childBounds(node) {
  let right = 0;
  let bottom = 0;
  node.children.forEach((n) => {
    right = Math.max(right, n.x + n.width);
    bottom = Math.max(bottom, n.y + n.height);
  });
  return { right: right, bottom: bottom };
}

function finalizeSection() {
  if (!current) return;
  const c = current;
  const b = childBounds(c.node);
  const width = Math.max(b.right + PAD, 300);
  const height = Math.max(b.bottom + PAD, 200);
  c.node.resizeWithoutConstraints(width, height);

  if (!c.isNew) {
    const delta = height - c.oldHeight;
    if (delta > 0) {
      const oldBottom = c.node.y + c.oldHeight;
      pageSections().forEach((n) => {
        if (
          n !== c.node &&
          n.y >= oldBottom - 1 &&
          n.x < c.node.x + width &&
          n.x + n.width > c.node.x
        ) {
          n.y += delta;
        }
      });
    }
  }
  current = null;
}

function startCreatorBand(creatorKey) {
  const c = current;
  const top = c.bottom <= PAD ? PAD : c.bottom + GAP * 2;
  c.creator = creatorKey;
  c.col = 0;
  c.rowHeight = 0;
  if (creatorKey) {
    const label = figma.createText();
    label.fontName = { family: "Inter", style: "Regular" };
    label.fontSize = 24;
    label.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
    label.characters = creatorKey;
    label.name = "Creator: " + creatorKey;
    c.node.appendChild(label);
    label.x = PAD;
    label.y = top;
    c.rowY = top + LABEL_HEIGHT;
  } else {
    c.rowY = top;
  }
  c.bottom = Math.max(c.bottom, c.rowY);
}

function startSection(category) {
  finalizeSection();

  let node = findSection(category);
  let isNew = false;
  let state;
  let lastCreator = null;

  if (node) {
    node.name = category;
    const frames = node.children.filter((c) => c.type === "FRAME");
    if (frames.length === 0) {
      state = { col: 0, rowY: PAD, rowHeight: 0, bottom: PAD };
    } else {
      let lastY = -Infinity;
      let bottom = PAD;
      frames.forEach((f) => {
        if (f.y > lastY) lastY = f.y;
        bottom = Math.max(bottom, f.y + f.height);
      });
      const lastRow = frames.filter((f) => Math.abs(f.y - lastY) < 20);
      lastCreator = lastRow[0].getPluginData("creator") || "";
      const rowHeight = Math.max(...lastRow.map((f) => f.height));
      if (lastRow.length >= COLUMNS) {
        state = { col: 0, rowY: lastY + rowHeight + GAP * 2, rowHeight: 0, bottom: bottom };
      } else {
        state = { col: lastRow.length, rowY: lastY, rowHeight: rowHeight, bottom: bottom };
      }
    }
  } else {
    isNew = true;
    newSections++;
    const sections = pageSections();
    let left = null;
    let bottom = null;
    sections.forEach((s) => {
      if (left === null || s.x < left) left = s.x;
      if (bottom === null || s.y + s.height > bottom) bottom = s.y + s.height;
    });
    node = figma.createSection();
    node.name = category;
    node.x = left !== null ? left : Math.round(figma.viewport.center.x);
    node.y = bottom !== null ? bottom + SECTION_GAP : Math.round(figma.viewport.center.y);
    node.resizeWithoutConstraints(PAD * 2 + WIDTH, 200);
    state = { col: 0, rowY: PAD, rowHeight: 0, bottom: PAD };
  }

  current = {
    node: node,
    isNew: isNew,
    creator: lastCreator,
    name: category,
    oldHeight: node.height,
    col: state.col,
    rowY: state.rowY,
    rowHeight: state.rowHeight,
    bottom: state.bottom
  };
  touched.push(node);
}

function fitAllSections() {
  const sections = pageSections().sort((a, b) => a.y - b.y);
  if (sections.length === 0) {
    figma.closePlugin("No sections found on this page");
    return;
  }
  sections.forEach((s) => {
    if (s.children.length === 0) return;
    const b = childBounds(s);
    s.resizeWithoutConstraints(Math.max(b.right + PAD, 300), Math.max(b.bottom + PAD, 200));
  });
  let y = sections[0].y;
  sections.forEach((s) => {
    s.y = y;
    y = s.y + s.height + SECTION_GAP;
  });
  figma.viewport.scrollAndZoomIntoView(sections);
  figma.closePlugin("Resized " + sections.length + " sections to fit their frames");
}


// ---------------------------------------------------------------
// Build map: Field > Category > Technique > Frames, drawn on canvas
// ---------------------------------------------------------------
const MAP_NAME = "FrameRef Map";
const CREATOR_COLORS = ["#e4572e", "#2f9e8f", "#6c8cff", "#d4a017", "#b5499b", "#8fbf3f", "#ff8a3d", "#2bb3d6"];
const MAP_NODE_H = 60;
const THUMB_W = 200;
const THUMB_H = 113;
const THUMB_GAP = 16;
const THUMB_COLS = 5;
const CELL_H = THUMB_H + 36;
const MAP_FIELDS = ["Editing", "Art direction"];

function parseSection(s) {
  const raw = s.name.replace(/\s*\(\d+\)\s*$/, "").trim();
  if (raw.toLowerCase().indexOf("art direction / ") === 0) {
    return { field: "Art direction", category: raw.slice(16).trim() || "Uncategorized" };
  }
  return { field: "Editing", category: raw || "Uncategorized" };
}

function collectMapData() {
  const byField = {};
  const creators = [];
  let total = 0;
  pageSections().forEach((s) => {
    if (baseName(s.name) === MAP_NAME.toLowerCase()) return;
    const p = parseSection(s);
    s.children.filter((c) => c.type === "FRAME").forEach((f) => {
      const rect = f.children.find(
        (c) => c.type === "RECTANGLE" && Array.isArray(c.fills) && c.fills[0] && c.fills[0].type === "IMAGE"
      );
      if (!rect) return;
      const creator = f.getPluginData("creator") || "Unknown creator";
      const tech = f.getPluginData("technique") || "Untagged";
      if (creators.indexOf(creator) === -1) creators.push(creator);
      const fieldMap = (byField[p.field] = byField[p.field] || {});
      const catMap = (fieldMap[p.category] = fieldMap[p.category] || {});
      (catMap[tech] = catMap[tech] || []).push({
        hash: rect.fills[0].imageHash,
        creator: creator,
        title: f.name
      });
      total++;
    });
  });
  return { byField: byField, creators: creators, total: total };
}

function shorten(t, n) {
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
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

function addNode(parent, x, y, w, name, sub, hex) {
  const f = figma.createFrame();
  f.name = name;
  f.resize(w, MAP_NODE_H);
  f.cornerRadius = 10;
  f.fills = [{ type: "SOLID", color: { r: 0.24, g: 0.24, b: 0.27 } }];
  f.strokes = [{ type: "SOLID", color: hexToRgb(hex) }];
  f.strokeWeight = 1.5;
  f.clipsContent = false;
  addText(f, shorten(name, 26), 16, { r: 1, g: 1, b: 1 }, 14, 11, w - 28);
  addText(f, sub, 11, { r: 0.65, g: 0.65, b: 0.7 }, 14, 36, w - 28);
  parent.appendChild(f);
  f.x = x;
  f.y = y;
}

async function buildMap() {
  await figma.loadFontAsync({ family: "Inter", style: "Regular" });
  const data = collectMapData();
  if (!data.total) {
    figma.closePlugin("No imported frames found on this page. Import frames first.");
    return;
  }

  pageSections()
    .filter((n) => baseName(n.name) === MAP_NAME.toLowerCase())
    .forEach((n) => n.remove());

  const colorOf = (name) => CREATOR_COLORS[data.creators.indexOf(name) % CREATOR_COLORS.length];

  // layout, top to bottom
  const X_FIELD = PAD;
  const X_CAT = X_FIELD + 200 + 90;
  const X_TECH = X_CAT + 240 + 90;
  const X_FRAMES = X_TECH + 260 + 120;
  let y = PAD + 110;
  const layout = [];
  MAP_FIELDS.forEach((fname) => {
    const cats = data.byField[fname];
    if (!cats) return;
    const field = { name: fname, cats: [], count: 0 };
    Object.keys(cats).forEach((cname) => {
      const cat = { name: cname, techs: [], count: 0 };
      Object.keys(cats[cname]).forEach((tname) => {
        const items = cats[cname][tname].slice().sort((a, b) => a.creator.localeCompare(b.creator));
        const rows = Math.ceil(items.length / THUMB_COLS);
        const height = Math.max(MAP_NODE_H, rows * CELL_H) ;
        cat.techs.push({ name: tname, items: items, top: y, height: height, mid: y + height / 2 });
        y += height + 28;
        cat.count += items.length;
      });
      cat.mid = (cat.techs[0].mid + cat.techs[cat.techs.length - 1].mid) / 2;
      y += 18;
      field.count += cat.count;
      field.cats.push(cat);
    });
    field.mid = (field.cats[0].mid + field.cats[field.cats.length - 1].mid) / 2;
    y += 24;
    layout.push(field);
  });

  const section = figma.createSection();
  section.name = MAP_NAME;
  const others = pageSections().filter((n) => n !== section);
  let left = null;
  let bottom = null;
  others.forEach((s) => {
    if (left === null || s.x < left) left = s.x;
    if (bottom === null || s.y + s.height > bottom) bottom = s.y + s.height;
  });
  section.x = left !== null ? left : Math.round(figma.viewport.center.x);
  section.y = bottom !== null ? bottom + SECTION_GAP : Math.round(figma.viewport.center.y);
  section.fills = [{ type: "SOLID", color: { r: 0.17, g: 0.17, b: 0.17 } }];
  section.resizeWithoutConstraints(1200, 600);

  // lines first, so nodes and thumbnails sit on top
  layout.forEach((f) => {
    f.cats.forEach((c) => {
      addCurve(section, X_FIELD + 200, f.mid, X_CAT, c.mid, "#8794ff", 1.5, 0.8);
      c.techs.forEach((t) => {
        addCurve(section, X_CAT + 240, c.mid, X_TECH, t.mid, "#8794ff", 1.5, 0.8);
        t.items.forEach((it, i) => {
          const col = i % THUMB_COLS;
          const row = Math.floor(i / THUMB_COLS);
          const ty = t.top + row * CELL_H + THUMB_H / 2;
          addCurve(section, X_TECH + 260, t.mid, X_FRAMES + col * (THUMB_W + THUMB_GAP), ty, colorOf(it.creator), 1, 0.45);
        });
      });
    });
  });

  // legend
  addText(section, "FrameRef Map", 28, { r: 1, g: 1, b: 1 }, PAD, PAD, 400);
  let lx = PAD;
  data.creators.forEach((name) => {
    const sw = figma.createRectangle();
    sw.resize(14, 14);
    sw.cornerRadius = 7;
    sw.fills = [{ type: "SOLID", color: hexToRgb(colorOf(name)) }];
    section.appendChild(sw);
    sw.x = lx;
    sw.y = PAD + 52;
    addText(section, name, 13, { r: 0.85, g: 0.85, b: 0.9 }, lx + 22, PAD + 50);
    lx += 22 + name.length * 8 + 28;
  });

  layout.forEach((f) => {
    addNode(section, X_FIELD, f.mid - MAP_NODE_H / 2, 200, f.name, f.count + " frames", "#8794ff");
    f.cats.forEach((c) => {
      addNode(section, X_CAT, c.mid - MAP_NODE_H / 2, 240, c.name, c.count + " frames", "#8794ff");
      c.techs.forEach((t) => {
        addNode(section, X_TECH, t.mid - MAP_NODE_H / 2, 260, t.name, t.items.length + " frames", "#c9ceda");
        t.items.forEach((it, i) => {
          const col = i % THUMB_COLS;
          const row = Math.floor(i / THUMB_COLS);
          const tx = X_FRAMES + col * (THUMB_W + THUMB_GAP);
          const ty = t.top + row * CELL_H;
          const rect = figma.createRectangle();
          rect.name = it.title;
          rect.resize(THUMB_W, THUMB_H);
          rect.cornerRadius = 4;
          rect.fills = [{ type: "IMAGE", imageHash: it.hash, scaleMode: "FILL" }];
          section.appendChild(rect);
          rect.x = tx;
          rect.y = ty;
          const bar = figma.createRectangle();
          bar.resize(THUMB_W, 5);
          bar.fills = [{ type: "SOLID", color: hexToRgb(colorOf(it.creator)) }];
          section.appendChild(bar);
          bar.x = tx;
          bar.y = ty + THUMB_H + 3;
          addText(section, shorten(it.creator, 28), 10, { r: 0.7, g: 0.7, b: 0.75 }, tx, ty + THUMB_H + 12);
        });
      });
    });
  });

  const b = childBounds(section);
  section.resizeWithoutConstraints(Math.max(b.right + PAD, 600), Math.max(b.bottom + PAD, 400));
  figma.viewport.scrollAndZoomIntoView([section]);
  figma.closePlugin("Map built: " + data.total + " frames, " + layout.length + " fields");
}

async function handleMessage(msg) {
  if (msg.type === "frame") {
    try {
      await figma.loadFontAsync({ family: "Inter", style: "Regular" });

      if (msg.index === 0) {
        current = null;
        touched = [];
        newSections = 0;
      }

      const categoryName = msg.category || "Uncategorized";
      if (!current || current.name !== categoryName) {
        startSection(categoryName);
      }

      const creatorKey = (msg.creator || "").trim();
      if (current.creator === null || current.creator !== creatorKey) {
        startCreatorBand(creatorKey);
      }

      const image = figma.createImage(msg.bytes);
      const size = await image.getSizeAsync();
      const imageHeight = Math.round((WIDTH * size.height) / size.width);

      const white = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
      const grey = [{ type: "SOLID", color: { r: 0.6, g: 0.6, b: 0.6 } }];
      const children = [];
      let y = 0;

      if (msg.technique) {
        const techText = figma.createText();
        techText.fontName = { family: "Inter", style: "Regular" };
        techText.fontSize = 13;
        techText.fills = [{ type: "SOLID", color: { r: 0.53, g: 0.58, b: 1 } }];
        techText.characters = msg.technique;
        techText.textAutoResize = "HEIGHT";
        techText.resize(WIDTH, 16);
        techText.x = 0;
        techText.y = 0;
        children.push(techText);
        y = techText.height + 6;
      }

      if (msg.note) {
        const noteText = figma.createText();
        noteText.fontName = { family: "Inter", style: "Regular" };
        noteText.fontSize = 14;
        noteText.fills = white;
        noteText.characters = msg.note;
        noteText.textAutoResize = "HEIGHT";
        noteText.resize(WIDTH, 18);
        noteText.x = 0;
        noteText.y = y;
        children.push(noteText);
        y = y + noteText.height + 6;
      }

      const text = figma.createText();
      text.fontName = { family: "Inter", style: "Regular" };
      text.fontSize = 12;
      text.fills = white;
      text.characters = msg.link;
      text.textAutoResize = "HEIGHT";
      text.resize(WIDTH, 16);
      text.x = 0;
      text.y = y;
      try {
        text.setRangeHyperlink(0, msg.link.length, { type: "URL", value: msg.link });
      } catch (e) {}
      children.push(text);

      const rect = figma.createRectangle();
      rect.resize(WIDTH, imageHeight);
      rect.x = 0;
      rect.y = y + text.height + 8;
      rect.fills = [{ type: "IMAGE", imageHash: image.hash, scaleMode: "FILL" }];
      children.push(rect);

      let bottom = rect.y + imageHeight;

      if (msg.palette && msg.palette.length) {
        const n = msg.palette.length;
        const chipW = (WIDTH - CHIP_GAP * (n - 1)) / n;
        const chipY = bottom + 10;
        const hexY = chipY + CHIP_HEIGHT + 6;
        const pctY = hexY + 15;

        msg.palette.forEach((hex, i) => {
          const x = i * (chipW + CHIP_GAP);

          const chip = figma.createRectangle();
          chip.name = hex;
          chip.resize(chipW, CHIP_HEIGHT);
          chip.x = x;
          chip.y = chipY;
          chip.fills = [{ type: "SOLID", color: hexToRgb(hex) }];
          children.push(chip);

          const hexLabel = figma.createText();
          hexLabel.fontName = { family: "Inter", style: "Regular" };
          hexLabel.fontSize = 11;
          hexLabel.fills = white;
          hexLabel.characters = hex.toUpperCase();
          hexLabel.x = x;
          hexLabel.y = hexY;
          children.push(hexLabel);

          const share = msg.shares && msg.shares[i] !== undefined ? msg.shares[i] : null;
          if (share !== null) {
            const pctLabel = figma.createText();
            pctLabel.fontName = { family: "Inter", style: "Regular" };
            pctLabel.fontSize = 10;
            pctLabel.fills = grey;
            pctLabel.characters = Math.round(share * 100) + "%";
            pctLabel.x = x;
            pctLabel.y = pctY;
            children.push(pctLabel);
          }
        });

        bottom = pctY + 14;
      }

      const item = figma.createFrame();
      item.name = msg.title;
      item.setPluginData("creator", creatorKey);
      item.setPluginData("technique", msg.technique || "");
      item.setPluginData("field", msg.field || "Editing");
      item.fills = [];
      item.clipsContent = false;
      item.resize(WIDTH, bottom);
      children.forEach((c) => item.appendChild(c));

      current.node.appendChild(item);
      item.x = PAD + current.col * (WIDTH + GAP);
      item.y = current.rowY;

      current.rowHeight = Math.max(current.rowHeight, item.height);
      current.bottom = Math.max(current.bottom, current.rowY + current.rowHeight);
      current.col++;
      if (current.col === COLUMNS) {
        current.col = 0;
        current.rowY += current.rowHeight + GAP * 2;
        current.rowHeight = 0;
      }
    } catch (err) {
      figma.notify("Error: " + err.message, { error: true });
    }
    figma.ui.postMessage({ type: "ack" });
  } else if (msg.type === "finish") {
    finalizeSection();
    if (touched.length) figma.viewport.scrollAndZoomIntoView(touched);
    figma.closePlugin(
      "Imported " + msg.count + " frames into " + touched.length + " sections (" + newSections + " new)"
    );
  }
}

if (figma.command === "links") {
  makeLinksClickable();
} else if (figma.command === "map") {
  buildMap();
} else if (figma.command === "fit") {
  fitAllSections();
} else {
  figma.showUI(__html__, { width: 320, height: 220 });
  figma.ui.onmessage = handleMessage;
}