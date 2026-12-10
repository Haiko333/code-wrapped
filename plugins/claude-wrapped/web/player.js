// Story player: canvas fitted to the viewport, progress bar, tap/keys/hold navigation, control bar.
// Exposes window.WRAPPED_STATE = { publicMode } for the export code (Task 7).
const SLIDE_SECONDS = 6;
const HOLD_MS = 220;
const MAX_DT = 0.1; // seconds; a hidden tab resumes without skipping slides
const PROGRESS = { y: 52, h: 10, gap: 12 };
const STAGE_GAP = 28; // body gap + breathing room under the controls

function drawProgress(ctx, slides, index, frac) {
  const L = LAYOUTS.story;
  const ink = paletteFor(slides[index]).ink;
  const w = (L.W - 2 * L.M - (slides.length - 1) * PROGRESS.gap) / slides.length;
  slides.forEach((_, i) => {
    const x = L.M + i * (w + PROGRESS.gap);
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.3;
    ctx.fillRect(x, PROGRESS.y, w, PROGRESS.h);
    ctx.globalAlpha = 1;
    const fill = i < index ? 1 : i === index ? frac : 0;
    if (fill > 0) ctx.fillRect(x, PROGRESS.y, w * fill, PROGRESS.h);
  });
}

function makeButton(id, text, ariaLabel) {
  const b = document.createElement('button');
  b.type = 'button';
  b.id = id;
  b.textContent = text;
  b.setAttribute('aria-label', ariaLabel);
  return b;
}

function buildControls(W, lang, handlers) {
  const box = document.getElementById('controls');
  const l = W.labels;
  const pub = makeButton('toggle-public', l['btn.public'], l['btn.public']);
  pub.setAttribute('aria-pressed', 'false');
  pub.addEventListener('click', () => {
    const on = pub.getAttribute('aria-pressed') !== 'true';
    pub.setAttribute('aria-pressed', String(on));
    handlers.onPublic(on);
  });
  const play = makeButton('btn-play', l['btn.pause'], l['btn.pause']);
  play.addEventListener('click', handlers.onPlayPause);
  const images = makeButton('btn-images', l['btn.images'], l['btn.images']);
  const video = makeButton('btn-video', l['btn.video'], l['btn.video']);
  images.disabled = true; // enabled by initExport (export.js) when present
  video.disabled = true;
  const langTag = document.createElement('span');
  langTag.className = 'lang';
  langTag.setAttribute('aria-label', `${l['btn.lang']} ${lang.toUpperCase()}`);
  langTag.textContent = lang.toUpperCase();
  box.replaceChildren(play, pub, images, video, langTag);
  if (typeof initExport === 'function') initExport();
  return { setPaused: (p) => { const t = p ? l['btn.play'] : l['btn.pause']; play.textContent = t; play.setAttribute('aria-label', t); } };
}

// Sizes the canvas to the viewport (9:16 above the controls) at device resolution. Returns the logical scale.
function fitCanvas(canvas) {
  const controlsH = document.getElementById('controls').offsetHeight;
  const h = Math.min(innerHeight - controlsH - STAGE_GAP, (innerWidth * 16) / 9);
  const w = (h * 9) / 16;
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  return canvas.width / LAYOUTS.story.W;
}

// tap = left/right half, hold = pause while pressed, ←/→ navigate, space toggles pause
function bindInput(canvas, { go, togglePause, setPaused, isPaused }) {
  let holdTimer = null;
  let held = false;
  let pausedBefore = false;
  const release = () => { clearTimeout(holdTimer); if (held) setPaused(pausedBefore); };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId); // release outside the canvas still ends the hold
    held = false;
    pausedBefore = isPaused();
    holdTimer = setTimeout(() => { held = true; setPaused(true); }, HOLD_MS);
  });
  canvas.addEventListener('pointerup', (e) => {
    release();
    if (held) return;
    const r = canvas.getBoundingClientRect();
    go(e.clientX - r.left < r.width / 2 ? -1 : 1);
  });
  canvas.addEventListener('pointercancel', release);
  window.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return; // leave browser shortcuts alone
    if (e.key === 'ArrowRight') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      togglePause();
    }
  });
}

// Screen-reader text for the canvas: position, slide title, caption.
function slideDescription(W, index) {
  const id = W.slides[index];
  const text = id === 'persona' ? `${W.captions.persona.name}. ${W.captions.persona.description}` : W.captions.slides[id];
  return `${index + 1}/${W.slides.length} · ${W.labels[`slide.${id}`]}. ${text}`;
}

function renderFrame(ctx, W, st, opts) {
  ctx.setTransform(st.scale, 0, 0, st.scale, 0, 0);
  drawSlide(ctx, W.slides[st.index], st.elapsed, 'story', opts);
  drawProgress(ctx, W.slides, st.index, opts.reducedMotion ? 1 : Math.min(1, st.elapsed / SLIDE_SECONDS));
}

function startPlayer() {
  const W = window.WRAPPED;
  const canvas = document.getElementById('stage');
  if (!W || !canvas || !W.slides.length) return;
  const ctx = canvas.getContext('2d');
  const lang = document.documentElement.lang || W.stats.lang || 'en';
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const st = { index: 0, elapsed: 0, last: null, paused: false, scale: 1, dirty: true };
  window.WRAPPED_STATE = { publicMode: false };

  const ui = buildControls(W, lang, {
    onPublic: (on) => { window.WRAPPED_STATE = { ...window.WRAPPED_STATE, publicMode: on }; st.dirty = true; },
    onPlayPause: () => setPaused(!st.paused),
  });

  const setPaused = (p) => { st.paused = p; ui.setPaused(p); };
  const describe = () => canvas.setAttribute('aria-label', slideDescription(W, st.index));

  function go(delta) {
    st.index = Math.min(W.slides.length - 1, Math.max(0, st.index + delta));
    st.elapsed = 0;
    st.dirty = true;
    describe();
  }

  const fit = () => { st.scale = fitCanvas(canvas); st.dirty = true; };

  function frame(now) {
    const dt = st.last === null ? 0 : Math.min(MAX_DT, (now - st.last) / 1000);
    st.last = now;
    const reduced = motion.matches;
    if (!st.paused && !reduced) st.elapsed += dt;
    if (!reduced && st.elapsed >= SLIDE_SECONDS && st.index < W.slides.length - 1) go(1);
    if (!reduced || st.dirty) {
      renderFrame(ctx, W, st, { publicMode: window.WRAPPED_STATE.publicMode, reducedMotion: reduced, lang });
      st.dirty = false;
    }
    requestAnimationFrame(frame);
  }

  bindInput(canvas, { go, togglePause: () => setPaused(!st.paused), setPaused, isPaused: () => st.paused });
  window.addEventListener('resize', fit);
  motion.addEventListener('change', () => { st.dirty = true; });

  canvas.setAttribute('role', 'img');
  fit();
  describe();
  requestAnimationFrame(frame);
}

// Fonts first, or the first frames measure text with fallback metrics.
Promise.all([
  document.fonts.load("400 100px 'Archivo Black'"),
  document.fonts.load('400 40px Figtree'),
  document.fonts.load('800 40px Figtree'),
]).then(() => document.fonts.ready).catch(() => null).then(startPlayer);
