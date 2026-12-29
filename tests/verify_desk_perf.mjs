import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { repoDir } from './_cheki_bundle.mjs';

const coreJs = fs.readFileSync(path.join(repoDir, 'js/cheki-core.js'), 'utf8');
const uiProJs = fs.readFileSync(path.join(repoDir, 'js/cheki-ui-pro.js'), 'utf8');
const remasterJs = fs.readFileSync(path.join(repoDir, 'js/cheki-remaster-poster.js'), 'utf8');
const cheerJs = fs.readFileSync(path.join(repoDir, 'js/cheki-cheer-tags.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(repoDir, 'index.html'), 'utf8');
const swJs = fs.readFileSync(path.join(repoDir, 'sw.js'), 'utf8');

// 1. Static checks
assert.ok(indexHtml.includes('id="deskPerfFilterBar"'), 'Expected #deskPerfFilterBar in index.html');
assert.match(swJs, /const CACHE_NAME = 'chekipocket-offline-v([5-9]|\d{2,})';/, 'Expected sw.js CACHE_NAME >= v5');
assert.ok(remasterJs.includes('contain: layout paint;'), 'Expected CSS containment in cheki-remaster-poster.js');
assert.ok(remasterJs.includes('.desk-dense-mode .desk-card-img'), 'Expected dense mode lightweight shadow rule');
assert.ok(remasterJs.includes('desk-interacting .desk-card-node'), 'Expected desk-interacting pointer-events rule');
assert.ok(cheerJs.includes('updateDeskPerfFilterBarVisibility'), 'Expected toolbar collapse to manage deskPerfFilterBar');
assert.ok(uiProJs.includes('window.hydrateChekiThumbsFromDB'), 'Expected hydrateChekiThumbsFromDB');
assert.ok(uiProJs.includes('window.getChekiThumbDisplayUrl'), 'Expected getChekiThumbDisplayUrl');
assert.ok(uiProJs.includes('window.revokeChekiThumbBlob'), 'Expected revokeChekiThumbBlob');
assert.ok(uiProJs.includes('window.prioritizeChekiThumbGeneration'), 'Expected prioritizeChekiThumbGeneration');

// Minimal DOM harness supporting DocumentFragment, classList, dataset, style, innerHTML parsing for desk cards
function makeClassList(initial = '') {
  const set = new Set(String(initial || '').split(/\s+/).filter(Boolean));
  return {
    add(...cls) { cls.forEach(c => c && set.add(c)); },
    remove(...cls) { cls.forEach(c => set.delete(c)); },
    toggle(c, force) {
      if (force === undefined) {
        if (set.has(c)) { set.delete(c); return false; }
        set.add(c); return true;
      }
      if (force) set.add(c); else set.delete(c);
      return Boolean(force);
    },
    contains(c) { return set.has(c); },
    toString() { return [...set].join(' '); },
  };
}

function makeEl(tag = 'DIV', id = '') {
  let _innerHTML = '';
  let _src = '';
  let _srcSetCount = 0;
  const attrs = {};
  const listeners = new Map();
  const children = [];
  const dataset = {};
  const styleProps = {};

  const el = {
    tagName: tag.toUpperCase(),
    id,
    classList: makeClassList(),
    get className() { return el.classList.toString(); },
    set className(v) {
      const next = makeClassList(v);
      el.classList = next;
    },
    dataset,
    style: {
      setProperty(k, v) { styleProps[k] = String(v); },
      getPropertyValue(k) { return styleProps[k] || ''; },
    },
    clientWidth: 360,
    clientHeight: 480,
    scrollTop: 0,
    value: '',
    textContent: '',
    children,
    parentElement: null,
    get src() { return _src; },
    set src(v) { _src = String(v ?? ''); _srcSetCount++; },
    get _srcSetCount() { return _srcSetCount; },
    set _srcSetCount(v) { _srcSetCount = v; },
    _imgChild: null,
    _innerChild: null,
    _backChild: null,
    get innerHTML() { return _innerHTML; },
    set innerHTML(v) {
      _innerHTML = String(v ?? '');
      if (_innerHTML.includes('desk-card-img')) {
        const img = makeEl('IMG');
        const mSrc = _innerHTML.match(/src="([^"]*)"/);
        if (mSrc) img.src = mSrc[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"');
        if (_innerHTML.includes('data-thumb-pending="1"')) img.dataset.thumbPending = '1';
        el._imgChild = img;
      }
      if (_innerHTML.includes('desk-flip-inner')) {
        const inner = makeEl('DIV');
        if (_innerHTML.includes('rotate-y-180')) inner.classList.add('rotate-y-180');
        el._innerChild = inner;
      }
      if (_innerHTML.includes('desk-card-back')) {
        const back = makeEl('DIV');
        const mBuilt = _innerHTML.match(/data-back-built="([01])"/);
        back.dataset.backBuilt = mBuilt ? mBuilt[1] : '0';
        const mIdx = _innerHTML.match(/data-back-built="[01]"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/);
        if (mIdx) back.innerHTML = mIdx[1];
        el._backChild = back;
      }
    },
    getBoundingClientRect: () => ({ width: 360, height: 480, top: 0, left: 0 }),
    appendChild(child) {
      if (child && child._isFragment) {
        while (child.children.length > 0) {
          el.appendChild(child.children.shift());
        }
        return child;
      }
      if (child) {
        child.parentElement = el;
        children.push(child);
      }
      return child;
    },
    remove() {
      if (el.parentElement) {
        const idx = el.parentElement.children.indexOf(el);
        if (idx >= 0) el.parentElement.children.splice(idx, 1);
      }
    },
    addEventListener(evt, fn) {
      if (!listeners.has(evt)) listeners.set(evt, []);
      listeners.get(evt).push(fn);
    },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return attrs[k] ?? null; },
    removeAttribute(k) { delete attrs[k]; },
    closest() { return null; },
    querySelector(sel) {
      if (sel === '.desk-card-img') return el._imgChild || null;
      if (sel === '.desk-flip-inner') return el._innerChild || null;
      if (sel === '.desk-card-back') return el._backChild || null;
      if (sel === '.desk-card-selected') {
        return children.find(c => c.classList.contains('desk-card-selected')) || null;
      }
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '#deskCardsLayer > .desk-card-node' || sel === '.desk-card-node') return [...children];
      return [];
    },
  };
  return el;
}

