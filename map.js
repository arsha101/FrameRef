const FIELDS = ["Editing", "Art direction"];
const CREATOR_COLORS = ["#e4572e", "#2f9e8f", "#6c8cff", "#d4a017", "#b5499b", "#5c7a29", "#c2410c", "#0e7490"];

let frames = [];
let leadSeconds = 0;
const S = { view: "map", field: null, cat: null, tech: null, cr: "all", frame: null };

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const fieldOf = (f) => f.field || "Editing";
const catOf = (f) => f.category || "Uncategorized";
const techOf = (f) => f.technique || "Untagged";
const crOf = (f) => (f.creator || "").trim() || "Unknown creator";
const matchCr = (f) => S.cr === "all" || crOf(f) === S.cr;

function secondsOf(link) {
  return parseInt(((link || "").split("?t=")[1]) || "0", 10) || 0;
}
function mmss(link) {
  const t = secondsOf(link);
  return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
}
function watchLink(link, lead) {
  const m = (link || "").match(/youtu\.be\/([^?]+)\?t=(\d+)/);
  if (!m) return link;
  return "https://www.youtube.com/watch?v=" + m[1] + "&t=" + Math.max(0, parseInt(m[2], 10) - (lead || 0)) + "s";
}

function creatorList() {
  const counts = {};
  frames.forEach((f) => (counts[crOf(f)] = (counts[crOf(f)] || 0) + 1));
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
}
function crColor(name) {
  const i = creatorList().indexOf(name);
  return CREATOR_COLORS[(i < 0 ? 0 : i) % CREATOR_COLORS.length];
}

function countBy(list, keyFn) {
  const m = new Map();
  list.forEach((f) => m.set(keyFn(f), (m.get(keyFn(f)) || 0) + 1));
  return Array.from(m.entries()).sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
}
const cnt = (pred) => frames.filter((f) => pred(f) && matchCr(f)).length;

function catsOf(field) {
  return countBy(frames.filter((f) => fieldOf(f) === field), catOf).map((x) => x[0]);
}
function techsOf(field, cat) {
  return countBy(frames.filter((f) => fieldOf(f) === field && catOf(f) === cat), techOf).map((x) => x[0]);
}

function validateSelection() {
  if (!FIELDS.includes(S.field)) {
    const best = FIELDS.map((x) => [x, frames.filter((f) => fieldOf(f) === x).length]).sort((a, b) => b[1] - a[1])[0][0];
    S.field = best;
  }
  let cats = catsOf(S.field);
  if (!cats.includes(S.cat)) S.cat = cats[0] || null;
  let techs = S.cat ? techsOf(S.field, S.cat) : [];
  if (!techs.includes(S.tech)) S.tech = techs[0] || null;
  if (S.frame && !frames.some((f) => String(f.savedAt) === S.frame)) S.frame = null;
}

function node(k, id, label, sub, n, sel) {
  return '<button class="node ' + (sel ? "sel" : "") + " " + (n ? "" : "zero") + '" data-k="' + k + '" data-id="' + esc(id) + '" aria-pressed="' + sel + '"><b>' + esc(label) + "</b>" + (sub ? "<small>" + esc(sub) + "</small>" : "") + '<span class="n">' + n + "</span></button>";
}

function palStrip(f) {
  const pal = f.palette || [];
  const sh = f.shares || [];
  if (!pal.length) return "";
  return '<span class="pstrip">' + pal.map((c, i) => '<i style="flex:' + Math.max(0.04, sh[i] || 0.2) + ";background:" + esc(c) + '"></i>').join("") + "</span>";
}

