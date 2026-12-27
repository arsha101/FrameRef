const CATEGORIES = [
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

let leadSeconds = 0;
let allFrames = [];
let filterValue = "all";
const selected = new Set();
let delArmed = false;
let delTimer = null;

function fieldOf(f) { return f.field || "Editing"; }

function formatTime(link) {
  const total = parseInt(link.split("?t=")[1], 10) || 0;
  const m = Math.floor(total / 60);
  const s = String(total % 60).padStart(2, "0");
  return m + ":" + s;
}

function watchLink(link, lead) {
  const match = link.match(/youtu\.be\/([^?]+)\?t=(\d+)/);
  if (!match) return link;
  const t = Math.max(0, parseInt(match[2], 10) - (lead || 0));
  return "https://www.youtube.com/watch?v=" + match[1] + "&t=" + t + "s";
}

async function copyImage(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  canvas.getContext("2d").drawImage(img, 0, 0);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

function flash(button, text) {
  const original = button.textContent;
  button.textContent = text;
  setTimeout(() => (button.textContent = original), 1500);
}

function filterFrames(frames) {
  if (filterValue === "all") return frames;
  if (filterValue === "none") return frames.filter((f) => !f.category);
  return frames.filter((f) => f.category === filterValue);
}

function categoryOptions() {
  const extra = Array.from(
    new Set(allFrames.map((f) => f.category).filter((c) => c && CATEGORIES.indexOf(c) === -1))
  ).sort();
  return CATEGORIES.concat(extra);
}

function fillSelect(select, options, current) {
  select.innerHTML = "";
  options.forEach((o) => {
    const opt = document.createElement("option");
    opt.value = o.value;
    opt.textContent = o.label;
    select.appendChild(opt);
  });
  select.value = options.some((o) => o.value === current) ? current : options[0].value;
}

function refreshFilter() {
  const countOf = (c) => allFrames.filter((f) => f.category === c).length;
  const none = allFrames.filter((f) => !f.category).length;
  const options = [
    { value: "all", label: "All categories (" + allFrames.length + ")" },
    { value: "none", label: "Uncategorized (" + none + ")" }
  ].concat(categoryOptions().map((c) => ({ value: c, label: c + " (" + countOf(c) + ")" })));
  fillSelect(document.getElementById("f-category"), options, filterValue);
  filterValue = document.getElementById("f-category").value;
}

function loadAndRender() {
  chrome.storage.local.get({ frames: [], leadSeconds: 0 }, (data) => {
    leadSeconds = data.leadSeconds;
    allFrames = data.frames;
    const ids = new Set(allFrames.map((f) => f.savedAt));
    Array.from(selected).forEach((id) => {
      if (!ids.has(id)) selected.delete(id);
    });
    refreshFilter();
    render(allFrames);
  });
}

function initControls() {
  fillSelect(
    document.getElementById("bulk-category"),
    [{ value: "", label: "Choose category..." }, { value: "__clear", label: "Uncategorized (clear)" }]
      .concat(CATEGORIES.map((c) => ({ value: c, label: c }))),
    ""
  );
  document.getElementById("bulk-category").addEventListener("change", updateToolbar);
  document.getElementById("f-category").addEventListener("change", () => {
    filterValue = document.getElementById("f-category").value;
    render(allFrames);
  });
}

function updateToolbar() {
  const total = allFrames.length;
  const shown = filterFrames(allFrames).length;
  const newCount = allFrames.filter((f) => !f.exported).length;
  const uncategorized = allFrames.filter((f) => !f.category).length;
  const n = selected.size;

  let text;
  if (total === 0) {
    text = "No frames saved yet. Open a YouTube video and press Alt+S.";
  } else {
    text = total + " saved frames, " + newCount + " not exported yet, " + uncategorized + " uncategorized";
    if (shown !== total) text += " (showing " + shown + ")";
  }
  document.getElementById("count").textContent = text;

  const exportNew = document.getElementById("export-new");
  exportNew.textContent = "Export new only (" + newCount + ")";
  exportNew.disabled = newCount === 0;

  const exportSel = document.getElementById("export-selected");
  exportSel.textContent = "Export selected (" + n + ")";
  exportSel.disabled = n === 0;

  document.getElementById("export").disabled = total === 0;
  document.getElementById("mark-exported").disabled = n === 0;
  document.getElementById("mark-new").disabled = n === 0;

  document.getElementById("apply-category").disabled =
    n === 0 || !document.getElementById("bulk-category").value;

  clearTimeout(delTimer);
  delArmed = false;
  const del = document.getElementById("delete-selected");
  del.textContent = "Delete selected (" + n + ")";
  del.disabled = n === 0;
}

function buildSettings() {
  const grid = document.getElementById("grid");
  if (document.getElementById("settings")) return;

  const bar = document.createElement("div");
  bar.id = "settings";
  bar.className = "settings";

  const label = document.createElement("label");
  label.textContent = "Open videos: ";

  const select = document.createElement("select");
  [0, 3, 5, 10].forEach((v) => {
    const option = document.createElement("option");
    option.value = v;
    option.textContent = v === 0 ? "at the exact moment" : v + " seconds early";
    if (v === leadSeconds) option.selected = true;
    select.appendChild(option);
  });
  select.addEventListener("change", () => {
    const value = parseInt(select.value, 10);
    chrome.storage.local.set({ leadSeconds: value }, loadAndRender);
  });

  label.appendChild(select);
  bar.appendChild(label);
  grid.before(bar);
}

function updateFrame(id, patch) {
  chrome.storage.local.get({ frames: [] }, (data) => {
    const target = data.frames.find((x) => x.savedAt === id);
    if (!target) return;
    Object.assign(target, patch);
    chrome.storage.local.set({ frames: data.frames });
  });
}

function render(frames) {
  const grid = document.getElementById("grid");
  buildSettings();
  grid.innerHTML = "";

  const sorted = filterFrames(frames).slice().sort((a, b) => b.savedAt - a.savedAt);

  sorted.forEach((f) => {
    const card = document.createElement("div");
    card.className = "card" + (selected.has(f.savedAt) ? " selected" : "");

    const pick = document.createElement("input");
    pick.type = "checkbox";
    pick.className = "pick";
    pick.checked = selected.has(f.savedAt);
    pick.addEventListener("change", () => {
      if (pick.checked) selected.add(f.savedAt);
      else selected.delete(f.savedAt);
      card.classList.toggle("selected", pick.checked);
      updateToolbar();
    });

    const img = document.createElement("img");
    img.src = f.image;
    img.addEventListener("click", () => window.open(watchLink(f.link, leadSeconds), "_blank"));

    const info = document.createElement("div");
    info.className = "info";

    const title = document.createElement("div");
    title.className = "title";
    title.textContent = f.title;

    const time = document.createElement("div");
    time.className = "time";
    time.textContent = "Timestamp " + formatTime(f.link) + " (click image to open)";

    const linkText = document.createElement("div");
    linkText.className = "time";
    linkText.textContent = watchLink(f.link, leadSeconds);

    const cat = document.createElement("select");
    cat.className = "category";
    fillSelect(
      cat,
      [{ value: "", label: "Uncategorized" }].concat(categoryOptions().map((c) => ({ value: c, label: c }))),
      f.category || ""
    );
    cat.addEventListener("change", () => updateFrame(f.savedAt, { category: cat.value, field: "Editing" }));

    const note = document.createElement("input");
    note.type = "text";
    note.className = "note";
    note.placeholder = "Add a note, e.g. map with animated people";
    note.value = f.note || "";
    note.addEventListener("change", () => updateFrame(f.savedAt, { note: note.value }));

    const actions = document.createElement("div");
    actions.className = "actions";

    const copyImgBtn = document.createElement("button");
    copyImgBtn.className = "copy";
    copyImgBtn.textContent = "Copy image";
    copyImgBtn.addEventListener("click", async () => {
      try {
        await copyImage(f.image);
        flash(copyImgBtn, "Copied ✓");
      } catch (err) {
        flash(copyImgBtn, "Failed");
        console.error(err);
      }
    });

    const copyLinkBtn = document.createElement("button");
    copyLinkBtn.className = "copy";
    copyLinkBtn.textContent = "Copy link";
    copyLinkBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(watchLink(f.link, leadSeconds));
        flash(copyLinkBtn, "Copied ✓");
      } catch (err) {
        flash(copyLinkBtn, "Failed");
        console.error(err);
      }
    });

    const del = document.createElement("button");
    del.className = "delete";
    del.textContent = "Delete";
    let armed = false;
    let timer = null;
    del.addEventListener("click", () => {
      if (!armed) {
        armed = true;
        del.textContent = "Click again to delete";
        timer = setTimeout(() => {
          armed = false;
          del.textContent = "Delete";
        }, 3000);
        return;
      }
      clearTimeout(timer);
      chrome.storage.local.get({ frames: [] }, (data) => {
        const remaining = data.frames.filter((x) => x.savedAt !== f.savedAt);
        selected.delete(f.savedAt);
        chrome.storage.local.set({ frames: remaining }, loadAndRender);
      });
    });

    actions.appendChild(copyImgBtn);
    actions.appendChild(copyLinkBtn);
    actions.appendChild(del);

    info.appendChild(title);
    info.appendChild(time);
    info.appendChild(linkText);
    info.appendChild(cat);
    info.appendChild(note);
    info.appendChild(actions);

    card.appendChild(pick);
    if (f.exported) {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = "Exported";
      card.appendChild(badge);
    }
    card.appendChild(img);
    card.appendChild(info);
    grid.appendChild(card);
  });

  updateToolbar();
}

