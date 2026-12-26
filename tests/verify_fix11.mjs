import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

import { combinedChekiSource as indexHtml, photocardJs } from './_cheki_bundle.mjs';

function extractFunctionSource(source, marker) {
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `Marker not found: ${marker}`);
  const braceStart = source.indexOf('{', start);
  assert.notEqual(braceStart, -1, `Opening brace not found for: ${marker}`);

  let depth = 0;
  let i = braceStart;
  const tplExprDepths = [];
  let inSingle = false;
  let inDouble = false;
  let inRegex = false;
  let inRegexClass = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;
  let lastSigChar = '{';

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      i++;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 2;
        continue;
      }
      i++;
      continue;
    }
    if (inSingle) {
      if (!escaped && ch === '\\') escaped = true;
      else if (!escaped && ch === "'") { inSingle = false; lastSigChar = "'"; }
      else escaped = false;
      i++;
      continue;
    }
    if (inDouble) {
      if (!escaped && ch === '\\') escaped = true;
      else if (!escaped && ch === '"') { inDouble = false; lastSigChar = '"'; }
      else escaped = false;
      i++;
      continue;
    }
    if (inRegex) {
      if (!escaped && ch === '\\') { escaped = true; }
      else if (!escaped && ch === '[') { inRegexClass = true; escaped = false; }
      else if (!escaped && ch === ']') { inRegexClass = false; escaped = false; }
      else if (!escaped && !inRegexClass && ch === '/') { inRegex = false; lastSigChar = '/'; }
      else { escaped = false; }
      i++;
      continue;
    }

    const inTemplateText = tplExprDepths.length > 0 && tplExprDepths[tplExprDepths.length - 1] === -1;
    if (inTemplateText) {
      if (!escaped && ch === '\\') { escaped = true; i++; continue; }
      if (!escaped && ch === '`') { tplExprDepths.pop(); lastSigChar = '`'; i++; continue; }
      if (!escaped && ch === '$' && next === '{') {
        tplExprDepths.push(depth + 1);
        depth++;
        lastSigChar = '{';
        i += 2;
        continue;
      }
      escaped = false;
      i++;
      continue;
    }

    if (ch === '/' && next === '/') { inLineComment = true; i += 2; continue; }
    if (ch === '/' && next === '*') { inBlockComment = true; i += 2; continue; }
    if (ch === '/' && '(=,[!:;?{}+-*&|~^%<>'.includes(lastSigChar)) {
      inRegex = true;
      inRegexClass = false;
      escaped = false;
      i++;
      continue;
    }
    if (ch === "'") { inSingle = true; escaped = false; i++; continue; }
    if (ch === '"') { inDouble = true; escaped = false; i++; continue; }
    if (ch === '`') { tplExprDepths.push(-1); i++; continue; }

    if (!/\s/.test(ch)) lastSigChar = ch;

    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      if (tplExprDepths.length > 0 && depth === tplExprDepths[tplExprDepths.length - 1]) {
        tplExprDepths.pop();
        depth--;
        i++;
        continue;
      }
      depth--;
      if (depth === 0) {
        let end = i + 1;
        while (end < source.length && (source[end] === ';' || source[end] === ' ')) end++;
        return source.slice(start, end);
      }
    }
    i++;
  }
  throw new Error(`Unclosed brace for marker: ${marker}`);
}

