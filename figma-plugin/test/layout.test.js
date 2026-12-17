const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ctx = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "code.js"), "utf8"), ctx);
const layoutMap = ctx.layoutMap;

function groups(sizes) {
  return sizes.map((n, i) => ({
    name: "Cat " + i,
    items: Array.from({ length: n }, (_, j) => ({ aspect: j % 3 === 0 ? 9 / 16 : 0.75 }))
  }));
}

function rects(m) {
  const out = [{ kind: "hub", x: m.hub.x - m.hub.r, y: m.hub.y - m.hub.r, w: m.hub.r * 2, h: m.hub.r * 2 }];
  m.cats.forEach((c, i) => {
    out.push({ kind: "cat" + i, x: c.x - c.r, y: c.y - c.r, w: c.r * 2, h: c.r * 2 });
    c.cards.forEach((k, j) => out.push({ kind: "card" + i + "." + j, x: k.x, y: k.y, w: k.w, h: k.h }));
  });
  return out;
}

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("one category, one frame", () => {
  const m = layoutMap(groups([1]));
  assert.ok(m.width > 0 && m.height > 0);
  assert.strictEqual(m.cats[0].cards.length, 1);
  rects(m).forEach((r) => [r.x, r.y, r.w, r.h].forEach((v) => assert.ok(Number.isFinite(v), r.kind)));
});

test("every item gets exactly one card", () => {
  const m = layoutMap(groups([3, 0, 12, 1]));
  assert.deepStrictEqual(m.cats.map((c) => c.cards.length), [3, 0, 12, 1]);
});

test("no overlaps", () => {
  const all = rects(layoutMap(groups([250, 40, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5])));
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      assert.ok(!overlaps(all[i], all[j]), all[i].kind + " overlaps " + all[j].kind);
    }
  }
});

test("inside bounds", () => {
  const m = layoutMap(groups([250, 40, 5, 0, 1]));
  rects(m).forEach((r) => {
    assert.ok(r.x >= 0 && r.y >= 0, r.kind);
    assert.ok(r.x + r.w <= m.width && r.y + r.h <= m.height, r.kind);
  });
});

test("order kept", () => {
  const g = groups([2, 5, 1]);
  const m = layoutMap(g);
  assert.deepStrictEqual(m.cats.map((c) => c.name), g.map((x) => x.name));
});
