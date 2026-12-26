import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

import { combinedChekiSource as htmlCode, photocardJs as pcCode } from './_cheki_bundle.mjs';

function extractSlice(code, startMarker, endMarker) {
  const s = code.indexOf(startMarker);
  assert.ok(s !== -1, `Missing start marker: ${startMarker}`);
  const e = code.indexOf(endMarker, s);
  assert.ok(e !== -1, `Missing end marker: ${endMarker}`);
  return code.slice(s, e);
}

// Extract exact functions from Cheki modules
const escHtmlSrc = extractSlice(htmlCode, 'function escHtml(str)', 'function escJsStr(str)');
const localDateSnippet = extractSlice(htmlCode, 'function getLocalDateISO(', 'window.getLocalDateISO = getLocalDateISO;')
  + 'window.getLocalDateISO = getLocalDateISO;';
const bgSnippet = extractSlice(htmlCode, 'function setExistingChekiAsDeskBg(', 'function selectPresetDeskTheme(');
const mapSnippet = extractSlice(htmlCode, 'function renderStatsFootprintMap(', 'function fitAllMarkersOnStatsMap(');
const subTabSnippet = extractSlice(htmlCode, 'let currentStatsSubTab =', 'function filterBinderByChekiTag(');
const statsTogglesSnippet = extractSlice(htmlCode, 'function getStatsTimeFilteredCards(', '// 2. 注入統計頁頂部');
const previewCancelSnippet = extractSlice(htmlCode, 'let filterDebounceTimer = null;', '// --- INSPECT MODAL ---');
const filterPreviewSnippet = extractSlice(htmlCode, 'window.applyImageFilterPreview = function(', 'window.blendDualShotAntiGlare =');
const saveModalSnippet = extractSlice(htmlCode, 'function closeEditModal() {', 'function selectBackColor(')
  + '\n' + extractSlice(htmlCode, 'async function saveCard() {', '// --- BACKUP & RESTORE ---');
const saveContSnippet = extractSlice(htmlCode, 'window.saveAndAddAnotherCard = async function(', 'function showContinuousToast(');
const countdownSnippet = extractSlice(htmlCode, 'function getActiveCheerEvent(', 'let editingCheerEventId = null;')
  + '\nlet editingCheerEventId = null;\n'
  + extractSlice(htmlCode, 'function renderCountdownEventsList(', 'function setActiveCheerEvent(');

// Simple element store
const domEls = new Map();
const mkEl = (id, init = {}) => {
  const el = {
    id,
    value: init.value ?? '',
    textContent: init.textContent ?? '',
    innerHTML: init.innerHTML ?? '',
    src: '',
    disabled: false,
    classList: {
      _set: new Set((init.className || '').split(/\s+/).filter(Boolean)),
      add(...a) { a.forEach(c => this._set.add(c)); },
      remove(...a) { a.forEach(c => this._set.delete(c)); },
      toggle(c, f) { const n = f === undefined ? !this._set.has(c) : Boolean(f); if (n) this._set.add(c); else this._set.delete(c); },
      contains(c) { return this._set.has(c); }
    },
    removeAttribute(a) { if (a === 'src') this.src = ''; },
    style: {}
  };
  domEls.set(id, el);
  return el;
};

['heroIdolTag', 'heroEventName', 'heroEventMeta', 'heroDaysNum', 'heroHoursNum', 'heroMinsNum',
  'countdownEventsList', 'talkTopicsList', 'statsFootprintMap', 'editCardModal', 'editPreviewImg',
  'cropTargetImg', 'mainSaveCardBtn', 'saveAndNextCardBtn', 'previewContainer', 'editCoordsText'
].forEach(id => mkEl(id));

mkEl('cardMemberInput', { value: '花音' });
mkEl('cardDateInput', { value: '2026-12-06' });
mkEl('cardLocationInput', { value: 'Shibuya' });
mkEl('cardNoteInput', { value: 'Test Note' });
mkEl('cardPriceAmountInput', { value: '' });
mkEl('cardPriceCurrencySelect', { value: 'JPY' });

// Mock Image queue to test async races
const pendingImages = [];
const realDate = Date;
let mockedNowMs = null;

class FakeDate extends realDate {
  constructor(...args) {
    if (args.length === 0 && mockedNowMs !== null) {
      super(mockedNowMs);
    } else {
      super(...args);
    }
  }
  static now() {
    return mockedNowMs !== null ? mockedNowMs : realDate.now();
  }
}

let dbSaveCount = 0;
let plotMarkers = [];
let seenEnhancedCards = [];
let seenLeaderboardCards = [];
let seenMonthlyCards = [];