function renderMap() {
  if (!frames.length) {
    $("#map-view").hidden = true;
    $("#cr-view").hidden = true;
    let m = $("#empty-msg");
    if (!m) {
      m = document.createElement("div");
      m.id = "empty-msg";
      m.className = "msg";
      m.textContent = "No frames saved yet. Open a YouTube video and press Alt+S (Editing) or Alt+A (Art direction) to save a frame.";
      $(".wrap").appendChild(m);
    }
    return;
  }
  const old = $("#empty-msg");
  if (old) old.remove();

  validateSelection();
  const cats = catsOf(S.field);
  const techs = S.cat ? techsOf(S.field, S.cat) : [];
  const fr = frames.filter((f) => fieldOf(f) === S.field && catOf(f) === S.cat && techOf(f) === S.tech);

  $("#cols").innerHTML =
    '<div class="col"><span class="mono">01 Field</span>' +
    FIELDS.map((x) => node("field", x, x, x === "Editing" ? "for editors" : "for concepts", cnt((f) => fieldOf(f) === x), x === S.field)).join("") +
    "</div>" +
    '<div class="col"><span class="mono">02 Category</span>' +
    (cats.length ? cats.map((c) => node("cat", c, c, "", cnt((f) => fieldOf(f) === S.field && catOf(f) === c), c === S.cat)).join("") : '<span class="empty">No frames in this field yet.</span>') +
    "</div>" +
    '<div class="col"><span class="mono">03 Technique</span>' +
    (techs.length ? techs.map((t) => node("tech", t, t, "", cnt((f) => fieldOf(f) === S.field && catOf(f) === S.cat && techOf(f) === t), t === S.tech)).join("") : '<span class="empty">Nothing here.</span>') +
    "</div>" +
    '<div class="col"><span class="mono">04 Frames · ' + cnt((f) => fieldOf(f) === S.field && catOf(f) === S.cat && techOf(f) === S.tech) + ' saved</span><div class="fgrid">' +
    fr.map((f) => '<button class="fcard ' + (matchCr(f) ? "" : "dim") + " " + (S.frame === String(f.savedAt) ? "sel" : "") + '" data-k="frame" data-id="' + f.savedAt + '" ' + (matchCr(f) ? "" : 'tabindex="-1"') + ' aria-label="Frame by ' + esc(crOf(f)) + " at " + mmss(f.link) + '"><img src="' + esc(f.image) + '" alt="">' + palStrip(f) + '<span class="fm">' + esc(crOf(f)) + " · " + mmss(f.link) + "</span></button>").join("") +
    "</div></div>";

  renderPanel();
  requestAnimationFrame(drawLines);
}

function drawLines() {
  const inner = $("#inner"), svg = $("#lines");
  if (!inner || !svg || $("#map-view").hidden) return;
  const ir = inner.getBoundingClientRect();
  svg.setAttribute("width", inner.scrollWidth);
  svg.setAttribute("height", inner.scrollHeight);
  const cols = Array.from(document.querySelectorAll("#cols .col"));
  let d = "";
  for (let i = 0; i < 3; i++) {
    const p = cols[i].querySelector(".node.sel");
    if (!p) continue;
    const pr = p.getBoundingClientRect();
    const x1 = pr.right - ir.left, y1 = pr.top + pr.height / 2 - ir.top;
    cols[i + 1].querySelectorAll(i < 2 ? ".node" : ".fcard").forEach((c) => {
      const r = (i < 2 ? c : c.querySelector("img")).getBoundingClientRect();
      const x2 = r.left - ir.left, y2 = r.top + r.height / 2 - ir.top, dx = (x2 - x1) / 2;
      const on = i < 2 ? c.classList.contains("sel") : !c.classList.contains("dim");
      d += '<path class="' + (on ? "on" : "") + '" d="M' + x1 + " " + y1 + "C" + (x1 + dx) + " " + y1 + " " + (x2 - dx) + " " + y2 + " " + x2 + " " + y2 + '"/>';
    });
  }
  svg.innerHTML = d;
}

