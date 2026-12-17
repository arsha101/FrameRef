// Runs buildCanvasMap against a small fake of the Figma API.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "code.js"), "utf8");

function makeFigma() {
  let nextId = 1;
  const flows = [];
  class Node {
    constructor(type) {
      this.id = String(nextId++);
      this.type = type;
      this.name = "";
      this.children = [];
      this.parent = null;
      this.x = 0;
      this.y = 0;
      this.width = 100;
      this.height = 100;
      this.data = {};
      this.links = [];
      this.visible = true;
    }
    resize(w, h) { this.width = w; this.height = h; }
    appendChild(c) {
      if (c.parent) c.parent.children.splice(c.parent.children.indexOf(c), 1);
      c.parent = this;
      this.children.push(c);
    }
    remove() {
      if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
      this.parent = null;
      this.removed = true;
    }
    setPluginData(k, v) { this.data[k] = v; }
    getPluginData(k) { return this.data[k] || ""; }
    findAll(fn) {
      const out = [];
      const walk = (n) => n.children.forEach((c) => { if (fn(c)) out.push(c); walk(c); });
      walk(this);
      return out;
    }
    set characters(v) { this._chars = v; this.height = (this.fontSize || 12) + 4; }
    get characters() { return this._chars; }
    setRangeHyperlink(s, e, v) { this.links.push({ s: s, e: e, v: v }); }
  }
  const page = new Node("PAGE");
  page.setFlowStartingPointsAsync = async (v) => { flows.push(v); };
  page.selection = [];
  let hash = 0;
  const figma = {
    notices: [],
    notify(msg) { this.notices.push(msg); },
    group: (nodes, parent) => {
      const g = new Node("GROUP");
      parent.appendChild(g);
      nodes.forEach((n) => g.appendChild(n));
      return g;
    },
    currentPage: page,
    viewport: { center: { x: 0, y: 0 } },
    loadFontAsync: async () => {},
    createFrame: () => new Node("FRAME"),
    createEllipse: () => new Node("ELLIPSE"),
    createRectangle: () => new Node("RECTANGLE"),
    createVector: () => new Node("VECTOR"),
    createText: () => new Node("TEXT"),
    createSection: () => new Node("SECTION"),
    images: {},
    // Fake image bytes are { width, height } objects.
    createImage(bytes) {
      const size = bytes && bytes.width ? bytes : { width: 1920, height: 1080 };
      const img = { hash: "h" + ++hash, getSizeAsync: async () => size, getBytesAsync: async () => size };
      this.images[img.hash] = img;
      return img;
    },
    getImageByHash(h) {
      return this.images[h] || null;
    }
  };
  return { figma: figma, page: page, flows: flows, Node: Node };
}

function load() {
  const env = makeFigma();
  const ctx = { console: console };
  vm.runInNewContext(SRC, ctx);
  ctx.figma = env.figma;
  return Object.assign(env, { ctx: ctx });
}

function item(i, extra) {
  return Object.assign({
    category: i % 2 ? "Bar chart" : "Heading / Chapter cards",
    title: "Video " + i,
    creator: "Channel " + i,
    link: "https://www.youtube.com/watch?v=vid" + i + "&t=" + (60 + i) + "s",
    note: "",
    palette: ["#112233", "#445566"],
    shares: [0.7, 0.3],
    hash: "hash" + i,
    aspect: 9 / 16
  }, extra || {});
}

const maps = (page) => page.children.filter((n) => n.getPluginData("frameref-canvas") === "1");
const cards = (map) => map.findAll((n) => !!n.getPluginData("frameref-item"));

test("draws one map frame with a card per frame", async () => {
  const e = load();
  const r = await e.ctx.buildCanvasMap([item(1), item(2), item(3)], false);
  assert.strictEqual(r.rebuilt, true);
  assert.strictEqual(r.frames, 3);
  assert.strictEqual(r.categories, 2);
  assert.strictEqual(maps(e.page).length, 1);
  assert.strictEqual(cards(maps(e.page)[0]).length, 3);
});

