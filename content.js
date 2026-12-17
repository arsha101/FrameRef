function getVideoId() {
  return new URLSearchParams(window.location.search).get("v");
}

function getTitle() {
  const h1 = document.querySelector("h1.ytd-watch-metadata yt-formatted-string");
  if (h1 && h1.textContent.trim()) return h1.textContent.trim();
  return document.title.replace(" - YouTube", "");
}

function getChannel() {
  const tries = [
    () => document.querySelector("ytd-video-owner-renderer ytd-channel-name a"),
    () => document.querySelector("#owner ytd-channel-name a"),
    () => document.querySelector("#upload-info ytd-channel-name a"),
    () => document.querySelector("ytd-channel-name yt-formatted-string a")
  ];
  for (const t of tries) {
    const el = t();
    if (el && el.textContent.trim()) return el.textContent.trim();
  }
  const meta = document.querySelector('span[itemprop="author"] link[itemprop="name"]');
  if (meta && meta.getAttribute("content")) return meta.getAttribute("content").trim();
  return "";
}

function overlayParent() {
  return document.fullscreenElement || document.body;
}

function showToast(message) {
  const toast = document.createElement("div");
  toast.textContent = message;
  toast.style.cssText =
    "position:fixed;top:80px;left:20px;z-index:2147483647;padding:10px 16px;" +
    "background:#111;color:#fff;font-size:15px;border-radius:8px;" +
    "box-shadow:0 2px 10px rgba(0,0,0,0.5);";
  overlayParent().appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

function parseLink(link) {
  const match = (link || "").match(/youtu\.be\/([^?]+)\?t=(\d+)/);
  if (!match) return { videoId: null, seconds: null };
  return { videoId: match[1], seconds: parseInt(match[2], 10) };
}

function watchLink(videoId, seconds) {
  return "https://www.youtube.com/watch?v=" + videoId + "&t=" + seconds + "s";
}

const CATEGORY_KEYS = [
  ["1", "Heading / Chapter cards"],
  ["2", "Two elements"],
  ["3", "Three elements"],
  ["4", "Multiple elements"],
  ["5", "Map animations"],
  ["6", "Graph animations"],
  ["7", "Text highlight animations"],
  ["8", "Text behind / beside narrator"],
  ["9", "Bar chart"],
  ["0", "Pie chart"],
  ["-", "Talking head"],
  ["=", "Other"]
];

let pickerEl = null;
let pickerTimer = null;
let pickerFor = null;

function closePicker() {
  clearTimeout(pickerTimer);
  window.removeEventListener("keydown", onPickerKey, true);
  if (pickerEl) {
    pickerEl.remove();
    pickerEl = null;
  }
}

function chooseCategory(savedAt, category) {
  closePicker();
  try {
    chrome.storage.local.get({ frames: [] }, (data) => {
      const target = data.frames.find((x) => x.savedAt === savedAt);
      if (!target) return;
      target.category = category;
      target.field = "Editing";
      chrome.storage.local.set({ frames: data.frames }, () => {
        showToast("Category: " + category);
      });
    });
  } catch (err) {
    showToast("Error: " + err.message);
  }
}

function onPickerKey(e) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const el = document.activeElement;
  if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopImmediatePropagation();
    closePicker();
    return;
  }
  const hit = CATEGORY_KEYS.find((c) => c[0] === e.key);
  if (!hit) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  chooseCategory(pickerFor, hit[1]);
}

function showCategoryPicker(savedAt) {
  closePicker();
  pickerFor = savedAt;

  const box = document.createElement("div");
  box.style.cssText =
    "position:fixed;top:130px;left:20px;z-index:2147483647;width:280px;padding:10px;" +
    "background:#111;color:#fff;font:14px Arial,sans-serif;border-radius:10px;" +
    "box-shadow:0 2px 12px rgba(0,0,0,0.6);";
  box.addEventListener("click", (e) => e.stopPropagation());
  box.addEventListener("mousedown", (e) => e.stopPropagation());

  const head = document.createElement("div");
  head.textContent = "Pick a category (Esc to skip)";
  head.style.cssText = "font-weight:bold;margin-bottom:8px;";
  box.appendChild(head);

  CATEGORY_KEYS.forEach((c) => {
    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:10px;align-items:center;padding:4px 6px;border-radius:6px;cursor:pointer;";

    const key = document.createElement("span");
    key.textContent = c[0];
    key.style.cssText = "display:inline-block;width:22px;text-align:center;background:#333;border-radius:4px;";

    const name = document.createElement("span");
    name.textContent = c[1];

    row.appendChild(key);
    row.appendChild(name);
    row.addEventListener("mouseenter", () => (row.style.background = "#2a2a2a"));
    row.addEventListener("mouseleave", () => (row.style.background = "transparent"));
    row.addEventListener("click", () => chooseCategory(savedAt, c[1]));
    box.appendChild(row);
  });

  overlayParent().appendChild(box);
  pickerEl = box;
  window.addEventListener("keydown", onPickerKey, true);
  pickerTimer = setTimeout(closePicker, 10000);
}