const ctxObj = {
  Date: FakeDate,
  setTimeout,
  clearTimeout,
  console,
  Uint8Array,
  Math,
  Number,
  String,
  Array,
  Set,
  Promise,
  JSON,
  URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
  Blob,
  localStorage: {
    _m: new Map(),
    getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
    setItem(k, v) { this._m.set(k, String(v)); },
    removeItem(k) { this._m.delete(k); }
  },
  Image: class {
    constructor() { this.width = 40; this.height = 60; this.naturalWidth = 40; this.naturalHeight = 60; }
    set src(v) {
      this._src = v;
      pendingImages.push(this);
    }
    get src() { return this._src; }
  },
  document: {
    head: { appendChild: () => {} },
    body: { appendChild: () => {} },
    getElementById: (id) => domEls.get(id) || null,
    querySelector: (sel) => sel === '#editCardModal button[onclick="saveCard()"]' ? domEls.get('mainSaveCardBtn') : null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    createElement: (tag) => ({
      tagName: tag.toUpperCase(),
      width: 40,
      height: 60,
      style: {},
      classList: { add: () => {}, remove: () => {}, toggle: () => {} },
      insertBefore: () => {},
      appendChild: () => {},
      getContext: () => ({
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high',
        drawImage: () => {},
        getImageData: () => ({ data: new Uint8ClampedArray(40 * 60 * 4).fill(180) }),
        putImageData: () => {}
      }),
      toDataURL: () => `data:image/jpeg;base64,FILTERED_B_${ctxObj.brightnessVal || 100}`
    })
  },
  // Leaflet mock
  L: {
    map: () => ({ setView: () => ({ addTo: () => {} }), invalidateSize: () => {}, fitBounds: () => {} }),
    tileLayer: () => ({ addTo: () => {} }),
    layerGroup: () => ({
      addTo: () => ({ clearLayers: () => {}, addLayer: (m) => plotMarkers.push(m) }),
      clearLayers: () => { plotMarkers = []; },
      addLayer: (m) => plotMarkers.push(m)
    }),
    marker: (coords) => ({ coords, bindPopup: () => {} })
  },
  statsMapInstance: null,
  statsMapMarkersLayer: { clearLayers: () => { plotMarkers = []; }, addLayer: (m) => plotMarkers.push(m) },
  // App globals
  cards: [
    { id: 101, date: '2025-05-01', member: 'A', lat: 35.1, lng: 139.1, image: 'data:img/2025_1' },
    { id: 102, date: '2025-08-01', member: 'B', lat: 35.2, lng: 139.2, image: 'data:img/2025_2' },
    { id: 201, date: '2026-03-01', member: 'A', lat: 35.3, lng: 139.3, image: 'data:img/2026_1' },
    { id: 202, date: '2026-12-01', member: 'A', lat: 35.4, lng: 139.4, image: 'data:img/2026_2' }
  ],
  albums: ['預設相簿'],
  currentTab: 'stats',
  editingCardId: null,
  editingSelectedAlbums: new Set(['預設相簿']),
  editingLat: null,
  editingLng: null,
  uncroppedOriginalDataUrl: '',
  rawUploadDataUrl: '',
  currentUploadDataUrl: '',
  selectedBackColor: '#60A5FA',
  PRESET_VENUES: [],
  deskBgConfig: { zoom: 180, panX: 42, panY: -18, bgPhotoZoom: 100, bgPhotoPanX: 10, bgPhotoPanY: 10, mode: 'preset', defaultCardScale: 100 },
  statsTimeFilter: 'YEAR:2026',
  statsIdolViewMode: 'grid',
  statsIdolSortMode: 'count',
  statsShowAllMonths: false,
  cheerEvents: [],
  cheerTopics: [{ id: 1, text: '今日好可愛！', done: false }],
  applyDeskBgVisuals: () => {},
  saveDeskBgConfigToDB: () => {},
  renderEnhancedMultiStats: () => { seenEnhancedCards = ctxObj.cards.map(c => c.date); },
  renderUpgradedIdolLeaderboard: () => { seenLeaderboardCards = ctxObj.cards.map(c => c.date); },
  renderUpgradedMonthlyList: () => { seenMonthlyCards = ctxObj.cards.map(c => c.date); },
  renderStats: () => {},
  saveCardToDB: async () => {
    await new Promise(r => setTimeout(r, 15));
    dbSaveCount++;
    return true;
  },
  saveCheerDataToDB: () => {},
  renderTalkTopicsList: () => {
    domEls.get('talkTopicsList').innerHTML = ctxObj.cheerTopics.map(t => `<span>${t.text}</span>`).join('');
  },
  updateHeaderStats: () => {},
  renderSearchQuickTags: () => {},
  renderCurrentTab: () => {},
  setCardAlbums: (c, a) => { c.albums = a; c.album = a[0]; },
  createNeutralFilterConfig: () => ({ sharpen: 0, deglare: 0, brightness: 100, contrast: 100 }),
  isNeutralFilterConfig: (cfg) => cfg.brightness === 100 && cfg.contrast === 100 && cfg.sharpen === 0 && cfg.deglare === 0,
  brightnessVal: 100,
  getCurrentFilterConfig: () => ({ sharpen: 0, deglare: 0, brightness: ctxObj.brightnessVal, contrast: 100 }),
  detectChekiInnerBox: () => ({ top: 0, left: 0, right: 39, bottom: 59 }),
  applySharpenFilter: () => {},
  checkImageIsLandscape: async () => false,
  triggerHaptic: () => {},
  alert: (m) => { throw new Error('Unexpected alert: ' + m); }
};
ctxObj.window = ctxObj;
ctxObj.globalThis = ctxObj;