function makeMockElement(tag = 'DIV', id = '') {
  const classes = new Set();
  const children = [];
  const attrs = {};
  const props = new Map();
  let _innerHTML = '';
  let _textContent = '';

  const el = {
    tagName: String(tag).toUpperCase(),
    id,
    value: '',
    naturalWidth: 0,
    naturalHeight: 0,
    complete: false,
    src: '',
    srcObject: null,
    onloadedmetadata: null,
    onload: null,
    clicked: false,
    style: {
      setProperty(k, v) { props.set(k, String(v)); },
      getPropertyValue(k) { return props.get(k) || ''; },
    },
    dataset: {},
    children,
    parentElement: null,
    classList: {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle: (c, force) => {
        if (force === true) classes.add(c);
        else if (force === false) classes.delete(c);
        else if (classes.has(c)) classes.delete(c);
        else classes.add(c);
      },
      contains: (c) => classes.has(c),
    },
    set className(v) {
      classes.clear();
      String(v || '').split(/\s+/).filter(Boolean).forEach(x => classes.add(x));
    },
    get className() {
      return [...classes].join(' ');
    },
    set innerHTML(v) {
      _innerHTML = String(v ?? '');
      children.length = 0;
    },
    get innerHTML() {
      return _innerHTML;
    },
    set textContent(v) {
      _textContent = String(v ?? '');
      _innerHTML = '';
      children.length = 0;
    },
    get textContent() {
      return _textContent || _innerHTML.replace(/<[^>]+>/g, '');
    },
    getBoundingClientRect: () => ({ width: 360, height: 480, top: 0, left: 0 }),
    appendChild(child) {
      child.parentElement = el;
      children.push(child);
      return child;
    },
    prepend(child) {
      child.parentElement = el;
      children.unshift(child);
      return child;
    },
    insertBefore(child) {
      child.parentElement = el;
      children.unshift(child);
      return child;
    },
    insertAdjacentHTML(_pos, html) {
      _innerHTML += String(html ?? '');
    },
    remove() {},
    click() { el.clicked = true; },
    play: async () => {},
    get firstElementChild() { return children[0] || null; },
    setAttribute(name, val) { attrs[name] = String(val); },
    getAttribute(name) { return attrs[name] ?? null; },
    closest() { return makeMockElement('DIV'); },
    querySelectorAll() { return []; },
    querySelector(sel) {
      if (sel === '.desk-card-img') {
        const img = makeMockElement('IMG');
        el._mockImg = img;
        return img;
      }
      if (sel === '[data-plaque-name="1"]') {
        const m = _innerHTML.match(/data-plaque-name="1"[^>]*>([^<]*)</);
        if (!m) return null;
        if (!el._plaqueNameNode) {
          el._plaqueNameNode = {
            _txt: m[1],
            set textContent(val) {
              this._txt = String(val ?? '');
              _innerHTML = _innerHTML.replace(
                /(data-plaque-name="1"[^>]*>)[^<]*/,
                `$1${this._txt.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')}`
              );
            },
            get textContent() { return this._txt; },
          };
        }
        return el._plaqueNameNode;
      }
      return null;
    },
  };
  return el;
}

function makeCanvasMock() {
  const width = 4;
  const height = 4;
  let pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = 100; pixels[i + 1] = 120; pixels[i + 2] = 80; pixels[i + 3] = 255;
  }
  const ctx = {
    width,
    height,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: 'top',
    textAlign: 'left',
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    quadraticCurveTo() {},
    closePath() {},
    clip() {},
    stroke() {},
    fill() {},
    fillRect() {},
    clearRect() {},
    fillText() {},
    drawImage() {},
    createLinearGradient() { return { addColorStop() {} }; },
    getImageData(x, y, w, h) {
      const len = Math.max(1, w * h * 4);
      if (pixels.length !== len) pixels = new Uint8ClampedArray(len);
      return { width: w, height: h, data: new Uint8ClampedArray(pixels) };
    },
    putImageData(imgData) {
      pixels = new Uint8ClampedArray(imgData.data);
    },
    set filter(val) {
      throw new Error(`Forbidden ctx.filter assignment detected: ${val}`);
    },
    get filter() {
      return 'none';
    },
  };

  const c = makeMockElement('CANVAS');
  c.width = width;
  c.height = height;
  c.getContext = () => ctx;
  c._ctx = ctx;
  c._setPixels = (arr) => { pixels = new Uint8ClampedArray(arr); };
  c._getPixels = () => pixels;
  return c;
}

function createDeferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

// ---------------------------------------------------------------------------
// 1. photocard.js: LUT pixel filters, no ctx.filter, showcase poster dimming,
//    camera async abort/cleanup, and #pcDexRoot dark mode styles & classes
// ---------------------------------------------------------------------------
const pcEls = new Map();
const getPcEl = (id) => {
  if (!pcEls.has(id)) {
    if (id === 'pcDexCleanStyle') return null;
    pcEls.set(id, makeMockElement('DIV', id));
  }
  return pcEls.get(id);
};
const pcHeadChildren = [];
const pageHideListeners = [];
const pcCanvases = [];

let nextPcStreamDef = null;
const pcCtx = vm.createContext({
  showChekiToast: () => {},
  addEventListener: (ev, fn) => { if (ev === 'pagehide') pageHideListeners.push(fn); },
  navigator: {
    mediaDevices: {
      getUserMedia: () => nextPcStreamDef.promise,
    },
  },
  document: {
    readyState: 'complete',
    head: { appendChild: (n) => { if (n?.id) pcEls.set(n.id, n); pcHeadChildren.push(n); return n; } },
    body: { appendChild: () => {} },
    addEventListener: () => {},
    getElementById: (id) => getPcEl(id),
    createElement: (tag) => {
      if (String(tag).toLowerCase() === 'canvas') {
        const cv = makeCanvasMock();
        pcCanvases.push(cv);
        return cv;
      }
      return makeMockElement(tag);
    },
    querySelector: () => null,
    querySelectorAll: () => [],
  },
  localStorage: { getItem: () => null, setItem: () => {} },
  URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
  Blob,
  TextEncoder,
  DataView,
  Uint8Array,
  Uint8ClampedArray,
  Uint32Array,
  ArrayBuffer,
  String,
  Number,
  Math,
  Date,
  Set,
  Map,
  Array,
  Object,
  JSON,
  Promise,
  console,
  setTimeout: () => 0,
  clearTimeout: () => {},
  alert: (msg) => { throw new Error(`Unexpected alert: ${msg}`); },
});
pcCtx.window = pcCtx;
vm.runInContext(photocardJs, pcCtx);
const PCApp = pcCtx.PCApp;

// 1a. applyCanvasPixelFilter LUT checks
{
  const cv = makeCanvasMock();
  cv.width = 2; cv.height = 1;
  cv._setPixels([100, 120, 80, 255, 10, 20, 30, 0]);
  const ok = PCApp.applyCanvasPixelFilter(cv.getContext('2d'), 0, 0, 2, 1, { bright: 125, contrast: 110, grayscale: false });
  assert.equal(ok, true);
  const out = cv._getPixels();
  assert.equal(out[0], Math.round((100 * 1.25 - 127.5) * 1.1 + 127.5));
  assert.equal(out[1], Math.round((120 * 1.25 - 127.5) * 1.1 + 127.5));
  assert.equal(out[2], Math.round((80 * 1.25 - 127.5) * 1.1 + 127.5));
  assert.equal(out[3], 255);
  assert.deepEqual([...out.slice(4, 8)], [10, 20, 30, 0], 'Transparent pixel should remain untouched');
}
{
  const cv = makeCanvasMock();
  cv.width = 2; cv.height = 1;
  cv._setPixels([255, 80, 40, 255, 9, 9, 9, 0]);
  const ok = PCApp.applyCanvasPixelFilter(cv.getContext('2d'), 0, 0, 2, 1, { grayscale: true, bright: 58, contrast: 82 });
  assert.equal(ok, true);
  const out = cv._getPixels();
  const lum = Math.round(0.2126 * 255 + 0.7152 * 80 + 0.0722 * 40);
  const expected = Math.round((lum * 0.58 - 127.5) * 0.82 + 127.5);
  assert.equal(out[0], expected);
  assert.equal(out[1], expected);
  assert.equal(out[2], expected);
  assert.equal(out[3], 255);
  assert.deepEqual([...out.slice(4, 8)], [9, 9, 9, 0], 'Transparent pixel in grayscale should remain untouched');
}