test("card links open the video at that second", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(5)], false);
  const card = cards(maps(e.page)[0])[0];
  const link = card.children.find((c) => c.type === "TEXT" && c.links.length);
  assert.strictEqual(link.characters, "Open at 1:05 ↗");
  assert.strictEqual(link.links[0].v.value, "https://www.youtube.com/watch?v=vid5&t=65s");
  assert.match(card.name, /Video 5 · Channel 5 · Bar chart/);
});

test("importing the same frames again adds nothing", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(1), item(2)], false);
  const r = await e.ctx.buildCanvasMap([item(1), item(2)], false);
  assert.strictEqual(r.rebuilt, false);
  assert.strictEqual(r.skipped, 2);
  assert.strictEqual(cards(maps(e.page)[0]).length, 2);
});

test("new frames join the existing map in place", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(1)], false);
  maps(e.page)[0].x = 5000;
  const r = await e.ctx.buildCanvasMap([item(1), item(2)], false);
  assert.strictEqual(r.added, 1);
  assert.strictEqual(maps(e.page).length, 1);
  assert.strictEqual(maps(e.page)[0].x, 5000);
  assert.strictEqual(cards(maps(e.page)[0]).length, 2);
});

test("same moment in youtu.be form counts as a duplicate", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(1)], false);
  const r = await e.ctx.buildCanvasMap([item(1, { link: "https://youtu.be/vid1?t=61", hash: "other" })], false);
  assert.strictEqual(r.skipped, 1);
});

test("frames without palette or link still render", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(1, { palette: [], shares: [], link: "", creator: "" })], false);
  assert.strictEqual(cards(maps(e.page)[0]).length, 1);
});

test("old click-map screens and old sections move into the map", async () => {
  const e = load();
  const { Node, page } = e;
  const screen = new Node("FRAME");
  screen.name = "Frame / Old";
  screen.setPluginData("frameref-map", "1");
  screen.setPluginData("frameref-item", JSON.stringify(item(7)));
  page.appendChild(screen);
  const home = new Node("FRAME");
  home.name = "Map / Home";
  home.setPluginData("frameref-map", "1");
  home.x = 1234;
  page.appendChild(home);

  const section = new Node("SECTION");
  section.name = "Bar chart (1)";
  page.appendChild(section);
  const old = new Node("FRAME");
  old.name = "Legacy video";
  old.setPluginData("field", "Editing");
  old.setPluginData("creator", "Old channel");
  const img = new Node("RECTANGLE");
  img.fills = [{ type: "IMAGE", imageHash: "legacyhash" }];
  old.appendChild(img);
  section.appendChild(old);
  const mine = new Node("TEXT");
  mine.characters = "my own note";
  section.appendChild(mine);

  const r = await e.ctx.buildCanvasMap([], true);
  assert.strictEqual(r.frames, 2);
  assert.ok(screen.removed && home.removed && old.removed);
  assert.ok(!section.removed, "section with the user's own content stays");
  assert.strictEqual(maps(page)[0].x, 1234);
  assert.strictEqual(e.flows.length, 0, "no flows on the page, so nothing to change");
});

function legacySection(e, name, frameSetup) {
  const s = new e.Node("SECTION");
  s.name = name;
  e.page.appendChild(s);
  const f = new e.Node("FRAME");
  f.name = "Old " + name;
  const img = new e.Node("RECTANGLE");
  img.fills = [{ type: "IMAGE", imageHash: "img-" + name }];
  f.appendChild(img);
  frameSetup(f);
  s.appendChild(f);
  return { section: s, frame: f };
}

test("old art-direction frames are left alone", async () => {
  const e = load();
  const art = legacySection(e, "Art direction / Color (1)", (f) => f.setPluginData("field", "Art direction"));
  await e.ctx.buildCanvasMap([item(1)], false);
  assert.ok(!art.frame.removed && !art.section.removed);
});

test("design frames that were never FrameRef frames are left alone", async () => {
  const e = load();
  const mine = legacySection(e, "My moodboard", () => {});
  const r = await e.ctx.buildCanvasMap([item(1)], false);
  assert.ok(!mine.frame.removed);
  assert.strictEqual(r.frames, 1);
});