const PALETTE_SIZE = 5;
const MERGE_DISTANCE = 16;
const SKIP_BARS = true;

function rgbToLab(r, g, b) {
  const lin = (v) => {
    v /= 255;
    return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92;
  };
  const R = lin(r), G = lin(g), B = lin(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  let z = (B * 0.9505 + G * 0.1192 + R * 0.0193) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function labToRgb(L, a, b) {
  let y = (L + 16) / 116;
  let x = a / 500 + y;
  let z = y - b / 200;
  const inv = (t) => {
    const t3 = t * t * t;
    return t3 > 0.008856 ? t3 : (t - 16 / 116) / 7.787;
  };
  x = inv(x) * 0.95047;
  y = inv(y);
  z = inv(z) * 1.08883;
  const R = x * 3.2406 + y * -1.5372 + z * -0.4986;
  const G = x * -0.9689 + y * 1.8758 + z * 0.0415;
  const B = x * 0.0557 + y * -0.204 + z * 1.057;
  const gam = (v) => {
    v = v > 0.0031308 ? 1.055 * Math.pow(v, 1 / 2.4) - 0.055 : 12.92 * v;
    return Math.max(0, Math.min(255, Math.round(v * 255)));
  };
  return [gam(R), gam(G), gam(B)];
}

function computePalette(source) {
  const sw = source.naturalWidth || source.width;
  const sh = source.naturalHeight || source.height;
  const scale = 96 / Math.max(sw, sh);
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const small = document.createElement("canvas");
  small.width = w;
  small.height = h;
  const ctx = small.getContext("2d");
  ctx.drawImage(source, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;

  let rowStart = 0;
  let rowEnd = h;
  let colStart = 0;
  let colEnd = w;
  if (SKIP_BARS) {
    const rowIsBar = (y) => {
      let sum = 0;
      let max = 0;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const v = Math.max(d[i], d[i + 1], d[i + 2]);
        sum += v;
        if (v > max) max = v;
      }
      return sum / w < 20 && max < 45;
    };
    const colIsBar = (x) => {
      let sum = 0;
      let max = 0;
      for (let y = 0; y < h; y++) {
        const i = (y * w + x) * 4;
        const v = Math.max(d[i], d[i + 1], d[i + 2]);
        sum += v;
        if (v > max) max = v;
      }
      return sum / h < 20 && max < 45;
    };
    const rowLimit = Math.floor(h * 0.2);
    const colLimit = Math.floor(w * 0.3);
    while (rowStart < rowLimit && rowIsBar(rowStart)) rowStart++;
    while (h - rowEnd < rowLimit && rowIsBar(rowEnd - 1)) rowEnd--;
    while (colStart < colLimit && colIsBar(colStart)) colStart++;
    while (w - colEnd < colLimit && colIsBar(colEnd - 1)) colEnd--;
  }

  const lab = [];
  for (let y = rowStart; y < rowEnd; y++) {
    for (let x = colStart; x < colEnd; x++) {
      const i = (y * w + x) * 4;
      lab.push(rgbToLab(d[i], d[i + 1], d[i + 2]));
    }
  }
  if (lab.length === 0) return { palette: ["#000000"], shares: [1] };

  const dist = (a, b) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);

  const mean = [0, 0, 0];
  lab.forEach((p) => {
    mean[0] += p[0];
    mean[1] += p[1];
    mean[2] += p[2];
  });
  mean[0] /= lab.length;
  mean[1] /= lab.length;
  mean[2] /= lab.length;

  let first = 0;
  let firstD = Infinity;
  for (let i = 0; i < lab.length; i++) {
    const dd = dist(lab[i], mean);
    if (dd < firstD) {
      firstD = dd;
      first = i;
    }
  }

  const centers = [lab[first].slice()];
  const nearest = lab.map((p) => dist(p, centers[0]));
  const K = Math.min(8, lab.length);
  while (centers.length < K) {
    let best = 0;
    let bestD = -1;
    for (let i = 0; i < lab.length; i++) {
      if (nearest[i] > bestD) {
        bestD = nearest[i];
        best = i;
      }
    }
    if (bestD <= 0) break;
    const c = lab[best].slice();
    centers.push(c);
    for (let i = 0; i < lab.length; i++) nearest[i] = Math.min(nearest[i], dist(lab[i], c));
  }

  const k = centers.length;
  const labels = new Array(lab.length).fill(0);
  for (let iter = 0; iter < 10; iter++) {
    for (let i = 0; i < lab.length; i++) {
      let bi = 0;
      let bd = Infinity;
      for (let j = 0; j < k; j++) {
        const dd = dist(lab[i], centers[j]);
        if (dd < bd) {
          bd = dd;
          bi = j;
        }
      }
      labels[i] = bi;
    }
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < lab.length; i++) {
      const s = sums[labels[i]];
      s[0] += lab[i][0];
      s[1] += lab[i][1];
      s[2] += lab[i][2];
      s[3]++;
    }
    for (let j = 0; j < k; j++) {
      if (sums[j][3]) centers[j] = [sums[j][0] / sums[j][3], sums[j][1] / sums[j][3], sums[j][2] / sums[j][3]];
    }
  }

  const counts = new Array(k).fill(0);
  labels.forEach((l) => counts[l]++);

  const order = counts
    .map((c, i) => i)
    .filter((i) => counts[i] > 0)
    .sort((a, b) => counts[b] - counts[a]);

  const kept = [];
  order.forEach((i) => {
    const near = kept.find((kp) => dist(kp.center, centers[i]) < MERGE_DISTANCE);
    if (near) near.count += counts[i];
    else kept.push({ center: centers[i], count: counts[i] });
  });
  kept.sort((a, b) => b.count - a.count);

  const chosen = kept.slice(0, PALETTE_SIZE);
  const total = chosen.reduce((s, c) => s + c.count, 0);
  const hex = (v) => v.toString(16).padStart(2, "0");

  return {
    palette: chosen.map((c) => {
      const rgb = labToRgb(c.center[0], c.center[1], c.center[2]);
      return "#" + hex(rgb[0]) + hex(rgb[1]) + hex(rgb[2]);
    }),
    shares: chosen.map((c) => c.count / total)
  };
}