// 1b. renderUnclippedRectCanvas & renderDexShowcasePoster without ctx.filter
{
  PCApp.scanner.img = { width: 200, height: 280 };
  PCApp.scanner.previewImg = PCApp.scanner.img;
  PCApp.scanner.bright = 125;
  PCApp.scanner.contrast = 110;
  PCApp.scanner.rot = 0;
  PCApp.scanner.fineRot = 0;
  PCApp.scanner.scale = 1;
  PCApp.scanner.ox = 0;
  PCApp.scanner.oy = 0;

  const outCanvas = PCApp.renderUnclippedRectCanvas(4, 4, false, false);
  const px = outCanvas._getPixels();
  assert.notEqual(px[0], 100, 'Expected renderUnclippedRectCanvas to filter pixels via LUT');

  // Showcase poster: slot 1 missing (qty:0), slot 2 unlocked (qty:1)
  PCApp.state.seriesList = [{
    id: 's1',
    title: 'Test Series',
    groupCols: 2,
    slots: [
      { idx: 1, member: 'M1', variant: 'A', sampleImg: 'mock://1', qty: 0, rarity: 'N' },
      { idx: 2, member: 'M1', variant: 'B', realImg: 'mock://2', qty: 1, rarity: 'N' },
    ],
  }];
  PCApp.state.activeSeriesId = 's1';
  PCApp.posterCfg.dimMissing = true;
  PCApp.loadImgAsync = async () => ({ width: 200, height: 280 });
  const posterCv = makeCanvasMock();
  pcEls.set('pcShowcasePosterCanvas', posterCv);

  const filterCalls = [];
  const origFilter = PCApp.applyCanvasPixelFilter.bind(PCApp);
  PCApp.applyCanvasPixelFilter = (ctx, x, y, w, h, opts) => {
    filterCalls.push({ grayscale: opts.grayscale, bright: opts.bright, contrast: opts.contrast });
    return origFilter(ctx, x, y, w, h, opts);
  };
  await PCApp.renderDexShowcasePoster();
  assert.equal(filterCalls.length, 1, 'Expected applyCanvasPixelFilter only on missing slot');
  assert.deepEqual(filterCalls[0], { grayscale: true, bright: 58, contrast: 82 });
  PCApp.applyCanvasPixelFilter = origFilter;
}

// 1c. PCApp camera leak tests
{
  const scanModal = getPcEl('pcScanModal');
  scanModal.classList.remove('hidden');
  nextPcStreamDef = createDeferred();
  const trackA = { stopped: false, stop() { this.stopped = true; } };
  const camPromise = PCApp.startLiveCamera();
  // User closes modal while permission prompt pending
  PCApp.closeCardScanner();
  assert(scanModal.classList.contains('hidden'));
  nextPcStreamDef.resolve({ getTracks: () => [trackA] });
  await camPromise;
  assert.equal(trackA.stopped, true, 'PCApp stream resolving after closeCardScanner must be stopped immediately');
  assert.equal(PCApp.liveCamStream, null);
}
{
  // Closing while vid.play() awaits
  const scanModal = getPcEl('pcScanModal');
  scanModal.classList.remove('hidden');
  const vid = getPcEl('pcLiveCamVideo');
  const playDef = createDeferred();
  vid.play = () => playDef.promise;
  nextPcStreamDef = createDeferred();
  const trackB = { stopped: false, stop() { this.stopped = true; } };
  const camPromise = PCApp.startLiveCamera();
  nextPcStreamDef.resolve({ getTracks: () => [trackB] });
  await Promise.resolve();
  await Promise.resolve();
  PCApp.stopLiveCamera();
  playDef.resolve();
  await camPromise;
  assert.equal(trackB.stopped, true, 'PCApp stream resolving play() after stopLiveCamera must be stopped');
  assert.equal(PCApp.liveCamStream, null);
  assert.equal(pageHideListeners.length > 0, true, 'Expected pagehide listener from PCApp.start()');
}

