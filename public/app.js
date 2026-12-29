const q = (s) => document.querySelector(s),
  fileInput = q("#fileInput"),
  dropzone = q("#dropzone"),
  fileList = q("#fileList"),
  fileCount = q("#fileCount"),
  progress = q("#progressArea"),
  template = q("#fileTemplate"),
  selectAll = q("#selectAll"),
  bulkDownload = q("#bulkDownload"),
  bulkDelete = q("#bulkDelete");
let currentFiles = [];
let isOwner = false;
let renderedFilesSignature = "";
const themeNames = ["dark-theme", "light-theme", "lime-light"];
const themeButtons = [...document.querySelectorAll(".theme-option")];
function applyTheme(theme, persist = true) {
  const selectedTheme = themeNames.includes(theme) ? theme : "light-theme";
  document.documentElement.dataset.theme = selectedTheme;
  for (const button of themeButtons) {
    const selected = button.dataset.themeValue === selectedTheme;
    button.setAttribute("aria-checked", String(selected));
    button.tabIndex = selected ? 0 : -1;
  }
  if (persist) {
    try { localStorage.setItem("lanShareTheme", selectedTheme); } catch {}
  }
}
let savedTheme = "";
try { savedTheme = localStorage.getItem("lanShareTheme") || ""; } catch {}
applyTheme(savedTheme || document.documentElement.dataset.theme, false);
for (const button of themeButtons) {
  button.onclick = () => applyTheme(button.dataset.themeValue);
  button.onkeydown = (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const currentIndex = themeButtons.indexOf(button);
    const direction = event.key === 'ArrowRight' ? 1 : -1;
    const next = themeButtons[(currentIndex + direction + themeButtons.length) % themeButtons.length];
    applyTheme(next.dataset.themeValue);
    next.focus();
  };
}
const sortOrder = document.createElement("select");
const sortOptions = [
  ["newest", "更新日時：新しい順"],
  ["oldest", "更新日時：古い順"],
  ["name-asc", "名前：昇順"],
  ["name-desc", "名前：降順"],
  ["size-desc", "サイズ：大きい順"],
  ["size-asc", "サイズ：小さい順"],
];
for (const [value, label] of sortOptions) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  sortOrder.append(option);
}
sortOrder.id = "sortOrder";
sortOrder.setAttribute("aria-label", "ファイルの並び順");
const sortLabel = document.createElement("label");
sortLabel.className = "sort-control";
sortLabel.append("並び替え ", sortOrder);
const listTools = document.createElement("div");
listTools.className = "list-tools";
fileCount.replaceWith(listTools);
listTools.append(fileCount, sortLabel);
const peerPanel = document.createElement("div");
peerPanel.className = "peer-panel";
peerPanel.hidden = true;
const peerHeading = document.createElement("b");
peerHeading.textContent = "同一LANのPC";
const peerHint = document.createElement("span");
peerHint.textContent = " Electron版を起動したPCを自動検出します";
const peerList = document.createElement("div");
peerList.className = "peer-list";
peerPanel.append(peerHeading, peerHint, peerList);
q(".info").prepend(peerPanel);
let peerSignature = "";
const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif"]);
const videoExtensions = new Set([".mp4", ".webm", ".mov", ".m4v"]);
const audioExtensions = new Set([".mp3", ".wav", ".ogg", ".m4a", ".aac", ".flac"]);
const fileTypeIcons = new Map([
  [".pdf", ["PDF", "pdf"]],
  [".html", ["HTML", "code"]], [".htm", ["HTML", "code"]],
  [".css", ["CSS", "code"]], [".js", ["JS", "code"]], [".ts", ["TS", "code"]],
  [".json", ["JSON", "data"]], [".xml", ["XML", "data"]], [".csv", ["CSV", "data"]],
  [".txt", ["TXT", "text"]], [".md", ["MD", "text"]], [".log", ["LOG", "text"]],
  [".zip", ["ZIP", "archive"]], [".rar", ["RAR", "archive"]], [".7z", ["7Z", "archive"]],
  [".tar", ["TAR", "archive"]], [".gz", ["GZ", "archive"]],
  [".doc", ["DOC", "word"]], [".docx", ["DOCX", "word"]],
  [".xls", ["XLS", "sheet"]], [".xlsx", ["XLSX", "sheet"]],
  [".ppt", ["PPT", "slide"]], [".pptx", ["PPTX", "slide"]],
  [".exe", ["EXE", "app"]], [".msi", ["MSI", "app"]],
  [".psd", ["PSD", "design"]], [".ai", ["AI", "design"]],
]);
let activeAudio = null;
function extension(name) {
  const index = name.lastIndexOf(".");
  return index === -1 ? "" : name.slice(index).toLowerCase();
}
function previewUrl(name) {
  return `/preview/${encodeURIComponent(name)}`;
}
function stopActiveAudio() {
  if (!activeAudio) return;
  activeAudio.audio.pause();
  activeAudio.audio.currentTime = 0;
  activeAudio.button.textContent = "▶";
  activeAudio.button.title = "再生";
  activeAudio = null;
}
function fileTypeIcon(ext) {
  if (fileTypeIcons.has(ext)) {
    const [label, kind] = fileTypeIcons.get(ext);
    return { label, kind };
  }
  return {
    label: ext ? ext.slice(1, 5).toUpperCase() : "FILE",
    kind: "generic",
  };
}
function addFileTypePreview(container, file) {
  const ext = extension(file.name);
  const { label, kind } = fileTypeIcon(ext);
  const card = document.createElement("span");
  card.className = `file-type-card file-type-${kind}`;
  card.title = `${label} ファイル`;
  card.innerHTML = `<b></b><small>FILE</small>`;
  card.querySelector("b").textContent = label;
  container.append(card);
}
function addPreview(container, file) {
  if (file.protected) {
    container.classList.add("protected-preview");
    container.textContent = "🔒";
    container.title = "パスワード保護済み（プレビュー非表示）";
    return;
  }
  const ext = extension(file.name);
  const url = previewUrl(file.name);
  if (imageExtensions.has(ext)) {
    const image = document.createElement("img");
    image.src = url;
    image.alt = `${file.name} のサムネイル`;
    image.loading = "lazy";
    container.append(image);
    return;
  }
  if (videoExtensions.has(ext)) {
    const video = document.createElement("video");
    const segmentSeconds = 5;
    let previewing = false;
    let segmentIndex = 0;
    let duration = 0;
    let segmentStarts = [0];
    let thumbnailTime = 0;
    video.src = url;
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.title = "ポイントして20秒プレビュー（先頭・25%・50%・75%を各5秒）";
    video.addEventListener("loadedmetadata", () => {
      duration = Number.isFinite(video.duration) ? video.duration : 0;
      segmentStarts = [0, duration * 0.25, duration * 0.5, duration * 0.75];
      thumbnailTime = duration * 0.5;
      if (!previewing && thumbnailTime > 0) {
        try { video.currentTime = thumbnailTime; } catch {}
      }
    }, { once: true });
    const advanceSegment = () => {
      segmentIndex += 1;
      if (segmentIndex >= segmentStarts.length) {
        previewing = false;
        video.pause();
        return;
      }
      video.currentTime = segmentStarts[segmentIndex];
      video.play().catch(() => {});
    };
    video.ontimeupdate = () => {
      if (!previewing || !duration) return;
      const segmentEnd = Math.min(
        segmentStarts[segmentIndex] + segmentSeconds,
        duration,
      );
      if (video.currentTime >= segmentEnd) advanceSegment();
    };
    video.onended = () => {
      if (previewing && video.currentTime >= duration - 0.1) advanceSegment();
    };
    container.onmouseenter = () => {
      previewing = true;
      segmentIndex = 0;
      video.currentTime = 0;
      video.play().catch(() => {});
    };
    container.onmouseleave = () => {
      previewing = false;
      video.pause();
      video.currentTime = thumbnailTime;
    };
    container.append(video);
    return;
  }
  if (audioExtensions.has(ext)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "media-audio";
    button.textContent = "▶";
    button.title = "再生";
    button.setAttribute("aria-label", `${file.name} を再生`);
    button.onclick = () => {
      if (activeAudio?.button === button) return stopActiveAudio();
      stopActiveAudio();
      const audio = new Audio(url);
      activeAudio = { audio, button };
      button.textContent = "■";
      button.title = "停止";
      audio.onended = stopActiveAudio;
      audio.onerror = () => {
        stopActiveAudio();
        status("音声を再生できませんでした。");
      };
      audio.play().catch(() => {
        stopActiveAudio();
        status("音声を再生できませんでした。");
      });
    };
    container.append(button);
    return;
  }
  addFileTypePreview(container, file);
}
function createClientId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `client-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
function isTypingTarget(element) {
  return element?.closest?.("input, textarea, select, [contenteditable='true']");
}
function extensionFromMime(type) {
  const map = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "image/avif": ".avif",
  };
  return map[type] || "";
}
function clipboardFileName(file, index) {
  if (file.name) return file.name;
  const timestamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  return `clipboard-${timestamp}-${index + 1}${extensionFromMime(file.type) || ".bin"}`;
}
function filesFromClipboard(event) {
  const clipboard = event.clipboardData;
  if (!clipboard) return [];
  const directFiles = [...clipboard.files]
    .filter((file) => file.size > 0)
    .map((file, index) => file.name ? file : new File([file], clipboardFileName(file, index), { type: file.type }));
  if (directFiles.length) return directFiles;
  return [...clipboard.items]
    .filter((item) => item.kind === "file")
    .map((item) => item.getAsFile())
    .filter((file) => file && file.size > 0)
    .map((file, index) => file.name ? file : new File([file], clipboardFileName(file, index), { type: file.type }));
}
const clientId = sessionStorage.getItem("lanShareClientId") || createClientId();
sessionStorage.setItem("lanShareClientId", clientId);
function heartbeat() {
  return fetch(`/api/heartbeat?id=${encodeURIComponent(clientId)}`, {
    method: "POST",
    cache: "no-store",
    keepalive: true,
  }).catch(() => {});
}
function status(text) {
  const n = document.createElement("div");
  n.className = "status";
  n.textContent = text;
  progress.prepend(n);
  setTimeout(() => n.remove(), 6000);
}
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value >= 10 || unitIndex === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`;
}
function createUploadProgress(files) {
  const panel = document.createElement("section");
  panel.className = "upload-progress";
  panel.setAttribute("aria-live", "polite");
  panel.innerHTML = `
    <div class="upload-progress-head">
      <div>
        <b class="upload-progress-title">アップロード中</b>
        <span class="upload-progress-file"></span>
      </div>
      <strong class="upload-progress-percent">0%</strong>
    </div>
    <div class="upload-progress-track" aria-hidden="true"><span></span></div>
    <div class="upload-progress-meta">
      <span class="upload-progress-bytes">0 B / 0 B</span>
      <span class="upload-progress-count">0 / 0 件</span>
    </div>`;
  const fill = panel.querySelector(".upload-progress-track span");
  const title = panel.querySelector(".upload-progress-title");
  const fileName = panel.querySelector(".upload-progress-file");
  const percent = panel.querySelector(".upload-progress-percent");
  const bytes = panel.querySelector(".upload-progress-bytes");
  const count = panel.querySelector(".upload-progress-count");
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  progress.prepend(panel);
  const update = ({ index = 0, loadedInFile = 0, currentFile = files[0], done = false }) => {
    const completedBytes = files.slice(0, index).reduce((sum, file) => sum + file.size, 0);
    const loaded = Math.min(completedBytes + loadedInFile, totalBytes);
    const ratio = totalBytes ? loaded / totalBytes : 1;
    const value = done ? 100 : Math.max(1, Math.min(99, Math.round(ratio * 100)));
    fill.style.width = `${value}%`;
    title.textContent = done ? "アップロード完了" : "アップロード中";
    fileName.textContent = done ? "" : currentFile?.name || "";
    percent.textContent = `${done ? 100 : value}%`;
    bytes.textContent = `${formatBytes(loaded)} / ${formatBytes(totalBytes)}`;
    count.textContent = `${Math.min(index + (done ? 0 : 1), files.length)} / ${files.length} 件`;
  };
  update({});
  return {
    update,
    finish() {
      update({ index: files.length, loadedInFile: 0, done: true });
      panel.classList.add("is-complete");
      setTimeout(() => panel.remove(), 4000);
    },
    fail(message) {
      panel.classList.add("is-error");
      title.textContent = "アップロード失敗";
      fileName.textContent = message;
    },
  };
}
function createDeleteProgress(names) {
  const panel = document.createElement("section");
  panel.className = "upload-progress delete-progress";
  panel.setAttribute("aria-live", "polite");
  panel.innerHTML = `
    <div class="upload-progress-head">
      <div>
        <b class="upload-progress-title">削除中</b>
        <span class="upload-progress-file"></span>
      </div>
      <strong class="upload-progress-percent">0%</strong>
    </div>
    <div class="upload-progress-track" aria-hidden="true"><span></span></div>
    <div class="upload-progress-meta">
      <span class="upload-progress-bytes">通信中...</span>
      <span class="upload-progress-count">0 / 0 件</span>
    </div>`;
  const fill = panel.querySelector(".upload-progress-track span");
  const title = panel.querySelector(".upload-progress-title");
  const fileName = panel.querySelector(".upload-progress-file");
  const percent = panel.querySelector(".upload-progress-percent");
  const detail = panel.querySelector(".upload-progress-bytes");
  const count = panel.querySelector(".upload-progress-count");
  progress.prepend(panel);
  const update = ({ index = 0, currentName = names[0], done = false }) => {
    const completed = done ? names.length : index;
    const ratio = names.length ? completed / names.length : 1;
    const value = done ? 100 : Math.max(1, Math.min(99, Math.round(ratio * 100)));
    fill.style.width = `${value}%`;
    title.textContent = done ? "削除完了" : "削除中";
    fileName.textContent = done ? "" : currentName || "";
    percent.textContent = `${done ? 100 : value}%`;
    detail.textContent = done ? "削除が完了しました" : "サーバーからの応答を待っています";
    count.textContent = `${done ? names.length : index} / ${names.length} 件`;
  };
  update({});
  return {
    update,
    finish() {
      update({ done: true });
      panel.classList.add("is-complete");
      setTimeout(() => panel.remove(), 4000);
    },
    fail(message) {
      panel.classList.add("is-error");
      title.textContent = "削除失敗";
      fileName.textContent = message;
      detail.textContent = "削除を完了できませんでした";
    },
  };
}
function uploadFileWithProgress(file, password, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload");
    xhr.responseType = "json";
    xhr.setRequestHeader("content-type", "application/octet-stream");
    xhr.setRequestHeader("x-file-name", encodeURIComponent(file.name));
    xhr.setRequestHeader("x-file-password", encodeURIComponent(password));
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded);
    };
    xhr.onload = () => {
      const data = xhr.response || {};
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(file.size);
        resolve(data);
        return;
      }
      reject(Error(data.error || "通信に失敗しました。"));
    };
    xhr.onerror = () => reject(Error("通信に失敗しました。"));
    xhr.onabort = () => reject(Error("アップロードを中断しました。"));
    xhr.send(file);
  });
}
async function json(url, opt) {
  const r = await fetch(url, { cache: "no-store", ...opt });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(d.error || "通信に失敗しました。");
  return d;
}
async function deleteFilesWithProgress(names) {
  if (!names.length) return;
  const deleteProgress = createDeleteProgress(names);
  try {
    for (const [index, name] of names.entries()) {
      deleteProgress.update({ index, currentName: name });
      await json(`/api/files/${encodeURIComponent(name)}`, {
        method: "DELETE",
      });
      deleteProgress.update({ index: index + 1, currentName: name });
    }
    deleteProgress.finish();
    status(`${names.length} 件を削除しました。`);
  } catch (e) {
    deleteProgress.fail(e.message);
    status(e.message);
  } finally {
    await loadFiles();
  }
}
function passwordModal({ title, upload = false }) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "password-modal-overlay";
    const dialog = document.createElement("form");
    dialog.className = "password-modal";
    dialog.innerHTML = `<h2></h2><p class="password-description"></p><label class="protect-toggle"><input type="checkbox"> パスワードで保護する</label><label class="password-field">パスワード<input type="password" maxlength="200" autocomplete="new-password"></label><div class="modal-actions"><button type="button" class="modal-cancel">キャンセル</button><button type="submit" class="modal-submit"></button></div>`;
    dialog.querySelector("h2").textContent = title;
    const toggle = dialog.querySelector(".protect-toggle");
    const checkbox = toggle.querySelector("input");
    const field = dialog.querySelector(".password-field");
    const input = field.querySelector("input");
    const description = dialog.querySelector(".password-description");
    const submit = dialog.querySelector(".modal-submit");
    if (upload) {
      description.textContent = "このファイルにパスワードを設定できます。保護しない場合はそのままアップロードしてください。";
      submit.textContent = "アップロード";
      field.hidden = true;
      checkbox.onchange = () => { field.hidden = !checkbox.checked; if (checkbox.checked) input.focus(); };
    } else {
      description.textContent = "ダウンロードするには設定されたパスワードを入力してください。";
      submit.textContent = "ロック解除してダウンロード";
      toggle.hidden = true;
      checkbox.checked = true;
      input.autocomplete = "current-password";
    }
    const finish = (value) => { overlay.remove(); resolve(value); };
    dialog.querySelector(".modal-cancel").onclick = () => finish(null);
    overlay.onclick = (event) => { if (event.target === overlay) finish(null); };
    dialog.onsubmit = (event) => {
      event.preventDefault();
      const password = checkbox.checked ? input.value : "";
      if (checkbox.checked && !password) { input.setCustomValidity("パスワードを入力してください。"); input.reportValidity(); return; }
      finish(password);
    };
    input.oninput = () => input.setCustomValidity("");
    overlay.append(dialog); document.body.append(overlay);
    if (!upload) input.focus();
  });
}
function triggerDownload(name, token = null) {
  const a = document.createElement("a");
  a.href = `/files/${encodeURIComponent(name)}${token ? `?token=${encodeURIComponent(token)}` : ""}`;
  a.download = name; document.body.append(a); a.click(); a.remove();
}
async function downloadFile(file) {
  if (!file.protected) return triggerDownload(file.name);
  const password = await passwordModal({ title: `${file.name} のロック解除` });
  if (password === null) return;
  const result = await json(`/api/files/${encodeURIComponent(file.name)}/unlock`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }),
  });
  triggerDownload(file.name, result.token);
}
function date(v) {
  return new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(v));
}
function selected() {
  return [...document.querySelectorAll(".select-file:checked")].map(
    (n) => n.dataset.name,
  );
}
function updateSelection() {
  const names = selected(),
    total = currentFiles.length;
  selectAll.checked = total > 0 && names.length === total;
  selectAll.indeterminate = names.length > 0 && names.length < total;
  q("#selectedCount").textContent = `${names.length} 件選択中`;
  bulkDownload.disabled = bulkDelete.disabled = names.length === 0;
}
function sortedFiles(files) {
  const result = [...files];
  const byName = (a, b) =>
    a.name.localeCompare(b.name, "ja", { numeric: true, sensitivity: "base" });
  switch (sortOrder.value) {
    case "oldest":
      return result.sort((a, b) => new Date(a.modifiedAt) - new Date(b.modifiedAt));
    case "name-asc":
      return result.sort(byName);
    case "name-desc":
      return result.sort((a, b) => byName(b, a));
    case "size-desc":
      return result.sort((a, b) => b.size - a.size || byName(a, b));
    case "size-asc":
      return result.sort((a, b) => a.size - b.size || byName(a, b));
    default:
      return result.sort((a, b) => new Date(b.modifiedAt) - new Date(a.modifiedAt));
  }
}
async function loadFiles() {
  const selectedNames = new Set(selected());
  const { files, sharedFolder, owner } = await json(`/api/files?t=${Date.now()}`);
  currentFiles = files;
  isOwner = Boolean(owner);
  q("#sharedFolder").textContent = sharedFolder;
  fileCount.textContent = `合計 ${files.length} 件`;
  const signature = JSON.stringify(
    files.map(({ name, size, modifiedAt, protected: locked }) => [name, size, modifiedAt, locked, isOwner]),
  );
  if (signature === renderedFilesSignature) return updateSelection();
  renderedFilesSignature = signature;
  stopActiveAudio();
  fileList.textContent = "";
  if (!files.length) {
    const e = document.createElement("div");
    e.className = "empty";
    e.textContent = "まだ共有ファイルはありません。";
    fileList.append(e);
    return updateSelection();
  }
  for (const f of sortedFiles(files)) {
    const row = template.content.firstElementChild.cloneNode(true),
      checkbox = row.querySelector(".select-file");
    checkbox.dataset.name = f.name;
    checkbox.setAttribute("aria-label", `${f.name} を選択`);
    checkbox.checked = selectedNames.has(f.name);
    checkbox.onchange = updateSelection;
    addPreview(row.querySelector(".media-preview"), f);
    const heading = row.querySelector("h3");
    heading.textContent = f.name;
    if (f.protected) {
      const badge = document.createElement("span"); badge.className = "protected-badge"; badge.textContent = "🔒 パスワード保護済み"; heading.append(" ", badge);
    }
    row.querySelector(".details").textContent =
      `${f.sizeLabel} ・ ${date(f.modifiedAt)}`;
    row.querySelector(".path").textContent = f.path;
    const a = row.querySelector("a");
    a.removeAttribute("href");
    a.onclick = async (event) => { event.preventDefault(); try { await downloadFile(f); } catch (e) { status(e.message); } };
    const reveal = row.querySelector(".reveal-file");
    reveal.hidden = !isOwner;
    reveal.onclick = async () => {
      try {
        await json(`/api/reveal/${encodeURIComponent(f.name)}`, {
          method: "POST",
        });
        status(`${f.name} の場所を開きました。`);
      } catch (e) {
        status(e.message);
      }
    };
    row.querySelector(".delete-file").onclick = async () => {
      if (confirm(`${f.name} を削除しますか？`)) {
        await deleteFilesWithProgress([f.name]);
      }
    };
    fileList.append(row);
  }
  updateSelection();
}
async function info() {
  const d = await json("/api/info");
  const select = q("#addressSelect");
  const previous = select.value;
  select.replaceChildren();
  for (const url of d.networkUrls) {
    const option = document.createElement("option");
    option.value = option.textContent = url;
    select.append(option);
  }
  select.disabled = !d.networkUrls.length;
  if (d.networkUrls.includes(previous)) select.value = previous;
  if (!d.networkUrls.length) select.add(new Option("LAN用IPアドレスなし", ""));
  q("#sharedFolder").textContent = d.sharedFolder;
  select.onchange = () => showAddress(select.value);
  showAddress(select.value);
}
function showAddress(url) {
  q("#networkUrls").textContent = url || "LAN用IPアドレスなし";
  if (url) {
    const qr = qrcode(0, "M");
    qr.addData(url);
    qr.make();
    q("#qrCode").innerHTML = qr.createSvgTag({
      cellSize: 5,
      margin: 2,
      scalable: true,
    });
    q("#qrUrl").textContent = url;
  } else {
    q("#qrCode").textContent = "LAN用IPアドレスを取得できませんでした。";
    q("#qrUrl").textContent = "";
  }
}
async function loadPeers() {
  const data = await json(`/api/peers?t=${Date.now()}`);
  peerPanel.hidden = !data.enabled;
  if (!data.enabled) return;
  const signature = JSON.stringify([data.self, data.peers]);
  if (signature === peerSignature) return;
  peerSignature = signature;
  peerList.textContent = "";
  const current = document.createElement("button");
  current.type = "button";
  current.className = "peer-button current";
  current.textContent = `${data.self.name}（表示中）`;
  current.disabled = true;
  peerList.append(current);
  for (const peer of data.peers) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "peer-button";
    button.textContent = peer.name;
    button.title = `${peer.name} の共有ファイルを開く`;
    button.onclick = () => location.assign(peer.url);
    peerList.append(button);
  }
  if (!data.peers.length) {
    const waiting = document.createElement("span");
    waiting.className = "peer-waiting";
    waiting.textContent = "ほかのPCを検索中…";
    peerList.append(waiting);
  }
}
async function upload(files) {
  const fileListToUpload = [...files];
  if (!fileListToUpload.length) return;
  const jobs = [];
  let uploadProgress = null;
  try {
    for (const f of fileListToUpload) {
      const password = await passwordModal({ title: `${f.name} をアップロード`, upload: true });
      if (password === null) continue;
      jobs.push({ file: f, password });
    }
    if (!jobs.length) return;
    uploadProgress = createUploadProgress(jobs.map((job) => job.file));
    for (const [index, { file: f, password }] of jobs.entries()) {
      status(`${f.name} をアップロード中...`);
      uploadProgress.update({ index, loadedInFile: 0, currentFile: f });
      await uploadFileWithProgress(f, password, (loaded) => {
        uploadProgress.update({ index, loadedInFile: loaded, currentFile: f });
      });
    }
    uploadProgress.finish();
    status(`${jobs.length} 件のアップロードが完了しました。`);
    await loadFiles();
  } catch (e) {
    uploadProgress?.fail(e.message);
    status(e.message);
  }
}
selectAll.onchange = () => {
  document
    .querySelectorAll(".select-file")
    .forEach((n) => (n.checked = selectAll.checked));
  updateSelection();
};
bulkDelete.onclick = async () => {
  const names = selected();
  if (!names.length || !confirm(`${names.length} 件のファイルを削除しますか？`))
    return;
  await deleteFilesWithProgress(names);
};
bulkDownload.onclick = async () => {
  const names = selected();
  if (!names.length) return;
  status(`${names.length} 件のダウンロードを開始します。`);
  for (const name of names) {
    const file = currentFiles.find((item) => item.name === name);
    if (!file) continue;
    try { await downloadFile(file); } catch (e) { status(e.message); }
    await new Promise((r) => setTimeout(r, 300));
  }
};
fileInput.onchange = () => upload(fileInput.files);
q("#refreshButton").onclick = loadFiles;
sortOrder.onchange = () => {
  renderedFilesSignature = "";
  loadFiles().catch((e) => status(e.message));
};
["dragenter", "dragover"].forEach((x) =>
  dropzone.addEventListener(x, (e) => e.preventDefault()),
);
dropzone.ondrop = (e) => {
  e.preventDefault();
  upload(e.dataTransfer.files);
};
document.addEventListener("paste", (event) => {
  if (isTypingTarget(event.target)) return;
  const files = filesFromClipboard(event);
  if (!files.length) return;
  event.preventDefault();
  status(`${files.length} 件をクリップボードから貼り付けました。`);
  upload(files);
});
if (new URL(location.href).searchParams.has("owner")) history.replaceState(null, "", location.pathname);
heartbeat();
setInterval(heartbeat, 10000);
addEventListener("pagehide", () =>
  navigator.sendBeacon(`/api/disconnect?id=${encodeURIComponent(clientId)}`),
);
Promise.all([info(), loadFiles(), loadPeers()]).catch((e) => status(e.message));
setInterval(() => loadFiles().catch(() => {}), 5000);
setInterval(() => loadPeers().catch(() => {}), 2000);