test("old frame keeps its channel when moved into the map", async () => {
  const e = load();
  legacySection(e, "Bar chart (1)", (f) => f.setPluginData("creator", "Old channel"));
  await e.ctx.buildCanvasMap([], true);
  const names = cards(maps(e.page)[0]).map((c) => c.name);
  assert.ok(names.some((n) => /Old channel/.test(n)), names.join(" | "));
});

test("your own notes inside the map survive a rebuild", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(1)], false);
  const sticky = new e.Node("TEXT");
  sticky.characters = "look at this later";
  maps(e.page)[0].appendChild(sticky);
  await e.ctx.buildCanvasMap([item(2)], false);
  assert.strictEqual(sticky.parent, maps(e.page)[0]);
});

test("re-exported frame with a new category or note updates the map", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(1)], false);
  const r = await e.ctx.buildCanvasMap([item(1, { category: "Pie chart", note: "nice wipe" })], false);
  assert.strictEqual(r.rebuilt, true);
  const c = cards(maps(e.page)[0]);
  assert.strictEqual(c.length, 1);
  assert.match(c[0].name, /Pie chart · nice wipe/);
});

test("other prototype flows on the page are kept", async () => {
  const e = load();
  const home = new e.Node("FRAME");
  home.name = "Map / Home";
  home.setPluginData("frameref-map", "1");
  e.page.appendChild(home);
  const other = new e.Node("FRAME");
  e.page.appendChild(other);
  e.page.flowStartingPoints = [{ nodeId: home.id, name: "FrameRef map" }, { nodeId: other.id, name: "My flow" }];
  await e.ctx.buildCanvasMap([item(1)], false);
  const last = e.flows[e.flows.length - 1];
  assert.strictEqual(last.length, 1);
  assert.strictEqual(last[0].nodeId, other.id);
});

test("a bad color value is dropped instead of breaking the import", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(1, { palette: ["#abc", "#112233", "nope"], shares: [0.2, 0.5, 0.3] })], false);
  const texts = cards(maps(e.page)[0])[0].children.filter((c) => c.type === "TEXT").map((t) => t.characters);
  assert.ok(texts.includes("#112233"));
  assert.ok(!texts.some((t) => /#ABC|NOPE/.test(t)));
});

test("colors are equal boxes with hex and % under each", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(1, { palette: ["#112233", "#445566", "#778899"], shares: [0.8, 0.15, 0.05] })], false);
  const card = cards(maps(e.page)[0])[0];
  const boxes = card.children.filter((c) => c.type === "RECTANGLE" && /^#[0-9a-f]{6}$/i.test(c.name));
  assert.strictEqual(boxes.length, 3);
  assert.ok(boxes.every((b) => Math.abs(b.width - boxes[0].width) < 0.01), "all boxes the same width");
  const texts = card.children.filter((c) => c.type === "TEXT");
  boxes.forEach((b, i) => {
    const hex = texts.find((t) => t.characters === b.name.toUpperCase());
    const pct = texts.find((t) => t.characters === ["80%", "15%", "5%"][i]);
    assert.ok(hex && hex.x === b.x && hex.y > b.y, "hex under box " + i);
    assert.ok(pct && pct.x === b.x && pct.y > hex.y, "% under hex " + i);
  });
});

const catGroup = (map, kind, name) =>
  map.children.find((n) => n.getPluginData("frameref-" + kind) === name);

test("each category has a button group and a frames group", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(1), item(2), item(3)], false);
  const map = maps(e.page)[0];
  ["Bar chart", "Heading / Chapter cards"].forEach((name) => {
    assert.ok(catGroup(map, "cat-button", name), "button " + name);
    const frames = catGroup(map, "cat-frames", name);
    assert.ok(frames, "frames " + name);
    assert.ok(frames.findAll((n) => !!n.getPluginData("frameref-item")).length > 0);
  });
});

test("showing some categories hides the others' frames but keeps every circle", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(1), item(2), item(4)], false);
  const map = maps(e.page)[0];
  e.ctx.setShown(map, ["Bar chart"]);
  assert.strictEqual(catGroup(map, "cat-frames", "Bar chart").visible, true);
  assert.strictEqual(catGroup(map, "cat-frames", "Heading / Chapter cards").visible, false);
  assert.strictEqual(catGroup(map, "cat-button", "Heading / Chapter cards").visible, true);
  const state = e.ctx.categoryState(map);
  assert.deepStrictEqual(
    state.map((s) => s.name + ":" + s.on + ":" + s.count).join(","),
    "Heading / Chapter cards:false:2,Bar chart:true:1"
  );
});