// 1d. PCApp.renderDex dark mode CSS + hook classes
{
  const pcProStyles = pcHeadChildren.find(s => s.id === 'pcDexCleanStyle');
  assert(pcProStyles, 'Expected #pcDexCleanStyle');
  assert(pcProStyles.textContent.includes('body[data-dark="true"] #pcDexRoot'), 'Missing #pcDexRoot dark mode CSS');
  assert(pcProStyles.textContent.includes('.pc-group-card'), 'Missing .pc-group-card rule');
  assert(pcProStyles.textContent.includes('.pc-series-select'), 'Missing .pc-series-select rule');
  assert(pcProStyles.textContent.includes('.pc-filter-pill'), 'Missing .pc-filter-pill rule');

  PCApp.renderDex();
  const dexHtml = getPcEl('pcDexRoot').innerHTML;
  for (const cls of ['pc-dex-header-card', 'pc-series-select', 'pc-dark-surface-btn', 'pc-progress-meta', 'pc-progress-track', 'pc-filter-pill', 'pc-group-card', 'pc-member-title-btn']) {
    assert(dexHtml.includes(cls), `Expected ${cls} in rendered #pcDexRoot HTML`);
  }
}

// ---------------------------------------------------------------------------
// 2. index.html: camera leak, landscape desk flip, inspect back plaque,
//    calendar dark mode classes, and injectProDesignSystemStyles
// ---------------------------------------------------------------------------
const escHtmlSrc = extractFunctionSource(indexHtml, 'function escHtml(str)');
const startCameraSrc = extractFunctionSource(indexHtml, 'async function startCameraStream()');
const stopCameraSrc = extractFunctionSource(indexHtml, 'function stopCameraStream()');
const closeCameraSrc = extractFunctionSource(indexHtml, 'function closeLiveCameraScanner()');
const switchCameraSrc = extractFunctionSource(indexHtml, 'function switchCameraFacing()');
const renderCalendarSrc = extractFunctionSource(indexHtml, 'function renderCalendar()');
const getW = extractFunctionSource(indexHtml, 'function getDeskCardBaseWidth(card)');
const getH = extractFunctionSource(indexHtml, 'function getDeskCardBaseHeight(card)');
const renderDeskSrc = extractFunctionSource(indexHtml, 'function renderDesk()');
const injectProSrc = extractFunctionSource(indexHtml, 'function injectProDesignSystemStyles()');
const openInspectSrc = extractFunctionSource(indexHtml, 'function openInspectModal(id)');
const applyInspectProSrc = extractFunctionSource(indexHtml, 'function applyInspectModalProDesign()');
const cycleHoloSrc = extractFunctionSource(indexHtml, 'window.cycleSleeveHoloMode = function()');
const smoothPerfStyleSrc = extractFunctionSource(indexHtml, 'function injectSmoothPerformanceStyles()');

const idxEls = new Map();
const getIdxEl = (id) => {
  if (!idxEls.has(id)) {
    if (id === 'chekiSmoothPerfStyle' || id === 'chekiProDesignStyle') return null;
    idxEls.set(id, makeMockElement('DIV', id));
  }
  return idxEls.get(id);
};
const idxHeadChildren = [];
let nextIdxStreamDef = null;