function renderPanel() {
  const p = $("#panel");
  const crumb = esc(S.field) + " › " + esc(S.cat) + " › " + esc(S.tech);
  const f = S.frame && frames.find((x) => String(x.savedAt) === S.frame);
  if (f) {
    const pal = f.palette || [], sh = f.shares || [];
    p.innerHTML =
      '<div class="row" style="justify-content:space-between"><span class="crumb">' + crumb + '</span><button class="btn-b" id="back">Back</button></div>' +
      '<img class="preview" src="' + esc(f.image) + '" alt="">' +
      '<dl class="kv"><dt>Creator</dt><dd>' + esc(crOf(f)) + "</dd><dt>Source</dt><dd>" + esc(f.title) + " at " + mmss(f.link) +
      "</dd><dt>Category</dt><dd>" + esc(catOf(f)) + "</dd>" + (f.note ? "<dt>Note</dt><dd>" + esc(f.note) + "</dd>" : "") + "</dl>" +
      (pal.length ? '<div class="swatches">' + pal.map((c, i) => '<div class="sw"><i style="background:' + esc(c) + '"></i>' + esc(c.toUpperCase()) + (sh[i] != null ? "<br>" + Math.round(sh[i] * 100) + "%" : "") + "</div>").join("") + "</div>" : "") +
      '<div class="btns"><button class="btn-b" id="open-vid">Open video at this moment</button></div>';
    $("#back").onclick = () => { S.frame = null; renderMap(); };
    $("#open-vid").onclick = () => window.open(watchLink(f.link, leadSeconds), "_blank");
    return;
  }

  const all = frames.filter((x) => fieldOf(x) === S.field && catOf(x) === S.cat && techOf(x) === S.tech);
  const shown = all.filter(matchCr);
  const names = creatorList();
  const per = names.map((n) => [n, all.filter((x) => crOf(x) === n).length]);
  const mx = Math.max(1, ...per.map((x) => x[1]));
  const swatches = Array.from(new Set(shown.flatMap((x) => (x.palette || []).slice(0, 2)))).slice(0, 8);
  const notes = Array.from(new Set(shown.map((x) => (x.note || "").trim()).filter(Boolean))).slice(0, 4);

  p.innerHTML =
    '<span class="crumb">' + crumb + "</span><h2>" + esc(S.tech) + "</h2>" +
    '<div class="row"><span class="big-n">' + shown.length + '</span><span class="mono">frames saved' + (S.cr === "all" ? "" : " from " + esc(S.cr)) + "</span></div>" +
    '<div><div class="mono" style="margin-bottom:8px">Who uses it</div><div class="bars">' +
    per.map((x) => '<div class="bar-r"><span title="' + esc(x[0]) + '">' + esc(x[0]) + '</span><div class="track"><div class="fill" style="width:' + (x[1] / mx) * 100 + "%;background:" + crColor(x[0]) + '"></div></div><span style="text-align:right">' + x[1] + "</span></div>").join("") +
    "</div></div>" +
    (swatches.length ? '<div><div class="mono" style="margin-bottom:8px">Colors from these frames</div><div class="swatches">' + swatches.map((c) => '<div class="sw"><i style="background:' + esc(c) + '"></i>' + esc(c.toUpperCase()) + "</div>").join("") + "</div></div>" : "") +
    (notes.length ? '<div><div class="mono" style="margin-bottom:8px">Your notes</div><ul class="notes">' + notes.map((n) => "<li>" + esc(n) + "</li>").join("") + "</ul></div>" : "") +
    '<p class="empty">Click a frame to see its source, palette and note.</p>';
}

