function getVideoId() {
  return new URLSearchParams(window.location.search).get("v");
}

function getTitle() {
  const h1 = document.querySelector("h1.ytd-watch-metadata yt-formatted-string");
  if (h1 && h1.textContent.trim()) return h1.textContent.trim();
  return document.title.replace(" - YouTube", "");
}

function showToast(message) {
  const toast = document.createElement("div");
  toast.textContent = message;
  toast.style.cssText =
    "position:fixed;top:80px;left:20px;z-index:2147483647;padding:10px 16px;" +
    "background:#111;color:#fff;font-size:15px;border-radius:8px;" +
    "box-shadow:0 2px 10px rgba(0,0,0,0.5);";
  document.body.appendChild(toast);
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

function escapeXml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function copyFrameAndLink(canvas, text) {
  return new Promise((resolve, reject) => {
    try {
      const w = canvas.width;
      const h = canvas.height;
      const fontSize = Math.round(w / 45);
      const textBand = Math.round(fontSize * 2.4);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);

      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ' +
        'width="' + w + '" height="' + (h + textBand) + '" viewBox="0 0 ' + w + " " + (h + textBand) + '">' +
        '<text x="0" y="' + Math.round(fontSize * 1.3) + '" font-family="Inter, Arial, sans-serif" ' +
        'font-size="' + fontSize + '" fill="#ffffff">' + escapeXml(text) + "</text>" +
        '<image x="0" y="' + textBand + '" width="' + w + '" height="' + h + '" ' +
        'xlink:href="' + dataUrl + '"/>' +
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

    const copied = copyFrameAndLink(canvas, watchLink(videoId, seconds)).then(() => true, () => false);

    chrome.storage.local.get({ frames: [] }, (data) => {
      const frames = data.frames;

      const duplicate = frames.some((f) => {
        const p = parseLink(f.link);
        return p.videoId === videoId && Math.abs(p.seconds - seconds) <= 2;
      });

      copied.then((didCopy) => {
        const copyNote = didCopy ? " Image + link copied." : "";

        if (duplicate) {
          showToast("Already saved near this moment, not added again." + copyNote);
          return;
        }

        frames.push({
          image: image,
          title: getTitle(),
          link: "https://youtu.be/" + videoId + "?t=" + seconds,
          savedAt: Date.now(),
          note: "",
          exported: false
        });

        chrome.storage.local.set({ frames: frames }, () => {
          if (chrome.runtime.lastError) {
            showToast("Save failed: " + chrome.runtime.lastError.message);
          } else {
            showToast("Saved ✓ (" + frames.length + " frames)." + copyNote);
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

function addButton() {
  if (document.getElementById("frameref-btn")) return;
  const controls = document.querySelector(".ytp-right-controls");
  if (!controls) return;

  const libraryBtn = makeButton("frameref-library-btn", "FrameRef Library", GRID, () => {
    try {
      chrome.runtime.sendMessage({ type: "open-library" });
    } catch (err) {
      showToast("Extension was reloaded. Refresh this page (F5) and try again.");
    }
  });
  const saveBtn = makeButton("frameref-btn", "Save Frame (Alt+S)", CAMERA, saveFrame);

  controls.prepend(libraryBtn);
  controls.prepend(saveBtn);
}

document.addEventListener("keydown", (e) => {
  if (!e.altKey) return;
  if (e.code !== "KeyS" && e.code !== "KeyL") return;
  const el = document.activeElement;
  const typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
  if (typing) return;
  e.preventDefault();
  if (e.code === "KeyS") saveFrame();
  else copyLinkOnly();
});

setInterval(addButton, 1000);