const elMap = new Map();
const getEl = (id) => {
  if (!elMap.has(id)) {
    elMap.set(id, makeEl('DIV', id));
  }
  return elMap.get(id);
};

// Pre-create key elements
['deskCanvas', 'deskCardsLayer', 'deskCustomBgLayer', 'deskCustomBgImg', 'deskCustomBgDimmer',
 'deskPerfFilterBar', 'deskAllCardsScaleSlider', 'deskAllCardsScaleText',
 'deskBgQuickSlider', 'deskBgZoomValueText', 'deskSelectedName', 'deskSelectedScaleBadge',
 'searchInput', 'headerStats', 'backupCountText'].forEach(getEl);

const rafQueue = [];
let rafSeq = 1;
const timers = [];
let timerSeq = 1;

let individualSaves = [];
let batchSaves = [];
let prioritizedIds = [];
let revokedBlobUrls = [];
let createdBlobCount = 0;

// Fake large Base64 JPEG (> 32KB so thumb cache is engaged)
const makeBigDataUrl = (seed) => `data:image/jpeg;base64,${'A'.repeat(34000)}${String(seed).padStart(4, '0')}`;
const makeThumbDataUrl = (seed) => `data:image/jpeg;base64,${'B'.repeat(200)}${String(seed).padStart(4, '0')}`;

const fakeDBThumbs = {};
const fakeDBSigs = {};

const cards300 = [];
for (let i = 1; i <= 300; i++) {
  const big = makeBigDataUrl(i);
  const id = i;
  const sig = `${big.length}_${big.slice(-48)}`;
  // Leave cards 1..5 un-thumbnailed to verify placeholder + priority queue
  if (i > 5) {
    fakeDBThumbs[id] = makeThumbDataUrl(i);
    fakeDBSigs[id] = sig;
  }
  cards300.push({
    id,
    createdAt: 1700000000000 + i,
    member: `Idol_${i % 10}`,
    date: '2026-12-20',
    locationName: i % 2 === 0 ? 'Venue A' : 'Venue B',
    note: `Memory ${i}`,
    albums: [i <= 100 ? 'Album1' : (i <= 200 ? 'Album2' : 'Album3')],
    image: big,
    isLandscape: i % 7 === 0,
    backColor: '#60A5FA',
    fav: i % 5 === 0,
    deskX: (i <= 10 || i >= 251) ? 20 + ((i - 1) % 5) * 60 : 2400 + (i * 10),
    deskY: (i <= 10 || i >= 251) ? 20 + (i % 10) * 30 : 3000 + (i * 10),
    deskRot: 0,
    deskScale: 1,
    deskZ: i,
    deskFlipped: i === 299,
  });
}