const ctx = vm.createContext(ctxObj);
vm.runInContext(pcCode, ctx);
vm.runInContext([
  escHtmlSrc,
  localDateSnippet,
  bgSnippet,
  mapSnippet,
  subTabSnippet,
  statsTogglesSnippet,
  previewCancelSnippet,
  filterPreviewSnippet,
  saveModalSnippet,
  saveContSnippet,
  countdownSnippet
].join('\n\n'), ctx);

// Patch ctx statsMapInstance as non-null L.map stub so clearLayers/addLayer works directly
ctx.statsMapInstance = ctx.L.map();

// ---------------------------------------------------------------------------
// Test 1: getLocalDateISO & PCApp.localDateStr() UTC+8 early morning test
// ---------------------------------------------------------------------------
const tzDate = vm.runInContext(`
  (() => {
    class MockTzDate extends Date {
      getFullYear() { return 2026; }
      getMonth() { return 11; }
      getDate() { return 6; }
      toISOString() { return '2026-12-05T17:00:00.000Z'; }
    }
    return new MockTzDate('2026-12-05T17:00:00.000Z');
  })()
`, ctx);
assert.equal(ctx.getLocalDateISO(tzDate), '2026-12-06', 'getLocalDateISO must use local Y/M/D even when UTC is yesterday');
assert.equal(ctx.PCApp.localDateStr(tzDate), '2026-12-06', 'PCApp.localDateStr must use local Y/M/D');

// ---------------------------------------------------------------------------
// Test 2: setExistingChekiAsDeskBg does NOT mutate deskBgConfig.zoom/panX/panY
// ---------------------------------------------------------------------------
ctx.setExistingChekiAsDeskBg(201);
assert.equal(ctx.deskBgConfig.zoom, 180, 'card canvas zoom must NOT be mutated');
assert.equal(ctx.deskBgConfig.panX, 42, 'card canvas panX must NOT be mutated');
assert.equal(ctx.deskBgConfig.panY, -18, 'card canvas panY must NOT be mutated');
assert.equal(ctx.deskBgConfig.bgPhotoZoom, 115, 'bgPhotoZoom must update to 115');
assert.equal(ctx.deskBgConfig.bgPhotoPanX, 0, 'bgPhotoPanX must reset to 0');
assert.equal(ctx.deskBgConfig.bgPhotoPanY, 0, 'bgPhotoPanY must reset to 0');
assert.equal(ctx.deskBgConfig.mode, 'custom');

// ---------------------------------------------------------------------------
// Test 3: Stats time-filter sync across sub-tabs, footprint map, view/sort/months
// ---------------------------------------------------------------------------
ctx.switchStatsSubTab('tags');
assert.deepEqual(JSON.parse(JSON.stringify(seenEnhancedCards)), ['2026-03-01', '2026-12-01']);
assert.equal(ctx.cards.length, 4, 'global cards array must be restored after switchStatsSubTab');

ctx.switchStatsSubTab('activity');
assert.deepEqual(JSON.parse(JSON.stringify(seenEnhancedCards)), ['2026-03-01', '2026-12-01']);
assert.equal(ctx.cards.length, 4);

plotMarkers = [];
ctx.renderStatsFootprintMap();
assert.equal(plotMarkers.length, 2, 'footprint map must only plot 2026 markers when filter is YEAR:2026');
assert.deepEqual(JSON.parse(JSON.stringify(plotMarkers.map(m => m.coords))), [[35.3, 139.3], [35.4, 139.4]]);

ctx.setStatsIdolViewMode('list');
assert.deepEqual(JSON.parse(JSON.stringify(seenLeaderboardCards)), ['2026-03-01', '2026-12-01']);
assert.equal(ctx.cards.length, 4);

ctx.cycleStatsIdolSortMode();
assert.deepEqual(JSON.parse(JSON.stringify(seenLeaderboardCards)), ['2026-03-01', '2026-12-01']);
assert.equal(ctx.cards.length, 4);

ctx.toggleStatsShowAllMonths();
assert.deepEqual(JSON.parse(JSON.stringify(seenMonthlyCards)), ['2026-03-01', '2026-12-01']);
assert.equal(ctx.cards.length, 4);

