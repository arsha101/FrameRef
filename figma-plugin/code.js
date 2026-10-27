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

if (figma.command === "links") {
  makeLinksClickable();
} else {
  figma.showUI(__html__, { width: 320, height: 220 });
}

const WIDTH = 480;
const GAP = 40;
const COLUMNS = 5;

let originX = 0;
let originY = 0;
let col = 0;
let rowY = 0;
let rowHeight = 0;

figma.ui.onmessage = async (msg) => {
  if (msg.type === "frame") {
    try {
      await figma.loadFontAsync({ family: "Inter", style: "Regular" });

      if (msg.index === 0) {
        originX = Math.round(figma.viewport.center.x);
        originY = Math.round(figma.viewport.center.y);
        col = 0;
        rowY = 0;
        rowHeight = 0;
      }

      const image = figma.createImage(msg.bytes);
      const size = await image.getSizeAsync();
      const imageHeight = Math.round((WIDTH * size.height) / size.width);

      const white = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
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

      const item = figma.createFrame();
      item.name = msg.title;
      item.fills = [];
      item.clipsContent = false;
      item.resize(WIDTH, rect.y + imageHeight);
      children.forEach((c) => item.appendChild(c));
      item.x = originX + col * (WIDTH + GAP);
      item.y = originY + rowY;
      figma.currentPage.appendChild(item);

      rowHeight = Math.max(rowHeight, item.height);
      col++;
      if (col === COLUMNS) {
        col = 0;
        rowY += rowHeight + GAP * 2;
        rowHeight = 0;
      }
    } catch (err) {
      figma.notify("Error: " + err.message, { error: true });
    }
    figma.ui.postMessage({ type: "ack" });
  } else if (msg.type === "finish") {
    figma.closePlugin("Imported " + msg.count + " frames");
  }
};