const sandbox = {
  console,
  Math,
  Date,
  Number,
  String,
  Array,
  Object,
  Map,
  Set,
  Promise,
  RegExp,
  JSON,
  encodeURIComponent,
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  Uint8Array,
  Blob: class FakeBlob { constructor(parts, opts) { this.parts = parts; this.type = opts?.type; } },
  URL: {
    createObjectURL: () => `blob:mock/${++createdBlobCount}`,
    revokeObjectURL: (u) => revokedBlobUrls.push(u),
  },
  performance: { now: () => 0 },
  requestAnimationFrame: (cb) => {
    const id = rafSeq++;
    rafQueue.push({ id, cb });
    return id;
  },
  cancelAnimationFrame: (id) => {
    const idx = rafQueue.findIndex(r => r.id === id);
    if (idx >= 0) rafQueue.splice(idx, 1);
  },
  setTimeout: (fn, ms) => {
    const id = timerSeq++;
    timers.push({ id, fn, ms });
    return id;
  },
  clearTimeout: (id) => {
    const idx = timers.findIndex(t => t.id === id);
    if (idx >= 0) timers.splice(idx, 1);
  },
  setInterval: () => 1,
  clearInterval: () => {},
  addEventListener() {},
  removeEventListener() {},
  document: {
    readyState: 'complete',
    activeElement: null,
    head: { appendChild() {} },
    body: { appendChild() {}, classList: makeClassList() },
    getElementById: (id) => elMap.get(id) || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: (tag) => makeEl(tag),
    createDocumentFragment: () => ({ _isFragment: true, children: [], appendChild(c) { this.children.push(c); return c; } }),
  },
  localStorage: { getItem: () => null, setItem() {} },
  navigator: { vibrate() {} },
  alert() {},
  confirm: () => true,
  __recordIndividualSave: (id) => individualSaves.push(id),
  __recordBatchSave: (len) => batchSaves.push(len),
  ChekiBootstrap: { register() {}, onReady() {}, onDbReady() {}, start() {}, list() { return []; } },
};
sandbox.window = sandbox;
sandbox.self = sandbox;

// Extract Desk functions from cheki-core.js + thumbnail helpers from cheki-ui-pro.js
const ctx = vm.createContext(sandbox);

function extractSection(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.ok(s >= 0, `Start marker not found: ${startMarker}`);
  const e = src.indexOf(endMarker, s);
  assert.ok(e > s, `End marker not found: ${endMarker}`);
  return src.slice(s, e);
}

const coreSetup = `
  let db = null;
  let cards = [];
  let albums = ['Album1', 'Album2', 'Album3'];
  let currentTab = 'desk';
  let selectedDeskCardId = null;
  let deskThemes = ['desk-dots-brown', 'desk-blue-pastel', 'desk-pink-grid', 'desk-wood-light'];
  let currentDeskThemeIdx = 0;
  const CHEKI_SHORT_SIDE_PX = 145;
  const CHEKI_LONG_SIDE_PX = 215;
  function getDeskCardBaseWidth(card) { return card && card.isLandscape ? CHEKI_LONG_SIDE_PX : CHEKI_SHORT_SIDE_PX; }
  function getDeskCardBaseHeight(card) { return card && card.isLandscape ? CHEKI_SHORT_SIDE_PX : CHEKI_LONG_SIDE_PX; }
  function getContrastTextColor() { return '#FFFFFF'; }
  function escHtml(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function cardMatchesSearchQuery(c, q) { return JSON.stringify([c.member, c.note, c.locationName]).toLowerCase().includes(q.toLowerCase()); }
  function cardBelongsToAlbum(c, a) { return Array.isArray(c.albums) && c.albums.includes(a); }
  function saveCardToDB(c) { __recordIndividualSave(c.id); return Promise.resolve(true); }
  function saveDeskBgConfigToDB() { return Promise.resolve(true); }
  window.saveCardsBatchToDB = (list) => { __recordBatchSave(list.length); return Promise.resolve(true); };
  function attachDeskCardInteractions() {}
  let deskBgConfig = { mode: 'preset', themeIdx: 0, customImage: '', zoom: 100, panX: 0, panY: 0, dim: 0, defaultCardScale: 100, deskLimit: 'auto', deskAlbumFilter: 'ALL', deskFavOnly: false };
  const chekiThumbMap = {};
  let thumbGenQueueRunning = false;
  window.deskToolsCollapsed = false;
`;

