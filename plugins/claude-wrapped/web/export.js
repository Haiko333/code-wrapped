// In-browser exports: PNG (story + post) and video, drawn offscreen with drawSlide. Always public
// (project names hidden) unless WRAPPED_STATE.exportPrivate === true (no UI for it in v1).
const FINAL_T = 999; // count-ups done, every element visible
const DOWNLOAD_GAP_MS = 150;
const VIDEO_SLIDE_S = 4;
const VIDEO_FPS = 30;
const VIDEO_MIMES = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'];
const EXPORT_SIZES = { story: [1080, 1920], post: [1080, 1080] };

const exportState = { running: false, cancelled: false, raf: 0 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exportOpts = () => ({ publicMode: window.WRAPPED_STATE.exportPrivate !== true, lang: document.documentElement.lang || window.WRAPPED.stats.lang || 'en' });
const exportYear = () => window.WRAPPED.stats.year;

function makeCanvas(format) {
  const [w, h] = EXPORT_SIZES[format];
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const toBlob = (canvas) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), 'image/png'));

function setExporting(running) {
  exportState.running = running;
  for (const id of ['btn-images', 'btn-video']) {
    const b = document.getElementById(id);
    if (b) b.disabled = running || (id === 'btn-video' && !videoSupported());
  }
}

function videoSupported() {
  return typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream && !!pickMime();
}

function pickMime() {
  return VIDEO_MIMES.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

async function exportImages(format = 'both') {
  if (exportState.running) return;
  setExporting(true);
  try {
    await document.fonts.ready;
    const W = window.WRAPPED;
    const formats = format === 'both' ? ['story', 'post'] : [format];
    const opts = exportOpts();
    for (const [i, id] of W.slides.entries()) {
      for (const f of formats) {
        const canvas = makeCanvas(f);
        drawSlide(canvas.getContext('2d'), id, FINAL_T, f, opts);
        const nn = String(i + 1).padStart(2, '0');
        download(await toBlob(canvas), `wrapped-${exportYear()}-${nn}-${id}-${f}.png`);
        await sleep(DOWNLOAD_GAP_MS);
      }
    }
  } finally {
    setExporting(false);
  }
}

function showProgress(label, i, n, onCancel) {
  const box = document.getElementById('controls');
  let el = document.getElementById('export-progress');
  if (!el) {
    el = document.createElement('span');
    el.id = 'export-progress';
    const text = document.createElement('span');
    text.setAttribute('role', 'status');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.id = 'btn-cancel';
    cancel.textContent = window.WRAPPED.labels['export.cancel'];
    cancel.addEventListener('click', onCancel);
    el.append(text, cancel);
    box.appendChild(el);
  }
  el.firstChild.textContent = label.replace('{i}', i).replace('{n}', n);
}

function showNote(text) {
  let el = document.getElementById('export-note');
  if (!el) {
    el = document.createElement('span');
    el.id = 'export-note';
    el.setAttribute('role', 'status');
    document.getElementById('controls').appendChild(el);
  }
  el.textContent = text;
}

const hideProgress = () => document.getElementById('export-progress')?.remove();

// Resolves when all slides have been drawn for VIDEO_SLIDE_S each, or when cancelled.
function playSlides(ctx, W, opts) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const frame = (now) => {
      try {
        step(now);
      } catch (e) {
        reject(e);
      }
    };
    const step = (now) => {
      const elapsed = (now - start) / 1000;
      const index = Math.floor(elapsed / VIDEO_SLIDE_S);
      if (exportState.cancelled || index >= W.slides.length) return resolve();
      const t = elapsed - index * VIDEO_SLIDE_S;
      drawSlide(ctx, W.slides[index], t, 'story', opts);
      if (typeof drawProgress === 'function') drawProgress(ctx, W.slides, index, t / VIDEO_SLIDE_S);
      showProgress(W.labels['export.progress'], index + 1, W.slides.length, () => { exportState.cancelled = true; });
      exportState.raf = requestAnimationFrame(frame);
    };
    exportState.raf = requestAnimationFrame(frame);
  });
}

async function exportVideo() {
  if (exportState.running || !videoSupported()) return;
  setExporting(true);
  exportState.cancelled = false;
  let rec = null;
  let stream = null;
  try {
    await document.fonts.ready;
    const W = window.WRAPPED;
    const mime = pickMime();
    const canvas = makeCanvas('story');
    const ctx = canvas.getContext('2d');
    drawSlide(ctx, W.slides[0], 0, 'story', exportOpts()); // paint before capture starts
    stream = canvas.captureStream(VIDEO_FPS);
    rec = new MediaRecorder(stream, { mimeType: mime });
    const failed = new Promise((_, reject) => { rec.onerror = (e) => reject(e.error || new Error('recorder error')); });
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise((r) => { rec.onstop = r; });
    rec.start(1000);
    await Promise.race([playSlides(ctx, W, exportOpts()), failed]);
    rec.stop();
    await stopped;
    if (!exportState.cancelled) {
      const ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
      download(new Blob(chunks, { type: mime.split(';')[0] }), `wrapped-${exportYear()}.${ext}`);
    }
  } finally {
    cancelAnimationFrame(exportState.raf);
    if (rec && rec.state !== 'inactive') rec.stop();
    stream?.getTracks().forEach((t) => t.stop());
    hideProgress();
    setExporting(false);
  }
}

// Runs an export; a failure becomes a visible message instead of a silent console error.
async function runExport(fn) {
  document.getElementById('export-note')?.remove();
  try {
    await fn();
  } catch (e) {
    console.error(e);
    showNote(window.WRAPPED.labels['export.failed']);
  }
}

// Called by the player once the control bar exists.
function initExport() {
  const l = window.WRAPPED.labels;
  const images = document.getElementById('btn-images');
  const video = document.getElementById('btn-video');
  for (const b of [images, video]) {
    b.disabled = exportState.running;
    b.title = l['export.hint'];
  }
  images.addEventListener('click', () => runExport(() => exportImages('both')));
  video.addEventListener('click', () => runExport(exportVideo));
  if (!videoSupported()) {
    video.disabled = true;
    video.title = l['export.unsupported'];
    video.setAttribute('aria-label', `${l['btn.video']} — ${l['export.unsupported']}`);
    showNote(l['export.unsupported']);
  }
}