test("clicking a circle toggles its category and clears the selection", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(1), item(2)], false);
  const map = maps(e.page)[0];
  e.ctx.setShown(map, []);
  const circle = catGroup(map, "cat-button", "Bar chart").children[0];
  e.page.selection = [circle];
  e.ctx.onSelectionChange();
  assert.strictEqual(catGroup(map, "cat-frames", "Bar chart").visible, true);
  assert.strictEqual(e.page.selection.length, 0);
  e.page.selection = [catGroup(map, "cat-button", "Heading / Chapter cards")];
  e.ctx.onSelectionChange();
  assert.strictEqual(catGroup(map, "cat-frames", "Heading / Chapter cards").visible, true, "two at once");
  e.page.selection = [circle];
  e.ctx.onSelectionChange();
  assert.strictEqual(catGroup(map, "cat-frames", "Bar chart").visible, false, "toggled off again");
});

test("selecting a frame card does not toggle anything", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(1)], false);
  const map = maps(e.page)[0];
  e.page.selection = [cards(map)[0]];
  e.ctx.onSelectionChange();
  assert.strictEqual(catGroup(map, "cat-frames", "Bar chart").visible, true);
  assert.strictEqual(e.page.selection.length, 1);
});

test("rebuilding keeps hidden categories hidden", async () => {
  const e = load();
  await e.ctx.buildCanvasMap([item(1), item(2)], false);
  e.ctx.setShown(maps(e.page)[0], ["Bar chart"]);
  await e.ctx.buildCanvasMap([item(3)], false);
  const map = maps(e.page)[0];
  assert.strictEqual(catGroup(map, "cat-frames", "Heading / Chapter cards").visible, false);
  assert.strictEqual(catGroup(map, "cat-frames", "Bar chart").visible, true);
});

test("shrinkSize keeps aspect and caps width at 640", () => {
  const e = load();
  assert.strictEqual(JSON.stringify(e.ctx.shrinkSize(1920, 1080)), JSON.stringify({ width: 640, height: 360 }));
  assert.strictEqual(e.ctx.shrinkSize(500, 300), null, "small images are left alone");
});

function bigImageItem(e, i) {
  const img = e.figma.createImage({ width: 1920, height: 1080 });
  return item(i, { hash: img.hash });
}

test("rebuild swaps full-size images for small ones, once", async () => {
  const e = load();
  let calls = 0;
  const resizer = async (bytes, size) => {
    calls++;
    assert.strictEqual(size.width, 640);
    return { width: size.width, height: size.height };
  };
  const it = bigImageItem(e, 1);
  await e.ctx.buildCanvasMap([it], false, resizer);
  const stored = JSON.parse(cards(maps(e.page)[0])[0].getPluginData("frameref-item"));
  assert.notStrictEqual(stored.hash, it.hash);
  assert.strictEqual(stored.small, true);
  assert.strictEqual(calls, 1);
  await e.ctx.buildCanvasMap([], true, resizer);
  assert.strictEqual(calls, 1, "already small, not shrunk again");
});

test("a failed shrink keeps the original image", async () => {
  const e = load();
  const it = bigImageItem(e, 1);
  await e.ctx.buildCanvasMap([it], false, async () => { throw new Error("canvas failed"); });
  const stored = JSON.parse(cards(maps(e.page)[0])[0].getPluginData("frameref-item"));
  assert.strictEqual(stored.hash, it.hash);
});

test("a big library builds without overlap errors", async () => {
  const e = load();
  const many = Array.from({ length: 300 }, (_, i) => item(i, { category: ["A", "B", "C"][i % 3] }));
  const r = await e.ctx.buildCanvasMap(many, false);
  assert.strictEqual(r.frames, 300);
  assert.strictEqual(cards(maps(e.page)[0]).length, 300);
});