const coreScaleAndBg = extractSection(
  coreJs,
  '// 🎴 全體與單張 Cheki 超微縮比例控制',
  'function handleDeskCustomBgUpload(e)'
);
const coreDeskEngine = extractSection(
  coreJs,
  '// --- TAB 5: DESK (High-Performance Virtualized & Progressive Desk Engine) ---',
  '// 📸 LIVE CAMERA SCANNER'
);
const uiThumbEngine = extractSection(
  uiProJs,
  '// ⚡ 2. 雙解析度「輕量縮圖快取引擎',
  '// 📦 關鍵修復：分段串流備份引擎'
);

vm.runInContext(
  [coreSetup, uiThumbEngine, coreScaleAndBg, coreDeskEngine].join('\n\n'),
  ctx,
  { filename: 'desk_perf_bundle.js' }
);

// Helper to expose internal state cleanly
const flushTimers = async () => {
  while (timers.length > 0) {
    const t = timers.shift();
    await t.fn();
  }
};
const flushRafs = () => {
  let rounds = 0;
  while (rafQueue.length > 0 && rounds < 100) {
    const r = rafQueue.shift();
    r.cb();
    rounds++;
  }
  return rounds;
};

// Load 300 cards & hydrate thumbnails BEFORE renderDesk (mirrors loadDataFromDB order)
sandbox.__testCards = cards300;
sandbox.__fakeThumbs = fakeDBThumbs;
sandbox.__fakeSigs = fakeDBSigs;
vm.runInContext(`
  cards = __testCards;
  window.hydrateChekiThumbsFromDB(__fakeThumbs, __fakeSigs);
`, ctx);

// Override prioritize spy to record queued IDs while calling real function
const origPrioritize = sandbox.prioritizeChekiThumbGeneration;
sandbox.prioritizeChekiThumbGeneration = (ids) => {
  prioritizedIds.push(...ids);
  return origPrioritize(ids);
};

// Test 1: Default auto-limit = 50 of 300 + selectedDeskCardId preserved even with lowest deskZ
vm.runInContext(`selectedDeskCardId = 1;`, ctx);
vm.runInContext(`renderDesk();`, ctx);
const cardsLayer = getEl('deskCardsLayer');
const perfBar = getEl('deskPerfFilterBar');
assert.ok(!perfBar.classList.contains('hidden'), 'Expected #deskPerfFilterBar visible with 300 cards');
assert.ok(perfBar.innerHTML.includes('50/300'), `Expected 50/300 counter in perf bar, got: ${perfBar.innerHTML}`);
// Frame 0 mounts at most 24 synchronously
assert.ok(cardsLayer.children.length <= 24, `Expected <= 24 sync mounted nodes, got ${cardsLayer.children.length}`);
const rafRounds1 = flushRafs();
assert.ok(rafRounds1 >= 1, 'Expected progressive RAF chunks to mount remaining visible cards');
// Selected card id=1 MUST be preserved in auto-limit slice (even though deskZ=1 is lowest!)
const mountedIdsAuto = new Set(cardsLayer.children.map(n => Number(n.dataset.id)));
assert.ok(mountedIdsAuto.has(1), 'selectedDeskCardId=1 must be preserved in Desk auto-limit 50');

