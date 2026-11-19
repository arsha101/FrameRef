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

function startSection(category) {
  finalizeSection();

  let node = findSection(category);
  let isNew = false;
  let state;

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

      const image = figma.createImage(msg.bytes);
      const size = await image.getSizeAsync();
      const imageHeight = Math.round((WIDTH * size.height) / size.width);

      const white = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
      const grey = [{ type: "SOLID", color: { r: 0.6, g: 0.6, b: 0.6 } }];
      const children = [];
      let y = 0;

      if (msg.note) {
        const noteText = figma.createText();
        noteText.fontName = { family: "Inter", style: "Regular" };
        noteText.fontSize = 14;
        noteText.fills = white;
        noteText.characters = msg.note;
        noteText.textAutoResize = "HEIGHT";
        noteText.resize(WIDTH, 18);
        noteText.x = 0;
        noteText.y = 0;
        children.push(noteText);
        y = noteText.height + 6;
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
} else if (figma.command === "fit") {
  fitAllSections();
} else {
  figma.showUI(__html__, { width: 320, height: 220 });
  figma.ui.onmessage = handleMessage;
}