const idxCtx = vm.createContext({
  CHEKI_SHORT_SIDE_PX: 145,
  CHEKI_LONG_SIDE_PX: 215,
  cameraStream: null,
  _cameraStreamReqSeq: 0,
  useFrontCamera: false,
  liveGlareInterval: null,
  currentCameraZoom: 1,
  hardwareZoomSupported: false,
  dualShotEnabled: false,
  dualShotFirstCanvas: null,
  calYear: 2026,
  calMonth: 11,
  cards: [
    { id: 1, member: '花音 <3', date: '2026-12-06', locationName: 'Spotify O-WEST', note: 'hi', image: 'mock://1', albums: ['預設'], isLandscape: true, deskFlipped: true },
    { id: 2, member: "O'Brien", date: '2026-12-07', locationName: '', note: 'yo', image: 'mock://2', albums: ['預設'], isLandscape: false, deskFlipped: true },
  ],
  inspectingCardId: null,
  selectedDeskCardId: null,
  deskBgConfig: { defaultCardScale: 100 },
  currentSleeveHoloMode: 1,
  localStorage: { getItem: () => '1', setItem: () => {} },
  navigator: {
    mediaDevices: {
      getUserMedia: () => nextIdxStreamDef.promise,
    },
  },
  document: {
    head: { appendChild: (n) => { if (n?.id) idxEls.set(n.id, n); idxHeadChildren.push(n); return n; } },
    getElementById: (id) => getIdxEl(id),
    createElement: (tag) => makeMockElement(tag),
  },
  setCameraZoom: () => {},
  startLiveGlareCheckLoop: () => { idxCtx.liveGlareInterval = 123; },
  cardMatchesSearchQuery: () => true,
  renderCalendarDayCards: () => {},
  applyDeskBgVisuals: () => {},
  getContrastTextColor: () => '#FFFFFF',
  attachDeskCardInteractions: () => {},
  saveCardToDB: () => {},
  renderInspectAlbumBadges: () => {},
  getCardAlbums: () => ['預設'],
  setInterval,
  clearInterval,
  Number,
  Math,
  Date,
  Array,
  String,
  encodeURIComponent,
  Promise,
});
idxCtx.window = idxCtx;

const idxSources = [
  escHtmlSrc,
  startCameraSrc,
  stopCameraSrc,
  closeCameraSrc,
  switchCameraSrc,
  renderCalendarSrc,
  getW,
  getH,
  renderDeskSrc,
  injectProSrc,
  smoothPerfStyleSrc,
  openInspectSrc,
  applyInspectProSrc,
  cycleHoloSrc,
].join('\n\n');
vm.runInContext(idxSources, idxCtx);

// 2a. Cheki live camera leak checks
{
  const camModal = getIdxEl('liveCameraModal');
  camModal.classList.remove('hidden');
  nextIdxStreamDef = createDeferred();
  const track1 = { stopped: false, stop() { this.stopped = true; } };
  const p = idxCtx.startCameraStream();
  idxCtx.closeLiveCameraScanner();
  nextIdxStreamDef.resolve({ getTracks: () => [track1] });
  await p;
  assert.equal(track1.stopped, true, 'Cheki stream resolving after closeLiveCameraScanner must stop');
  assert.equal(idxCtx.cameraStream, null);
  assert.equal(idxCtx.liveGlareInterval, null);
}
{
  const camModal = getIdxEl('liveCameraModal');
  camModal.classList.remove('hidden');
  const d1 = createDeferred();
  const d2 = createDeferred();
  const t1 = { stopped: false, stop() { this.stopped = true; } };
  const t2 = { stopped: false, stop() { this.stopped = true; } };
  nextIdxStreamDef = d1;
  const p1 = idxCtx.startCameraStream();
  nextIdxStreamDef = d2;
  idxCtx.switchCameraFacing();
  d1.resolve({ getTracks: () => [t1] });
  d2.resolve({ getTracks: () => [t2] });
  await p1;
  await Promise.resolve();
  assert.equal(t1.stopped, true, 'Stale camera stream from rapid switchCameraFacing must be stopped');
  assert.equal(t2.stopped, false, 'Latest camera stream must remain active');
  idxCtx.stopCameraStream();
  assert.equal(t2.stopped, true);
}