// ---------------------------------------------------------------------------
// Test 4a: Filter preview async race condition + cancel on closeEditModal
// ---------------------------------------------------------------------------
ctx.rawUploadDataUrl = 'data:image/jpeg;base64,SRC_A';
ctx.currentUploadDataUrl = 'data:image/jpeg;base64,SRC_A';
ctx.brightnessVal = 120;
const pA = ctx.applyImageFilterPreview(true);
const imgA = pendingImages.shift();
assert.ok(imgA, 'First preview should create Image A');

// Before Image A resolves, switch to Photo B and higher brightness!
ctx.rawUploadDataUrl = 'data:image/jpeg;base64,SRC_B';
ctx.brightnessVal = 135;
const pB = ctx.applyImageFilterPreview(true);
const imgB = pendingImages.shift();
assert.ok(imgB, 'Second preview should create Image B');

// Complete B first, then stale A afterwards!
imgB.onload();
assert.equal(await pB, true);
assert.equal(ctx.currentUploadDataUrl, 'data:image/jpeg;base64,FILTERED_B_135');

imgA.onload();
assert.equal(await pA, false, 'Stale Image A callback must resolve false and be discarded');
assert.equal(ctx.currentUploadDataUrl, 'data:image/jpeg;base64,FILTERED_B_135', 'Stale Image A must NOT overwrite newer currentUploadDataUrl');

// Trigger preview C, then closeEditModal() BEFORE imgC.onload arrives!
ctx.brightnessVal = 150;
const pC = ctx.applyImageFilterPreview(true);
const imgC = pendingImages.shift();
ctx.closeEditModal();
imgC.onload();
assert.equal(await pC, false, 'Preview after closeEditModal must be cancelled');
assert.equal(ctx.currentUploadDataUrl, '', 'Closed modal must stay empty');

// ---------------------------------------------------------------------------
// Test 4b: Double-tap saveCard & saveAndAddAnotherCard duplicate protection
// ---------------------------------------------------------------------------
ctx.rawUploadDataUrl = 'data:image/jpeg;base64,FINAL';
ctx.currentUploadDataUrl = 'data:image/jpeg;base64,FINAL';
const beforeCount = ctx.cards.length;
const [r1, r2] = await Promise.all([ctx.saveCard(), ctx.saveCard()]);
assert.equal(r1, true, 'First save should succeed');
assert.equal(r2, false, 'Concurrent second save must be blocked');
assert.equal(dbSaveCount, 1, 'saveCardToDB must be invoked ONLY ONCE');
assert.equal(ctx.cards.length, beforeCount + 1, 'cards array must grow by ONLY 1');

// ---------------------------------------------------------------------------
// Test 5: Countdown calculateTimeRemaining +1 day fix & cheerTopics always rendered
// ---------------------------------------------------------------------------
mockedNowMs = new realDate(2026, 11, 6, 22, 0, 0).getTime(); // 2026-12-06 22:00 local
const rTomorrowNight = ctx.calculateTimeRemaining('2026-12-07');
assert.deepEqual(JSON.parse(JSON.stringify(rTomorrowNight)), {
  days: 0,
  hours: 12,
  mins: 0,
  calendarDays: 1,
  isToday: false,
  isPast: false
}, '22:00 -> next day 10:00 must be 0 days 12 hours, NOT 1 day 12 hours!');

const rDayAfter = ctx.calculateTimeRemaining('2026-12-08');
assert.deepEqual(JSON.parse(JSON.stringify(rDayAfter)), {
  days: 1,
  hours: 12,
  mins: 0,
  calendarDays: 2,
  isToday: false,
  isPast: false
});

mockedNowMs = new realDate(2026, 11, 6, 8, 0, 0).getTime(); // 2026-12-06 08:00 local (26h to 12-07 10:00)
const rTomorrowMorning = ctx.calculateTimeRemaining('2026-12-07');
assert.deepEqual(JSON.parse(JSON.stringify(rTomorrowMorning)), {
  days: 1,
  hours: 2,
  mins: 0,
  calendarDays: 1,
  isToday: false,
  isPast: false
});

mockedNowMs = null;

// Empty cheerEvents must still render cheerTopics & reset hero text!
ctx.cheerEvents = [];
ctx.cheerTopics = [{ id: 1, text: '今日好可愛！', done: false }];
domEls.get('talkTopicsList').innerHTML = '';
ctx.updateCountdownDisplays();
assert.ok(domEls.get('talkTopicsList').innerHTML.includes('今日好可愛！'), 'cheerTopics must render even when cheerEvents is empty');
assert.equal(domEls.get('heroEventName').textContent, '尚無應援行程', 'Empty cheerEvents sets empty-state hero title');

console.log('ALL_FIX9_NODE_ASSERTIONS_PASSED');