function escapeXml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function copyFrameAndLink(canvas, text, pal) {
  return new Promise((resolve, reject) => {
    try {
      const w = canvas.width;
      const h = canvas.height;
      const fontSize = Math.round(w / 45);
      const smallFont = Math.round(fontSize * 0.8);
      const textBand = Math.round(fontSize * 2.4);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);

      const n = pal.palette.length;
      const gap = Math.round(w * 0.008);
      const chipW = Math.floor((w - gap * (n - 1)) / n);
      const chipH = Math.round(h * 0.09);
      const chipY = textBand + h + Math.round(h * 0.02);
      const hexY = chipY + chipH + Math.round(fontSize * 1.3);
      const pctY = hexY + Math.round(smallFont * 1.5);
      const total = pctY + Math.round(fontSize * 0.5);

      let chips = "";
      let labels = "";
      pal.palette.forEach((hex, i) => {
        const x = i * (chipW + gap);
        chips +=
          '<rect x="' + x + '" y="' + chipY + '" width="' + chipW + '" height="' + chipH + '" fill="' + hex + '"/>';
        labels +=
          '<text x="' + x + '" y="' + hexY + '" font-family="Inter, Arial, sans-serif" ' +
          'font-size="' + fontSize + '" fill="#ffffff">' + hex.toUpperCase() + "</text>";
        labels +=
          '<text x="' + x + '" y="' + pctY + '" font-family="Inter, Arial, sans-serif" ' +
          'font-size="' + smallFont + '" fill="#9a9a9a">' + Math.round(pal.shares[i] * 100) + "%</text>";
      });

      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ' +
        'width="' + w + '" height="' + total + '" viewBox="0 0 ' + w + " " + total + '">' +
        '<text x="0" y="' + Math.round(fontSize * 1.3) + '" font-family="Inter, Arial, sans-serif" ' +
        'font-size="' + fontSize + '" fill="#ffffff">' + escapeXml(text) + "</text>" +
        '<image x="0" y="' + textBand + '" width="' + w + '" height="' + h + '" ' +
        'xlink:href="' + dataUrl + '"/>' +
        chips + labels +
        "</svg>";

      navigator.clipboard.writeText(svg).then(resolve, reject);
    } catch (err) {
      reject(err);
    }
  });
}