// Verify Blob URL used (never full 34KB base64 in Desk <img>!)
for (const node of cardsLayer.children) {
  const img = node.querySelector('.desk-card-img');
  assert.ok(!img.src.startsWith('data:image/jpeg;base64,AAAA'), `Full-res base64 must NOT be mounted on Desk card ${node.dataset.id}`);
}
assert.ok(createdBlobCount > 0, 'Expected Blob URLs to be created for hydrated thumbnails');

// Test 2: Lazy backside DOM (only card 299 which is deskFlipped=true builds backside eagerly)
const node299 = cardsLayer.children.find(n => Number(n.dataset.id) === 299);
assert.ok(node299, 'Expected card 299 (high deskZ, flipped) mounted in top 50');
assert.equal(node299.querySelector('.desk-card-back').dataset.backBuilt, '1', 'Already-flipped card must build backside');
const unflippedNode = cardsLayer.children.find(n => Number(n.dataset.id) === 300);
assert.ok(unflippedNode, 'Expected card 300 (highest deskZ) mounted');
assert.equal(unflippedNode.querySelector('.desk-card-back').dataset.backBuilt, '0', 'Unflipped card must stay lazy');
assert.equal(unflippedNode.querySelector('.desk-card-back').innerHTML, '', 'Unflipped card back innerHTML must be empty');
// Flip lazily via ensureDeskCardBackFace
sandbox.ensureDeskCardBackFace(unflippedNode, cards300.find(c => c.id === 300));
assert.equal(unflippedNode.querySelector('.desk-card-back').dataset.backBuilt, '1', 'ensureDeskCardBackFace must build backside');
assert.ok(unflippedNode.querySelector('.desk-card-back').innerHTML.includes('Memory 300'), 'Built backside missing note text');

// Test 3: DOM node reuse across repeated renderDesk() calls
const firstRef300 = unflippedNode;
vm.runInContext(`renderDesk();`, ctx);
flushRafs();
const secondRef300 = cardsLayer.children.find(n => Number(n.dataset.id) === 300);
assert.equal(firstRef300, secondRef300, 'Expected exact same DOM node reused across renderDesk()');

// Test 4: 'all' mode + viewport culling (cards 61..300 are placed at x>=2400, y>=3000 far off-screen!)
vm.runInContext(`window.setDeskDisplayLimit('all');`, ctx);
flushRafs();
assert.ok(perfBar.innerHTML.includes('300/300'), 'Expected 300/300 in All mode');
// Cards 61..299 (except selectedDeskCardId=1 and offscreen ones) must be culled!
assert.ok(cardsLayer.children.length < 100, `Expected off-screen cards culled in All mode, got ${cardsLayer.children.length}`);
assert.ok(cardsLayer.classList.contains('desk-dense-mode'), 'Expected .desk-dense-mode active for >30 cards');
// Verify card 200 (far off-screen) is NOT mounted
assert.equal(cardsLayer.children.some(n => Number(n.dataset.id) === 200), false, 'Far off-screen card 200 must be culled');

// Verify un-thumbnailed on-screen card (id=1) got placeholder SVG + priority queued, then patchDeskCardThumbInPlace works
const node1 = cardsLayer.children.find(n => Number(n.dataset.id) === 1);
assert.ok(node1, 'Card 1 must be mounted on screen');
assert.equal(node1.querySelector('.desk-card-img').dataset.thumbPending, '1', 'Un-thumbnailed card must have data-thumb-pending=1');
assert.ok(node1.querySelector('.desk-card-img').src.startsWith('data:image/svg+xml'), 'Un-thumbnailed card must show placeholder SVG');
assert.ok(prioritizedIds.includes(1), 'Visible un-thumbnailed card 1 must be prioritized');
sandbox.patchDeskCardThumbInPlace(1, 'blob:mock/patched-1');
assert.equal(node1.querySelector('.desk-card-img').src, 'blob:mock/patched-1');
assert.equal(node1.querySelector('.desk-card-img').dataset.thumbPending, undefined);

// Test 5: Album filter & Favorites filter
vm.runInContext(`window.setDeskAlbumFilter('Album1');`, ctx);
flushRafs();
assert.ok(perfBar.innerHTML.includes('100/100'), 'Expected Album1 to show 100/100');
vm.runInContext(`window.toggleDeskFavOnly();`, ctx);
flushRafs();
assert.ok(perfBar.innerHTML.includes('20/20'), 'Expected Album1 favs to show 20/20');
// Reset filters back to ALL + limit 50
vm.runInContext(`window.toggleDeskFavOnly(); window.setDeskAlbumFilter('ALL'); window.setDeskDisplayLimit(50);`, ctx);
flushRafs();

