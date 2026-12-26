import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

import { photocardJs, loadChekiModuleScripts, combinedChekiSource } from './_cheki_bundle.mjs';

const html = combinedChekiSource;
const pcJs = photocardJs;

// 1. Static assertions: no JPEG 1.0, no removed wrappers
assert.equal(/image\/jpeg['"],\s*1\.0/.test(html), false, 'Cheki JS modules still contain image/jpeg 1.0');
assert.equal(/image\/jpeg['"],\s*1\.0/.test(pcJs), false, 'photocard.js still contains image/jpeg 1.0');
assert.equal(html.includes('_wrappedRemasterSave'), false, '_wrappedRemasterSave must be removed');
assert.equal(html.includes('_wrappedMemoryLean'), false, '_wrappedMemoryLean must be removed');

// Load classic ./js/cheki-*.js modules in document order
const targetScripts = loadChekiModuleScripts().map(m => m.code);
assert.equal(targetScripts.length, 8, 'Expected 8 Cheki JS module scripts in index.html');

function makeElement(id = '', initialValue = '') {
  const cls = new Set();
  const children = [];
  const el = {
    id,
    value: initialValue,
    checked: false,
    disabled: false,
    textContent: '',
    innerHTML: '',
    dataset: {},
    style: { setProperty() {}, removeProperty() {} },
    attributes: {},
    classList: {
      add(...c) { c.forEach(x => cls.add(x)); },
      remove(...c) { c.forEach(x => cls.delete(x)); },
      toggle(c, force) {
        if (force === undefined) { if (cls.has(c)) cls.delete(c); else cls.add(c); }
        else if (force) cls.add(c); else cls.delete(c);
      },
      contains(c) { return cls.has(c); }
    },
    setAttribute(k, v) { el.attributes[k] = v; },
    removeAttribute(k) { delete el.attributes[k]; if (k === 'src') delete el.src; },
    appendChild(c) { children.push(c); return c; },
    prepend(c) { children.unshift(c); return c; },
    insertBefore(c) { children.unshift(c); return c; },
    addEventListener() {},
    closest() { return null; },
    querySelector() { return makeElement(); },
    querySelectorAll() { return []; },
    remove() {},
    scrollTo() {},
    click() {},
    focus() {},
    children
  };
  return el;
}

const domElements = new Map();
function ensureEl(id, val = '') {
  if (!domElements.has(id)) domElements.set(id, makeElement(id, val));
  else if (val !== undefined && val !== '') domElements.get(id).value = val;
  return domElements.get(id);
}

for (const [id, val] of [
  ['cardMemberInput', '測試成員'],
  ['cardDateInput', '2026-12-06'],
  ['cardLocationInput', ''],
  ['cardNoteInput', '筆記'],
  ['cardPriceAmountInput', '1500'],
  ['cardPriceCurrencySelect', 'JPY'],
  ['editCardModal', ''],
  ['editPreviewImg', ''],
  ['cropTargetImg', ''],
  ['previewContainer', ''],
  ['modalTitle', ''],
  ['quickMemberSuggestions', ''],
  ['selectedColorNameBadge', ''],
  ['customBackColorInput', '#60A5FA'],
  ['cleanCacheBtn', ''],
  ['storageUsageText', ''],
  ['storageUsageBar', ''],
  ['storagePersistBadge', '']
]) {
  ensureEl(id, val);
}

const storageMap = new Map();
const fakeLocalStorage = {
  getItem: k => (storageMap.has(k) ? storageMap.get(k) : null),
  setItem: (k, v) => storageMap.set(k, String(v)),
  removeItem: k => storageMap.delete(k),
  key: i => [...storageMap.keys()][i] || null,
  get length() { return storageMap.size; }
};

let dbWriteCalls = 0;
let batchWriteCalls = 0;
let lastBatchSaved = null;
const dbStoreCards = new Map();
const dbStoreSeries = new Map();

function createMockCanvas() {
  const ctx = {
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
    fillStyle: '#000',
    fillRect() {},
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    quadraticCurveTo() {},
    closePath() {},
    clip() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    drawImage() {},
    stroke() {},
    fill() {}
  };
  return {
    width: 630,
    height: 880,
    getContext: () => ctx,
    toDataURL: (mime = 'image/png', q = 0.92) => `data:${mime};q=${q};base64,MOCKDATA_${mime}_${q}`,
    toBlob: (cb, mime = 'image/png') => cb(new Blob([`MOCKBLOB_${mime}`], { type: mime }))
  };
}

const sandbox = {
  console,
  Math,
  Date,
  performance: globalThis.performance,
  Set,
  Map,
  Array,
  Object,
  Number,
  String,
  Boolean,
  JSON,
  Promise,
  RegExp,
  Error,
  Uint8Array,
  Uint8ClampedArray,
  Float32Array,
  Blob,
  File: class MockFile {
    constructor(parts, name, opts = {}) { this.parts = parts; this.name = name; this.type = opts.type || ''; }
  },
  FileReader: class MockFileReader {
    readAsDataURL() {}
  },
  TextDecoder,
  ImageData: class MockImageData {
    constructor(data, w, h) { this.data = data; this.width = w; this.height = h; }
  },
  IntersectionObserver: class MockIntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
  MutationObserver: class MockMutationObserver {
    observe() {}
    disconnect() {}
  },
  ResizeObserver: class MockResizeObserver {
    observe() {}
    disconnect() {}
  },
  Image: class MockImage {
    set src(v) {
      this._src = v;
      this.naturalWidth = 600;
      this.naturalHeight = 900;
      this.width = 600;
      this.height = 900;
      if (this.onload) Promise.resolve().then(() => this.onload());
    }
    get src() { return this._src || ''; }
  },
  location: { href: 'http://localhost:8080/', origin: 'http://localhost:8080', hostname: 'localhost' },
  document: {
    readyState: 'complete',
    head: makeElement('head'),
    documentElement: makeElement('html'),
    body: makeElement('body'),
    getElementById: id => domElements.get(id) || null,
    createElement: tag => (tag === 'canvas' ? createMockCanvas() : makeElement(tag)),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {}
  },
  localStorage: fakeLocalStorage,
  sessionStorage: fakeLocalStorage,
  navigator: {
    storage: { estimate: async () => ({ usage: 5 * 1024 * 1024, quota: 1024 * 1024 * 1024 }) }
  },
  matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }),
  alert: msg => { sandbox._lastAlert = msg; },
  confirm: () => true,
  URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
  addEventListener: () => {},
  removeEventListener: () => {},
  setInterval: () => 1,
  clearInterval: () => {},
  setTimeout: (fn, ms) => {
    // Capture scheduled timeout hooks by delay so we can invoke wrapper plugins deterministically
    sandbox._timeouts.push({ fn, ms });
    return sandbox._timeouts.length;
  },
  clearTimeout: () => {},
  requestAnimationFrame: () => 1,
  _timeouts: []
};
sandbox.window = sandbox;
sandbox.self = sandbox;

const ctx = vm.createContext(sandbox);

sandbox.indexedDB = {
  open: () => {
    const req = {};
    Promise.resolve().then(() => {
      if (req.onsuccess) req.onsuccess({ target: { result: {
        objectStoreNames: { contains: () => true },
        close() {},
        onversionchange: null,
        onclose: null,
        transaction: () => ({
          objectStore: () => ({
            getAll: () => { const r = {}; Promise.resolve().then(() => r.onsuccess?.({ target: { result: [] } })); return r; },
            get: () => { const r = {}; Promise.resolve().then(() => r.onsuccess?.({ target: { result: null } })); return r; },
            put: () => ({}),
            delete: () => ({})
          }),
          oncomplete: null,
          onerror: null,
          onabort: null
        })
      } } });
    });
    return req;
  }
};

for (const code of targetScripts) {
  vm.runInContext(code, ctx);
}

if (sandbox.ChekiBootstrap && !sandbox.ChekiBootstrap.isReady()) {
  sandbox.ChekiBootstrap.runAll();
}

// Execute any remaining delayed timeout hooks that are safe in sandbox
for (const t of [...sandbox._timeouts]) {
  if (typeof t.fn === 'function' && t.ms >= 100 && t.ms <= 850) {
    try { await t.fn(); } catch (_) {}
  }
}

// Also run photocard.js so PCApp is loaded into sandbox
vm.runInContext(pcJs, ctx);
// Run delayed PCApp startup if queued
for (const t of [...sandbox._timeouts]) {
  if (typeof t.fn === 'function' && t.ms > 800 && t.ms <= 1000) {
    try { await t.fn(); } catch (_) {}
  }
}
sandbox.setTimeout = globalThis.setTimeout;
sandbox.clearTimeout = globalThis.clearTimeout;
sandbox.fireCheerConfetti = () => {};

// Spy on Cheki DB writes after plugins wrapped saveCard
sandbox.saveCardToDB = async (card) => {
  dbWriteCalls++;
  dbStoreCards.set(String(card.id), JSON.parse(JSON.stringify(card)));
  return true;
};
sandbox.saveCardsBatchToDB = async (list, opts) => {
  batchWriteCalls++;
  lastBatchSaved = list.map(c => JSON.parse(JSON.stringify(c)));
  list.forEach(c => dbStoreCards.set(String(c.id), JSON.parse(JSON.stringify(c))));
  return true;
};
sandbox.updateHeaderStats = () => {};
sandbox.renderSearchQuickTags = () => {};
sandbox.renderCurrentTab = () => {};
sandbox.renderEditAlbumPills = () => {};
sandbox.populateMemberSuggestions = () => {};
sandbox.renderQuickVenuePills = () => {};
sandbox.clearEditLocationPin = () => {};
sandbox.toggleEditMapPicker = () => {};
sandbox.closeInspectModal = () => {};
sandbox.showChekiToast = (msg) => { sandbox._lastToast = msg; };
sandbox.triggerHaptic = () => {};
sandbox.getCurrentFilterConfig = () => sandbox._mockFilterCfg;
sandbox.initFilterHistory = (cfg) => { sandbox._initedFilter = JSON.parse(JSON.stringify(cfg)); };

// --- Test A: Neutral filter saveCard -> 1 DB write, 1 base64 image field, no baseImage/uncropped/preRemasterOriginal, closes & clears RAM buffers ---
sandbox._mockFilterCfg = { sharpen: 0, deglare: 0, brightness: 100, contrast: 100 };
vm.runInContext(`
  editingCardId = null;
  editingSelectedAlbums = new Set(['預設相簿']);
  editingChekiTags = new Set(['signed', 'solo']);
  rawUploadDataUrl = 'data:image/jpeg;base64,RAW_IMG';
  uncroppedOriginalDataUrl = 'data:image/jpeg;base64,RAW_IMG';
  currentUploadDataUrl = 'data:image/jpeg;base64,RAW_IMG';
  _remasterMode = 1;
  _preRemasterTrueOriginal = 'data:image/jpeg;base64,PRE_ORIG';
`, ctx);
dbWriteCalls = 0;
const saveOk1 = await sandbox.saveCard();
assert.equal(saveOk1, true, 'saveCard with neutral filter should return true');
assert.equal(dbWriteCalls, 1, `Expected 1 DB write per saveCard, got ${dbWriteCalls}`);

const savedCard1 = [...dbStoreCards.values()][0];
assert.equal(savedCard1.image, 'data:image/jpeg;base64,RAW_IMG');
assert.equal('baseImage' in savedCard1, false, 'baseImage should be omitted when filterConfig is neutral');
assert.equal('uncroppedImage' in savedCard1, false, 'uncroppedImage must not be saved');
assert.equal('preRemasterOriginal' in savedCard1, false, 'preRemasterOriginal must not be saved');
assert.deepEqual(Array.from(savedCard1.chekiTags), ['signed', 'solo']);
assert.equal(savedCard1.isRemastered, true);
assert.equal(savedCard1.remasterMode, 1);
assert.equal(savedCard1.priceAmount, 1500);
assert.equal(savedCard1.priceCurrency, 'JPY');

// Verify closeEditModal cleared globals & img srcs
assert.equal(vm.runInContext('rawUploadDataUrl', ctx), '');
assert.equal(vm.runInContext('currentUploadDataUrl', ctx), '');
assert.equal(vm.runInContext('uncroppedOriginalDataUrl', ctx), '');
assert.equal(vm.runInContext('_preRemasterTrueOriginal', ctx), '');
assert.equal('src' in domElements.get('editPreviewImg').attributes, false);

// --- Test B: Non-neutral filter saveCard -> 1 DB write, preserves distinct baseImage & filterConfig ---
sandbox._mockFilterCfg = { sharpen: 0, deglare: 0, brightness: 118, contrast: 105 };
vm.runInContext(`
  editingCardId = null;
  editingSelectedAlbums = new Set(['預設相簿']);
  rawUploadDataUrl = 'data:image/jpeg;base64,DISTINCT_BASE';
  uncroppedOriginalDataUrl = 'data:image/jpeg;base64,DISTINCT_BASE';
  currentUploadDataUrl = 'data:image/jpeg;base64,FILTERED_OUTPUT';
  _remasterMode = 0;
`, ctx);
dbWriteCalls = 0;
const saveOk2 = await sandbox.saveCard();
assert.equal(saveOk2, true);
assert.equal(dbWriteCalls, 1, `Expected 1 DB write for filtered card, got ${dbWriteCalls}`);
const filteredSaved = vm.runInContext('cards[0]', ctx);
assert.equal(filteredSaved.image, 'data:image/jpeg;base64,FILTERED_OUTPUT');
assert.equal(filteredSaved.baseImage, 'data:image/jpeg;base64,DISTINCT_BASE');
assert.deepEqual(filteredSaved.filterConfig, { sharpen: 0, deglare: 0, brightness: 118, contrast: 105 });

// --- Test C: cleanRedundantPhotoCaches resets filterConfig to neutral so openEditFromInspect never double-filters! ---
batchWriteCalls = 0;
await sandbox.cleanRedundantPhotoCaches();
assert.equal(batchWriteCalls, 1, 'cleanRedundantPhotoCaches should batch-save strictly in 1 tx');
const cleanedCard = vm.runInContext('cards[0]', ctx);
assert.equal('baseImage' in cleanedCard, false, 'cleanRedundantPhotoCaches must delete baseImage');
assert.deepEqual(JSON.parse(JSON.stringify(cleanedCard.filterConfig)), { sharpen: 0, deglare: 0, brightness: 100, contrast: 100 }, 'cleanRedundantPhotoCaches must reset filterConfig to neutral');

vm.runInContext(`inspectingCardId = cards[0].id;`, ctx);
sandbox.openEditFromInspect();
assert.deepEqual(JSON.parse(JSON.stringify(sandbox._initedFilter)), { sharpen: 0, deglare: 0, brightness: 100, contrast: 100 }, 'openEditFromInspect on cleaned card must initialize neutral sliders');

// Also test legacy collapsed card (baseImage === image with stale non-neutral filterConfig)
vm.runInContext(`
  cards.unshift({
    id: 999999,
    member: 'Legacy',
    albums: ['預設相簿'],
    image: 'data:image/jpeg;base64,BAKED',
    baseImage: 'data:image/jpeg;base64,BAKED',
    filterConfig: { sharpen: 25, deglare: 10, brightness: 115, contrast: 108 }
  });
  inspectingCardId = 999999;
`, ctx);
sandbox.openEditFromInspect();
assert.deepEqual(JSON.parse(JSON.stringify(sandbox._initedFilter)), { sharpen: 0, deglare: 0, brightness: 100, contrast: 100 }, 'openEditFromInspect must not apply filters twice when baseImage === image');

// --- Test D: normalizeStreamedCard strips equal baseImage & resets filterConfig ---
const normEqual = sandbox.normalizeStreamedCard({
  id: 888,
  image: 'data:image/jpeg;base64,SAME',
  baseImage: 'data:image/jpeg;base64,SAME',
  uncroppedImage: 'data:image/jpeg;base64,SAME',
  preRemasterOriginal: 'data:image/jpeg;base64,OLD',
  filterConfig: { sharpen: 30, deglare: 0, brightness: 120, contrast: 100 }
}, 0);
assert.equal('baseImage' in normEqual, false);
assert.equal('uncroppedImage' in normEqual, false);
assert.equal('preRemasterOriginal' in normEqual, false);
assert.deepEqual(JSON.parse(JSON.stringify(normEqual.filterConfig)), { sharpen: 0, deglare: 0, brightness: 100, contrast: 100 });

// --- Test E: Photocard PCApp.saveScannedCard stores single JPEG realImg, deletes rawRectImg, and syncs scanSyncedLen ---
const PCApp = sandbox.PCApp;
PCApp.saveSeries = async (s) => { dbStoreSeries.set(s.id, JSON.parse(JSON.stringify(s))); return true; };
PCApp.loadSeriesList = async () => PCApp.state.seriesList;
PCApp.renderDex = () => {};
PCApp.onSlotClick = () => {};
PCApp.closeCardScanner = () => {};
PCApp.renderUnclippedRectCanvas = () => createMockCanvas();
PCApp.makeScaledCanvas = () => createMockCanvas();
PCApp.loadImgAsync = async () => ({ width: 630, height: 880 });

PCApp.state.seriesList = [{
  id: 'ser1',
  title: 'TestSeries',
  ratioKey: '63x88',
  slots: [{ idx: 1, member: 'M1', variant: 'A', rarity: 'N', qty: 0, wish: false }]
}];
PCApp.state.activeSeriesId = 'ser1';
PCApp.scanner = {
  slotIdx: 1,
  targetSide: 'front',
  ratioKey: '63x88',
  cropMode: 'manual',
  hiResImg: { width: 630, height: 880 },
  img: { width: 630, height: 880 },
  rawHiResImg: { width: 630, height: 880 },
  quadPts: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
  scale: 1, ox: 0, oy: 0, rot: 0, fineRot: 0, deglare: 0, sharpen: 0, bright: 100, radiusPct: 6
};

await PCApp.saveScannedCard();
const scannedSlot = PCApp.state.seriesList[0].slots[0];
assert.ok(scannedSlot.realImg.startsWith('data:image/jpeg;q=0.9'), `Expected JPEG 0.90 realImg, got ${scannedSlot.realImg}`);
assert.equal('rawRectImg' in scannedSlot, false, 'rawRectImg should be deleted');
assert.equal(scannedSlot.scanSyncedLen, scannedSlot.realImg.length);
assert.ok(scannedSlot.scanSrcImg.startsWith('data:image/jpeg;q=0.82'), 'scanSrcImg should use 0.82 JPEG');

// Verify editSavedSlotImage recognizes hasLossless === true
let restoredLosslessParams = null;
PCApp.openCardScanner = () => {};
PCApp.restoreLosslessSession = (_im, params) => { restoredLosslessParams = params; };
await PCApp.editSavedSlotImage(1, 'front');
assert.ok(restoredLosslessParams && restoredLosslessParams.ratioKey === '63x88', 'editSavedSlotImage must recognize hasLossless === true');

// Verify PNG blob helper handles radiusPct without throwing
const pngBlob = await PCApp.dataUrlToPngBlob(scannedSlot.realImg, 6);
assert.ok(pngBlob instanceof Blob && pngBlob.type === 'image/png');

// Verify AI remaster stores single JPEG realImg and deletes rawRectImg
PCApp.buildFinalAlignedAiCanvases = () => ({ rectCv: createMockCanvas(), cardCv: createMockCanvas(), rPx: 37 });
PCApp.aiState.slotIdx = 1;
PCApp.aiState.side = 'front';
PCApp.aiState.rawAiImg = { width: 630, height: 880 };
await PCApp.applyAiRemasterResult();
assert.ok(scannedSlot.realImg.startsWith('data:image/jpeg;q=0.9'));
assert.equal('rawRectImg' in scannedSlot, false);
assert.ok(scannedSlot.preAiRealImg.startsWith('data:image/jpeg;q=0.9'));

// Verify getRedundantCacheStats detects scanSrcImg & preAiRealImg, and cleanRedundantCaches clears them
const pcStatsBefore = PCApp.getRedundantCacheStats();
assert.ok(pcStatsBefore.count >= 1 && pcStatsBefore.bytes > 0);
const pcCleanRes = await PCApp.cleanRedundantCaches({ silentConfirm: true });
assert.equal(pcCleanRes.cleanedSeries, 1);
assert.equal(PCApp.getRedundantCacheStats().count, 0);
assert.equal('scanSrcImg' in scannedSlot, false);
assert.equal('preAiRealImg' in scannedSlot, false);
assert.ok(scannedSlot.realImg.startsWith('data:image/jpeg'), 'Final realImg must remain preserved');

console.log('ALL_FIX4_NODE_ASSERTIONS_PASSED');
process.exit(0);