function renderCreators() {
  const names = creatorList();
  const techRows = [];
  FIELDS.forEach((fd) => {
    const inField = frames.filter((f) => fieldOf(f) === fd);
    if (!inField.length) return;
    techRows.push('<tr class="grp"><td colspan="' + (names.length + 2) + '">' + esc(fd) + "</td></tr>");
    catsOf(fd).forEach((cat) => techsOf(fd, cat).forEach((t) => {
      const set = frames.filter((f) => fieldOf(f) === fd && catOf(f) === cat && techOf(f) === t);
      const ns = names.map((n) => set.filter((f) => crOf(f) === n).length);
      const mx = Math.max(...ns);
      techRows.push("<tr><td><b>" + esc(t) + '</b><div class="mono" style="font-size:10px">' + esc(cat) + "</div></td>" +
        ns.map((n, i) => '<td class="c"><button style="--v:' + (mx ? Math.round((n / mx) * 55) : 0) + '" data-z="' + (n ? 0 : 1) + '" data-f="' + esc(fd) + '" data-c="' + esc(cat) + '" data-t="' + esc(t) + '" data-cr="' + esc(names[i]) + '" aria-label="' + esc(names[i]) + ", " + esc(t) + ", " + n + ' frames">' + n + "</button></td>").join("") +
        '<td class="c">' + set.length + "</td></tr>");
    }));
  });
  $("#grid").innerHTML = "<thead><tr><th>Technique</th>" + names.map((n) => '<th style="text-align:center">' + esc(n) + "</th>").join("") + '<th style="text-align:center">All</th></tr></thead><tbody>' + techRows.join("") + "</tbody>";

  $("#profiles").innerHTML = names.map((n) => {
    const mine = frames.filter((f) => crOf(f) === n);
    const top = countBy(mine, techOf)[0];
    const cols = Array.from(new Set(mine.flatMap((f) => (f.palette || []).slice(0, 2)))).slice(0, 8);
    return '<div class="prof"><h3>' + esc(n) + '</h3><div class="mono">' + mine.length + " frames · top technique</div><div><b>" + esc(top[0]) + '</b> <span class="empty">(' + top[1] + " frames)</span></div>" +
      (cols.length ? '<div class="swatches">' + cols.map((c) => '<div class="sw"><i style="background:' + esc(c) + ';width:30px;height:22px"></i></div>').join("") + "</div>" : "") +
      '<button class="btn-b" data-open="' + esc(n) + '" style="align-self:flex-start">Open in map</button></div>';
  }).join("");
}

function renderChips() {
  const names = creatorList();
  if (S.cr !== "all" && !names.includes(S.cr)) S.cr = "all";
  $("#chips").innerHTML = [{ id: "all", name: "All creators", c: "transparent" }].concat(names.map((n) => ({ id: n, name: n, c: crColor(n) })))
    .map((c) => '<button class="chip" data-cr="' + esc(c.id) + '" aria-pressed="' + (S.cr === c.id) + '"><span class="dot" style="background:' + c.c + '"></span>' + esc(c.name) + "</button>").join("");
}

function setView(v) {
  S.view = v;
  $("#v-map").setAttribute("aria-pressed", v === "map");
  $("#v-cr").setAttribute("aria-pressed", v === "cr");
  if (!frames.length) return renderMap();
  $("#map-view").hidden = v !== "map";
  $("#cr-view").hidden = v !== "cr";
  if (v === "map") renderMap(); else renderCreators();
}

function refresh() {
  $("#summary").textContent = frames.length
    ? frames.length + " frames · " + creatorList().length + " creators · " + new Set(frames.map(techOf)).size + " techniques"
    : "";
  renderChips();
  setView(S.view);
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.id === "v-map") return setView("map");
  if (b.id === "v-cr") return setView("cr");
  if (b.dataset.open) { S.cr = b.dataset.open; renderChips(); return setView("map"); }
  if (b.dataset.cr && b.closest("#chips")) { S.cr = b.dataset.cr; renderChips(); return renderMap(); }
  if (b.dataset.t !== undefined && b.dataset.cr !== undefined && b.closest("#grid")) {
    S.field = b.dataset.f; S.cat = b.dataset.c; S.tech = b.dataset.t; S.cr = b.dataset.cr; S.frame = null;
    renderChips();
    return setView("map");
  }
  const k = b.dataset.k;
  if (!k) return;
  if (k === "field") { S.field = b.dataset.id; S.cat = null; S.tech = null; S.frame = null; }
  else if (k === "cat") { S.cat = b.dataset.id; S.tech = null; S.frame = null; }
  else if (k === "tech") { S.tech = b.dataset.id; S.frame = null; }
  else if (k === "frame") { S.frame = S.frame === b.dataset.id ? null : b.dataset.id; }
  renderMap();
});

function load() {
  chrome.storage.local.get({ frames: [], leadSeconds: 0 }, (data) => {
    frames = data.frames;
    leadSeconds = data.leadSeconds;
    refresh();
  });
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.frames) load();
});
window.addEventListener("resize", () => requestAnimationFrame(drawLines));
load();