// Test 6: Single-transaction saveCardsBatchToDB + active-slice zBase preservation for scatter, arrange, and bulk scale
const activeIdsBefore = vm.runInContext(`_deskActiveDisplayCards.map(c => c.id).sort((a, b) => a - b)`, ctx);
individualSaves = [];
batchSaves = [];
vm.runInContext(`scatterDeskCards();`, ctx);
flushRafs();
assert.equal(individualSaves.length, 0, 'scatterDeskCards must NOT call individual saveCardToDB');
assert.equal(batchSaves.length, 1, 'scatterDeskCards must execute 1 batch save transaction');
const activeIdsAfterScatter = vm.runInContext(`_deskActiveDisplayCards.map(c => c.id).sort((a, b) => a - b)`, ctx);
assert.deepEqual(Array.from(activeIdsAfterScatter), Array.from(activeIdsBefore), 'scatterDeskCards must preserve active 50 card IDs without swapping in hidden cards');

individualSaves = [];
batchSaves = [];
vm.runInContext(`neatArrangeDeskCards();`, ctx);
flushRafs();
assert.equal(individualSaves.length, 0, 'neatArrangeDeskCards must NOT call individual saveCardToDB');
assert.equal(batchSaves.length, 1, 'neatArrangeDeskCards must execute 1 batch save transaction');
const activeIdsAfterNeat = vm.runInContext(`_deskActiveDisplayCards.map(c => c.id).sort((a, b) => a - b)`, ctx);
assert.deepEqual(Array.from(activeIdsAfterNeat), Array.from(activeIdsBefore), 'neatArrangeDeskCards must preserve active 50 card IDs without swapping in hidden cards');
assert.ok(cardsLayer.children.length > 0, 'Expected mounted cards after neatArrangeDeskCards');
for (const n of cardsLayer.children) {
  assert.equal(n._deskCard.deskRot, 0, `Expected deskRot === 0 after neatArrangeDeskCards for card ${n.dataset.id}`);
}

individualSaves = [];
batchSaves = [];
timers.length = 0;
vm.runInContext(`onAllDeskCardsScaleChange(75);`, ctx);
await flushTimers();
assert.equal(individualSaves.length, 0, 'onAllDeskCardsScaleChange must NOT call individual saveCardToDB');
assert.equal(batchSaves.length, 1, 'onAllDeskCardsScaleChange must execute 1 batch save transaction');

// Test 7: applyDeskBgVisuals() does NOT reassign customImg.src repeatedly on pan/zoom
const customImg = getEl('deskCustomBgImg');
customImg._srcSetCount = 0;
vm.runInContext(`
  deskBgConfig.mode = 'custom';
  deskBgConfig.customImage = 'data:image/jpeg;base64,CUSTOM_BG';
  applyDeskBgVisuals();
  deskBgConfig.panX = 12; applyDeskBgVisuals();
  deskBgConfig.panY = -18; applyDeskBgVisuals();
  deskBgConfig.zoom = 145; applyDeskBgVisuals();
`, ctx);
assert.equal(customImg._srcSetCount, 1, `Expected customImg.src assigned exactly once, got ${customImg._srcSetCount}`);

// Test 8: revokeChekiThumbBlob frees Blob URL
const beforeRevoke = revokedBlobUrls.length;
sandbox.revokeChekiThumbBlob(10);
assert.ok(revokedBlobUrls.length > beforeRevoke || !sandbox.getChekiThumbDisplayUrl({ id: 10, image: cards300[9].image }), 'Expected revokeChekiThumbBlob to clear cached thumb/blob');