// 2b. Landscape desk card flip & CSS ratio
{
  idxCtx.renderDesk();
  const layer = getIdxEl('deskCardsLayer');
  assert.equal(layer.children.length, 2);
  const landEl = layer.children[0];
  const portEl = layer.children[1];
  assert.equal(landEl.dataset.landscape, '1');
  assert.equal(portEl.dataset.landscape, '0');
  landEl._mockImg.naturalWidth = 800;
  landEl._mockImg.naturalHeight = 500;
  landEl._mockImg.onload();
  assert.equal(landEl.style.getPropertyValue('--desk-card-ratio'), '1.6000');

  idxCtx.injectSmoothPerformanceStyles();
  const smoothStyle = idxHeadChildren.find(s => s.id === 'chekiSmoothPerfStyle');
  assert(smoothStyle, 'Expected #chekiSmoothPerfStyle');
  assert(smoothStyle.textContent.includes('[data-landscape="1"]'), 'Missing landscape flip rule');
  assert(smoothStyle.textContent.includes('86 / 54'), 'Missing landscape 86/54 aspect-ratio fallback');
  assert(smoothStyle.textContent.includes('--desk-card-ratio'), 'Missing --desk-card-ratio');
}

// 2c. Inspect back CHEKIPOCKET MEMORY plaque lifecycle
{
  const memberEl = getIdxEl('inspectBackMember');
  idxCtx.applyInspectModalProDesign();
  assert(memberEl.innerHTML.includes('CHEKIPOCKET MEMORY'));

  const openWrapped = (id) => { idxCtx.openInspectModal(id); idxCtx.applyInspectModalProDesign(); };
  openWrapped(1);
  assert.equal((memberEl.innerHTML.match(/CHEKIPOCKET MEMORY/g) || []).length, 1, 'Plaque missing after openInspectModal(1)');
  assert(memberEl.innerHTML.includes('✒️ 花音 &lt;3'));

  idxCtx.cycleSleeveHoloMode();
  assert.equal((memberEl.innerHTML.match(/CHEKIPOCKET MEMORY/g) || []).length, 1, 'Plaque double-wrapped on cycleSleeveHoloMode');

  openWrapped(2);
  assert.equal((memberEl.innerHTML.match(/CHEKIPOCKET MEMORY/g) || []).length, 1, 'Plaque missing after openInspectModal(2)');
  assert(memberEl.innerHTML.includes('✒️ O&#39;Brien'));
}

// 2d. Calendar & dark mode CSS rules
{
  idxCtx.renderCalendar();
  const days = getIdxEl('calendarDays').children;
  const activeDayCells = days.filter(d => d.classList.contains('cal-day-active'));
  const allDayCells = days.filter(d => d.classList.contains('cal-day-cell'));
  assert(allDayCells.length === 31, `Expected 31 cal-day-cell nodes, got ${allDayCells.length}`);
  assert(activeDayCells.length === 2, `Expected 2 active calendar days, got ${activeDayCells.length}`);

  idxCtx.injectProDesignSystemStyles();
  const proStyle = idxHeadChildren.find(s => s.id === 'chekiProDesignStyle');
  assert(proStyle, 'Expected #chekiProDesignStyle');
  for (const snippet of [
    'body[data-dark="true"] #calendarDays .cal-day-cell',
    'body[data-dark="true"] #tab-stats',
    'body[data-dark="true"] #tab-stats #topOshiHighlightCard',
    'body[data-dark="true"] #idolStatsLeaderboard',
    '[class*="bg-zinc-200/80"]',
  ]) {
    assert(proStyle.textContent.includes(snippet), `Missing dark-mode CSS snippet: ${snippet}`);
  }
  assert(!/\.(?:bg|border|text)-[a-z0-9-]+\/[0-9]+/.test(proStyle.textContent), 'Invalid unescaped slash in CSS class selector');
}

console.log('ALL_FIX11_NODE_ASSERTIONS_PASSED');