function exportFrames(pick) {
  chrome.storage.local.get({ frames: [] }, (data) => {
    const list = data.frames.filter(pick);
    if (list.length === 0) return;

    const out = list.map((f, i) => ({
      id: i + 1,
      title: f.title,
      link: watchLink(f.link, 0),
      duration: f.duration || 0,
      note: f.note || "",
      category: f.category || "",
      field: fieldOf(f),
      creator: f.creator || "",
      palette: f.palette || [],
      shares: f.shares || [],
      savedAt: f.savedAt,
      image: f.image
    }));
    const blob = new Blob([JSON.stringify(out)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "frameref-export-" + new Date().toISOString().slice(0, 10) + ".json";
    a.click();
    URL.revokeObjectURL(url);

    const ids = new Set(list.map((f) => f.savedAt));
    data.frames.forEach((f) => {
      if (ids.has(f.savedAt)) f.exported = true;
    });
    chrome.storage.local.set({ frames: data.frames }, loadAndRender);
  });
}

function setExportedFlag(value) {
  chrome.storage.local.get({ frames: [] }, (data) => {
    data.frames.forEach((f) => {
      if (selected.has(f.savedAt)) f.exported = value;
    });
    chrome.storage.local.set({ frames: data.frames }, loadAndRender);
  });
}

function bulkPatch(patch) {
  if (selected.size === 0) return;
  chrome.storage.local.get({ frames: [] }, (data) => {
    data.frames.forEach((f) => {
      if (selected.has(f.savedAt)) Object.assign(f, patch);
    });
    chrome.storage.local.set({ frames: data.frames }, loadAndRender);
  });
}

document.getElementById("select-all").addEventListener("click", () => {
  filterFrames(allFrames).forEach((f) => selected.add(f.savedAt));
  render(allFrames);
});

document.getElementById("select-none").addEventListener("click", () => {
  selected.clear();
  render(allFrames);
});

document.getElementById("export-new").addEventListener("click", () => exportFrames((f) => !f.exported));
document.getElementById("export-selected").addEventListener("click", () => exportFrames((f) => selected.has(f.savedAt)));
document.getElementById("export").addEventListener("click", () => exportFrames(() => true));
document.getElementById("mark-exported").addEventListener("click", () => setExportedFlag(true));
document.getElementById("mark-new").addEventListener("click", () => setExportedFlag(false));

document.getElementById("apply-category").addEventListener("click", () => {
  const select = document.getElementById("bulk-category");
  const value = select.value;
  if (!value) return;
  bulkPatch({ category: value === "__clear" ? "" : value, field: "Editing" });
  select.value = "";
});

document.getElementById("delete-selected").addEventListener("click", () => {
  const btn = document.getElementById("delete-selected");
  if (selected.size === 0) return;
  if (!delArmed) {
    delArmed = true;
    btn.textContent = "Click again to delete " + selected.size;
    delTimer = setTimeout(updateToolbar, 3000);
    return;
  }
  clearTimeout(delTimer);
  delArmed = false;
  chrome.storage.local.get({ frames: [] }, (data) => {
    const remaining = data.frames.filter((f) => !selected.has(f.savedAt));
    selected.clear();
    chrome.storage.local.set({ frames: remaining }, loadAndRender);
  });
});

document.getElementById("import").addEventListener("click", () => {
  document.getElementById("import-file").click();
});

document.getElementById("import-file").addEventListener("change", (e) => {
  const input = e.target;
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const items = JSON.parse(reader.result);
      chrome.storage.local.get({ frames: [] }, (data) => {
        const have = new Set(data.frames.map((f) => f.savedAt));
        let added = 0;
        items.forEach((it) => {
          if (!it.image || have.has(it.savedAt)) return;
          const m = (it.link || "").match(/watch\?v=([^&]+)&t=(\d+)s/);
          const link = m ? "https://youtu.be/" + m[1] + "?t=" + m[2] : it.link || "";
          data.frames.push({
            image: it.image,
            title: it.title || "",
            link: link,
            duration: it.duration || 0,
            savedAt: it.savedAt || Date.now() + added,
            note: it.note || "",
            category: it.category || "",
            field: it.field || "Editing",
            creator: it.creator || "",
            palette: it.palette || [],
            shares: it.shares || [],
            exported: true
          });
          added++;
        });
        chrome.storage.local.set({ frames: data.frames }, () => {
          alert(added + " frames imported");
          loadAndRender();
        });
      });
    } catch (err) {
      alert("Could not read this file.");
    }
    input.value = "";
  };
  reader.readAsText(file);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.frames) loadAndRender();
});

initControls();
loadAndRender();