// Test 9: Desk GPU compositing pause & modal stacking-context isolation (prevents Android Chromium tile eviction)
const syncLedgerJs = fs.readFileSync(path.join(repoDir, 'js/cheki-sync-ledger.js'), 'utf8');
const swVerMatch9 = swJs.match(/const CACHE_NAME = 'chekipocket-offline-v(\d+)';/);
assert.ok(swVerMatch9 && Number(swVerMatch9[1]) >= 12, `Expected sw.js CACHE_NAME >= v12, got ${swVerMatch9?.[1]}`);
assert.ok(/#tab-desk\s*\{[^}]*isolation:\s*isolate;/.test(remasterJs), 'Expected #tab-desk isolation: isolate');
assert.ok(/#tab-desk\s*\{[^}]*z-index:\s*0;/.test(remasterJs), 'Expected #tab-desk z-index: 0');
assert.ok(/#deskCanvas\s*\{[^}]*isolation:\s*isolate;/.test(remasterJs), 'Expected #deskCanvas isolation: isolate');
assert.ok(/#deskCanvas\s*\{[^}]*z-index:\s*0;/.test(remasterJs), 'Expected #deskCanvas z-index: 0');
assert.ok(/body\.cheki-modal-open #deskCardsLayer[\s\S]*visibility:\s*hidden\s*!important/.test(remasterJs), 'Expected body.cheki-modal-open #deskCardsLayer visibility: hidden !important');

assert.equal(/\.tab-enter-active\s*\{[^}]*forwards/.test(uiProJs), false, '.tab-enter-active must not pin transform with forwards');
assert.equal(/modalSpringPop[^;]*forwards/.test(uiProJs), false, 'modalSpringPop must not pin transform with forwards');
assert.equal(/chekiPopoverIn[^;]*forwards/.test(syncLedgerJs), false, 'chekiPopoverIn must not pin transform with forwards');
assert.equal(/id="topMoreToolsModalWrap"[\s\S]{0,300}backdrop-blur/.test(syncLedgerJs), false, '#topMoreToolsModalWrap backdrop must not use backdrop-blur');

// Default (pan=0, zoom=100) must clear transform; zoomed/panned must apply translate3d/scale
vm.runInContext(`
  deskBgConfig.zoom = 100; deskBgConfig.panX = 0; deskBgConfig.panY = 0;
  applyDeskCardsTransformFast();
`, ctx);
assert.equal(cardsLayer.style.transform, '', 'Default pan=0/zoom=100 must clear #deskCardsLayer transform');
vm.runInContext(`
  deskBgConfig.zoom = 120; deskBgConfig.panX = 10; deskBgConfig.panY = -5;
  applyDeskCardsTransformFast();
`, ctx);
assert.ok(cardsLayer.style.transform.includes('translate3d(10px, -5px, 0) scale(1.2)'), `Expected transform when zoomed/panned, got ${cardsLayer.style.transform}`);

// syncDeskModalPauseState() behavior: #backupModal pauses Desk, #deskBgModal does NOT
const modalPauseSnippet = extractSection(
  remasterJs,
  'const FULLSCREEN_MODAL_IDS = [',
  'function bindDeskModalPauseObservers()'
);
vm.runInContext(modalPauseSnippet, ctx);
assert.equal(typeof sandbox.syncDeskModalPauseState, 'function', 'Expected window.syncDeskModalPauseState');
const backupEl = getEl('backupModal');
const deskBgEl = getEl('deskBgModal');
backupEl.classList.add('hidden');
deskBgEl.classList.add('hidden');
assert.equal(sandbox.syncDeskModalPauseState(), false);
assert.equal(sandbox.document.body.classList.contains('cheki-modal-open'), false);
deskBgEl.classList.remove('hidden');
assert.equal(sandbox.syncDeskModalPauseState(), false, '#deskBgModal must keep Desk visible for live preview');
assert.equal(sandbox.document.body.classList.contains('cheki-modal-open'), false);
backupEl.classList.remove('hidden');
assert.equal(sandbox.syncDeskModalPauseState(), true, '#backupModal must activate cheki-modal-open');
assert.equal(sandbox.document.body.classList.contains('cheki-modal-open'), true);
backupEl.classList.add('hidden');
deskBgEl.classList.add('hidden');
assert.equal(sandbox.syncDeskModalPauseState(), false, 'Closing #backupModal must clear cheki-modal-open');
assert.equal(sandbox.document.body.classList.contains('cheki-modal-open'), false);

console.log('ALL_DESK_PERF_NODE_ASSERTIONS_PASSED');