function saveFrame() {
  try {
    if (!chrome.runtime || !chrome.runtime.id) {
      showToast("Extension was reloaded. Refresh this page (F5) and try again.");
      return;
    }

    const video = document.querySelector("video");
    const videoId = getVideoId();

    if (!video) { showToast("No video found on this page."); return; }
    if (!videoId) { showToast("Open a normal video (youtube.com/watch?v=...), not a Short or home page."); return; }
    if (!video.videoWidth) { showToast("Video not ready yet. Play it for a second and try again."); return; }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL("image/jpeg", 0.7);
    const seconds = Math.floor(video.currentTime);

    const pal = computePalette(canvas);
    const copied = copyFrameAndLink(canvas, watchLink(videoId, seconds), pal).then(() => true, () => false);

    chrome.storage.local.get({ frames: [] }, (data) => {
      const frames = data.frames;

      const duplicate = frames.some((f) => {
        const p = parseLink(f.link);
        return p.videoId === videoId && Math.abs(p.seconds - seconds) <= 2;
      });

      copied.then((didCopy) => {
        const copyNote = didCopy ? " Frame, link and colors copied." : "";

        if (duplicate) {
          showToast("Already saved near this moment, not added again." + copyNote);
          return;
        }

        const savedAt = Date.now();

        frames.push({
          image: image,
          title: getTitle(),
          creator: getChannel(),
          field: "Editing",
          category: "",
          link: "https://youtu.be/" + videoId + "?t=" + seconds,
          duration: Math.floor(video.duration) || 0,
          savedAt: savedAt,
          note: "",
          exported: false,
          palette: pal.palette,
          shares: pal.shares
        });

        chrome.storage.local.set({ frames: frames }, () => {
          if (chrome.runtime.lastError) {
            showToast("Save failed: " + chrome.runtime.lastError.message);
          } else {
            showToast("Saved ✓ (" + frames.length + " frames)." + copyNote);
            showCategoryPicker(savedAt);
          }
        });
      });
    });
  } catch (err) {
    showToast("Error: " + err.message);
  }
}

function copyLinkOnly() {
  const video = document.querySelector("video");
  const videoId = getVideoId();
  if (!video || !videoId) { showToast("Open a normal video first."); return; }
  const text = watchLink(videoId, Math.floor(video.currentTime));
  navigator.clipboard.writeText(text).then(
    () => showToast("Link copied ✓"),
    () => showToast("Could not copy the link.")
  );
}

function makeIcon(paths) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "24");
  svg.setAttribute("height", "24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "#ffffff");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  paths.forEach((d) => {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  });
  return svg;
}

function makeButton(id, label, paths, handler) {
  const btn = document.createElement("button");
  btn.id = id;
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.className = "ytp-button";
  btn.style.cssText =
    "width:48px;display:inline-flex;align-items:center;justify-content:center;" +
    "cursor:pointer;opacity:0.9;";
  btn.addEventListener("mouseenter", () => (btn.style.opacity = "1"));
  btn.addEventListener("mouseleave", () => (btn.style.opacity = "0.9"));
  btn.appendChild(makeIcon(paths));
  btn.addEventListener("click", handler);
  return btn;
}

const CAMERA = [
  "M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z",
  "M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"
];

const GRID = [
  "M3 3h7v7H3z",
  "M14 3h7v7h-7z",
  "M14 14h7v7h-7z",
  "M3 14h7v7H3z"
];

function openLibrary() {
  try {
    chrome.runtime.sendMessage({ type: "open-library" });
  } catch (err) {
    showToast("Extension was reloaded. Refresh this page (F5) and try again.");
  }
}

function addButton() {
  if (document.getElementById("frameref-btn")) return;
  const controls = document.querySelector(".ytp-right-controls");
  if (!controls) return;

  const libraryBtn = makeButton("frameref-library-btn", "FrameRef Library (Alt+O)", GRID, openLibrary);
  const saveBtn = makeButton("frameref-btn", "Save frame (Alt+S), then pick a category", CAMERA, () => saveFrame());

  controls.prepend(libraryBtn);
  controls.prepend(saveBtn);
}

document.addEventListener("keydown", (e) => {
  if (!e.altKey) return;
  if (e.code !== "KeyS" && e.code !== "KeyL" && e.code !== "KeyO") return;
  const el = document.activeElement;
  const typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
  if (typing) return;
  e.preventDefault();
  if (e.code === "KeyS") saveFrame();
  else if (e.code === "KeyL") copyLinkOnly();
  else openLibrary();
});

setInterval(addButton, 1000);