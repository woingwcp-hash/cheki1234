import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { repoDir } from './_cheki_bundle.mjs';

const pcJs = fs.readFileSync(path.join(repoDir, 'photocard.js'), 'utf8');
const i18nJs = fs.readFileSync(path.join(repoDir, 'js/cheki-i18n.js'), 'utf8');
const swJs = fs.readFileSync(path.join(repoDir, 'sw.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(repoDir, 'index.html'), 'utf8');

// ---------------------------------------------------------------------------
// 0. Static invariants (SW cache version, module scripts, modal order, dark CSS)
// ---------------------------------------------------------------------------
const swVerMatch = swJs.match(/const CACHE_NAME = 'chekipocket-offline-v(\d+)';/);
assert.ok(swVerMatch && Number(swVerMatch[1]) >= 11, `sw.js CACHE_NAME must be >= v11, got ${swVerMatch?.[0]}`);

const moduleScripts = [...indexHtml.matchAll(/<script src="\.\/js\/cheki-[^"]+\.js"><\/script>/g)].map(m => m[0]);
assert.equal(moduleScripts.length, 8, `index.html must keep exact 8 cheki-* module scripts, got ${moduleScripts.length}`);

const aiModalPos = pcJs.indexOf('id="pcAiRemasterModal"');
const dlModalPos = pcJs.indexOf('id="pcDownloadCenterModal"');
const tradeModalPos = pcJs.indexOf('id="pcTradeModal"');
assert.ok(aiModalPos > 0 && dlModalPos > aiModalPos && tradeModalPos > dlModalPos,
  'pcDownloadCenterModal must stay directly after pcAiRemasterModal and before pcTradeModal');

// Dark mode CSS coverage check for all 9 #pc*Modal modals + new elements
const styleStart = pcJs.indexOf('pcDexCleanStyle');
const styleEnd = pcJs.indexOf('document.head.appendChild(st);', styleStart);
const styleBlock = pcJs.slice(styleStart, styleEnd);
const requiredDarkSelectors = [
  '#pcCreateModal', '#pcEditSeriesModal', '#pcSlotModal', '#pcSlicerModal',
  '#pcScanModal', '#pcAiRemasterModal', '#pcDownloadCenterModal',
  '#pcTradeModal', '#pcBackupModal',
  '#pcDexToolsDetails', '#pcCrossSearchInput', '#pcCrossSearchResults',
  '#pcQuickCountBanner', '#pcSliceAdvancedDetails', '#pcScanModeDetails',
  '#pcScanAdvancedSliders', '#pcBackupAdvancedDetails'
];
for (const sel of requiredDarkSelectors) {
  assert.ok(styleBlock.includes(sel), `Dark mode CSS missing selector ${sel}`);
}

// Check trilingual parity for new i18n keys
for (const key of ['pc.quickCountBtn', 'pc.quickCountActive', 'pc.toolsBtn', 'pc.searchPlaceholder', 'pc.tradeOnlyMarked', 'pc.tradeDefaultNote']) {
  const hits = i18nJs.split(`'${key}'`).length - 1;
  assert.equal(hits, 3, `Expected 3 translations for ${key}, found ${hits}`);
}

// ---------------------------------------------------------------------------
// Minimal DOM + VM Harness
// ---------------------------------------------------------------------------
function makeClassList(initial = '') {
  const set = new Set(String(initial).split(/\s+/).filter(Boolean));
  return {
    add(...a) { a.forEach(c => set.add(c)); },
    remove(...a) { a.forEach(c => set.delete(c)); },
    toggle(c, force) {
      if (force === undefined) {
        if (set.has(c)) { set.delete(c); return false; }
        set.add(c); return true;
      }
      force ? set.add(c) : set.delete(c);
      return Boolean(force);
    },
    contains(c) { return set.has(c); }
  };
}

function makeHarness(initialStorage = {}, customEnv = {}) {
  const els = new Map();
  const storage = new Map(Object.entries(initialStorage));
  const canvasOps = [];
  const toasts = [];
  let confettiCalls = 0;
  let hapticCalls = [];

  const makeEl = (id, init = {}) => ({
    id,
    value: init.value ?? '',
    checked: Boolean(init.checked),
    open: Boolean(init.open),
    textContent: init.textContent ?? '',
    innerHTML: init.innerHTML ?? '',
    className: init.className ?? '',
    style: {},
    dataset: {},
    width: init.width ?? 315,
    height: init.height ?? 440,
    parentElement: { clientWidth: 340 },
    classList: makeClassList(init.className || ''),
    addEventListener() {},
    appendChild() {},
    setAttribute() {},
    getAttribute() { return null; },
    querySelector: () => null,
    querySelectorAll: () => [],
    focus() {},
    remove() {},
    getContext: () => ({
      fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', textBaseline: 'alphabetic',
      fillRect(...a) { canvasOps.push(['fillRect', ...a]); },
      clearRect() {},
      drawImage() { canvasOps.push(['drawImage']); },
      beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
      arc() {}, arcTo() {}, quadraticCurveTo() {}, fill() {}, stroke() {}, save() {}, restore() {}, clip() {},
      fillText(txt) { canvasOps.push(['fillText', String(txt)]); },
      createLinearGradient: () => ({ addColorStop() {} })
    }),
    toDataURL: () => 'data:image/jpeg;base64,FAKE',
    toBlob: (cb) => cb(new Blob(['FAKE'], { type: 'image/jpeg' }))
  });

  const ids = [
    'pcDexRoot', 'pcSlotModal', 'pcSlotModalBody',
    'pcCrossSearchInput', 'pcCrossSearchClearBtn', 'pcCrossSearchResults',
    'pcSlicerModal', 'pcSlicerCanvas', 'pcSlicerEmptyHint', 'pcSlicerCountText',
    'pcSliceModeGrid', 'pcSliceModeAuto', 'pcSliceAutoInputs', 'pcSliceGridInputs',
    'pcSliceRowsInp', 'pcSliceColsInp', 'pcSliceGapWrap', 'pcSliceGapXSlider', 'pcSliceGapYSlider',
    'pcSliceGapXVal', 'pcSliceGapYVal', 'pcSliceTrimSlider', 'pcSliceTrimVal',
    'pcSliceThreshSlider', 'pcSliceThreshVal', 'pcSliceAdvancedDetails',
    'pcScanModal', 'pcScanCanvas', 'pcLiveCamWrap', 'pcLiveCamVideo',
    'pcScanCamInput', 'pcScanFileInput', 'pcQuadActionRow', 'pcScanModeDetails',
    'pcScanModeSummaryText', 'pcScanZoomWrap', 'pcScanFineRotWrap', 'pcScanAdvancedSliders',
    'pcScanZoom', 'pcScanZoomVal', 'pcScanFineRot', 'pcScanFineRotVal',
    'pcScanDeglare', 'pcScanDeglareVal', 'pcScanSharpen', 'pcScanSharpenVal',
    'pcScanBright', 'pcScanBrightVal', 'pcScanRadius', 'pcScanRadiusVal',
    'pcRatioBtn_63x88', 'pcRatioBtn_55x85', 'pcRatioBtn_89x127',
    'pcModeBtnQuad', 'pcModeBtnAdjust', 'pcFixOldCornerBtn', 'pcScanSaveSubmitBtn', 'pcScanTitle', 'pcScanSubTitle',
    'pcTradeModal', 'pcTradeCanvas', 'pcTradeSeekMissing', 'pcTradeSeekWish',
    'pcTradeCols3', 'pcTradeCols6', 'pcTradeOnlyMarkedCb', 'pcTradeNoteInput',
    'pcBackupModal', 'pcBackupStatusText', 'pcBackupAdvancedDetails', 'pcBackupAdvBadge',
    'pcCleanCacheBtn', 'pcBackupAuthBtn'
  ];
  for (const id of ids) els.set(id, makeEl(id));
  els.get('pcSliceRowsInp').value = '3';
  els.get('pcSliceColsInp').value = '9';
  els.get('pcScanZoom').value = '100';
  els.get('pcScanFineRot').value = '0';
  els.get('pcScanDeglare').value = '15';
  els.get('pcScanSharpen').value = '20';
  els.get('pcScanBright').value = '100';
  els.get('pcScanRadius').value = '6';
  els.get('pcCleanCacheBtn').classList.add('hidden');
  els.get('pcBackupAdvBadge').classList.add('hidden');

  const mountedHtml = [];
  const doc = {
    body: { appendChild(el) { if (el?.innerHTML) mountedHtml.push(el.innerHTML); }, dataset: {} },
    head: { appendChild(el) { if (el?.textContent) mountedHtml.push(el.textContent); } },
    createElement(tag) {
      const el = makeEl(`_gen_${tag}`);
      return el;
    },
    getElementById: (id) => els.get(id) || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}
  };

  let pendingDraft = null;
  const revokedUrls = [];
  const sandbox = {
    console, Math, Date, Set, Map, Array, Object, Number, String, Boolean, JSON, Promise, RegExp, Error, Uint8Array, Blob,
    encodeURIComponent, decodeURIComponent,
    setTimeout: (fn) => setTimeout(fn, 0),
    clearTimeout,
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    innerWidth: 412,
    innerHeight: 915,
    addEventListener() {},
    navigator: {},
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    },
    document: doc,
    URL: {
      createObjectURL: () => `blob:mock/${Math.random()}`,
      revokeObjectURL: (u) => revokedUrls.push(u)
    },
    alert() {},
    confirm: () => true,
    showChekiToast: (msg) => toasts.push(msg),
    fireCheerConfetti: () => { confettiCalls++; },
    triggerHaptic: (ms) => hapticCalls.push(ms),
    readPendingCameraDraft: () => pendingDraft,
    clearPendingCameraDraft: () => { pendingDraft = null; },
    getSavedGoogleClientId: () => '',
    isGoogleDriveConnected: () => false,
    ...customEnv
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  vm.createContext(sandbox);
  vm.runInContext(pcJs, sandbox, { filename: 'photocard.js' });
  const PC = sandbox.PCApp;

  return {
    PC, sandbox, els, storage, canvasOps, toasts, revokedUrls, mountedHtml,
    setPendingDraft: (d) => { pendingDraft = d; },
    getConfetti: () => confettiCalls,
    getHaptics: () => hapticCalls
  };
}

// ---------------------------------------------------------------------------
// 1. P0 restorePendingCameraSession() — production seriesList + legacy series
// ---------------------------------------------------------------------------
{
  const h = makeHarness();
  let openedArgs = null;
  h.PC.toggleMode = (m) => { h.PC.state.mode = m; };
  h.PC.openCardScanner = (...args) => { openedArgs = args; };
  h.PC.state.seriesList = [{ id: 'ser_prod_1', title: 'Prod 1', slots: [{ idx: 1, qty: 0 }] }, { id: 'ser_prod_2', title: 'Prod 2', slots: [{ idx: 1, qty: 0 }] }];
  h.PC.state.activeSeriesId = 'ser_prod_1';
  h.setPendingDraft({ context: 'pc', pcSeriesId: 'ser_prod_2', pcSlotIdx: 1, pcTargetSide: 'back' });
  assert.equal(h.PC.restorePendingCameraSession(), true);
  assert.equal(h.PC.state.activeSeriesId, 'ser_prod_2', 'must restore activeSeriesId from state.seriesList');
  assert.equal(h.storage.get('pc_active_series_id'), 'ser_prod_2', 'must persist pc_active_series_id');
  assert.deepEqual(openedArgs, [1, 'back']);

  // Legacy mock fallback (state.series)
  const h2 = makeHarness();
  h2.PC.toggleMode = (m) => { h2.PC.state.mode = m; };
  h2.PC.openCardScanner = () => {};
  h2.PC.state.seriesList = [];
  h2.PC.state.series = [{ id: 'ser_legacy_9', title: 'Legacy', slots: [{ idx: 1, qty: 0 }] }];
  h2.PC.state.activeSeriesId = 'other';
  h2.setPendingDraft({ context: 'pc', pcSeriesId: 'ser_legacy_9', pcSlotIdx: 1, pcTargetSide: 'front' });
  assert.equal(h2.PC.restorePendingCameraSession(), true);
  assert.equal(h2.PC.state.activeSeriesId, 'ser_legacy_9', 'must still support legacy state.series');
}

// ---------------------------------------------------------------------------
// 2. Fast Count Mode (toggle, 0->1 unlock/wish clear/confetti, clamp >= 0, no modal, pills)
// ---------------------------------------------------------------------------
{
  const h = makeHarness();
  const s = {
    id: 'ser_qc', title: 'Summer Set', ratio: '63x88', groupCols: 3, backImage: '',
    slots: [
      { idx: 1, member: 'Aoi', qty: 0, wish: true, rarity: 'N', sampleImg: '', realImg: '' },
      { idx: 2, member: 'Hina', qty: 2, wish: false, rarity: 'SR', sampleImg: '', realImg: '' }
    ]
  };
  h.PC.state.seriesList = [s];
  h.PC.state.activeSeriesId = 'ser_qc';
  let saveCalls = 0;
  h.PC.saveSeries = async () => { saveCalls++; return true; };

  assert.equal(h.PC.state.quickCountMode, false);
  h.PC.toggleQuickCountMode();
  assert.equal(h.PC.state.quickCountMode, true);
  assert.ok(h.els.get('pcDexRoot').innerHTML.includes('id="pcQuickCountBanner"'), 'banner must show when quickCountMode is ON');

  const card0Html = h.PC.renderSlotCardHtml(s.slots[0], s);
  assert.ok(card0Html.includes('PCApp.quickAdjustSlotQty(1, 1)'), 'card click must increment qty in fast count mode');
  assert.ok(card0Html.includes('pc-qc-inspect-pill'), 'inspect pill must be rendered');
  assert.ok(!card0Html.includes('pc-qc-minus-pill'), 'minus pill must be hidden when qty === 0');

  const card2Html = h.PC.renderSlotCardHtml(s.slots[1], s);
  assert.ok(card2Html.includes('pc-qc-minus-pill'), 'minus pill must be rendered when qty > 0');

  // Hide modal check
  h.els.get('pcSlotModal').classList.add('hidden');

  // Increment 0 -> 1
  await h.PC.quickAdjustSlotQty(1, 1);
  assert.equal(s.slots[0].qty, 1);
  assert.equal(s.slots[0].wish, false, '0->1 must clear wish');
  assert.ok(h.els.get('pcDexRoot').innerHTML.includes('pc-unlock-anim'), '0->1 render must apply pc-unlock-anim');
  assert.equal(h.PC.state.justUnlockedIdx, -1, 'justUnlockedIdx must reset after one-shot render');
  assert.equal(h.getConfetti(), 1, '0->1 must trigger confetti');
  assert.equal(saveCalls, 1);
  assert.equal(h.els.get('pcSlotModal').classList.contains('hidden'), true, 'fast count must NOT open pcSlotModal');

  // Decrement 1 -> 0 -> clamp at 0
  await h.PC.quickAdjustSlotQty(1, -1);
  assert.equal(s.slots[0].qty, 0);
  const savesBeforeClamp = saveCalls;
  await h.PC.quickAdjustSlotQty(1, -1);
  assert.equal(s.slots[0].qty, 0, 'qty must clamp >= 0');
  assert.equal(saveCalls, savesBeforeClamp, 'no redundant save when clamped at 0');
}

// ---------------------------------------------------------------------------
// 3. Cross-series search + XSS escape + accurate counts + clear + jump
// ---------------------------------------------------------------------------
{
  const h = makeHarness();
  const xss = '<img src=x onerror=alert(1)>';
  h.PC.state.seriesList = [
    {
      id: 'ser_a', title: `Alpha ${xss}`, ratio: '63x88', groupCols: 3,
      slots: [
        { idx: 1, member: `Mei ${xss}`, variant: 'A', qty: 2, wish: false },
        { idx: 2, member: 'Sora', variant: 'B', qty: 0, wish: true }
      ]
    },
    {
      id: 'ser_b', title: 'Beta', ratio: '63x88', groupCols: 3,
      slots: [
        { idx: 1, member: 'Mei', variant: 'C', qty: 1, wish: false },
        { idx: 2, member: 'Mei', variant: 'D', qty: 0, wish: false }
      ]
    }
  ];
  h.PC.state.activeSeriesId = 'ser_a';

  // Search "Mei": 3 matches, 2 owned (qty 2 + qty 1), 1 dup (qty 2)
  h.PC.onDexSearchInput('Mei');
  const resEl = h.els.get('pcCrossSearchResults');
  assert.equal(resEl.classList.contains('hidden'), false);
  assert.equal(h.els.get('pcCrossSearchClearBtn').classList.contains('hidden'), false);
  assert.ok(resEl.innerHTML.includes('跨系列配對 3 張'), `expected 3 matches, got: ${resEl.innerHTML}`);
  assert.ok(resEl.innerHTML.includes('已收 2'), 'expected 2 owned');
  assert.ok(resEl.innerHTML.includes('複數 1'), 'expected 1 duplicate');
  assert.ok(!resEl.innerHTML.includes('<img src=x onerror=alert(1)>'), 'must escape raw XSS payload');
  assert.ok(resEl.innerHTML.includes('&lt;img src=x onerror=alert(1)&gt;'), 'escaped payload should appear');

  // Empty-match XSS escape
  const noMatchHtml = h.PC.buildCrossSearchResultsHtml(xss);
  assert.ok(!noMatchHtml.includes('<img src=x'), 'empty-match query must be escaped');
  assert.ok(noMatchHtml.includes('&lt;img src=x'), 'escaped empty-match query');

  // Jump to ser_b slot 2
  let clickedIdx = -1;
  h.PC.onSlotClick = (i) => { clickedIdx = i; };
  h.PC.jumpToSeriesSlot('ser_b', 2);
  assert.equal(h.PC.state.activeSeriesId, 'ser_b');
  assert.equal(h.storage.get('pc_active_series_id'), 'ser_b');
  assert.equal(clickedIdx, 2);

  // Clear search
  h.els.get('pcCrossSearchInput').value = 'Mei';
  h.PC.clearDexSearch();
  assert.equal(h.PC.state.searchQuery, '');
  assert.equal(h.els.get('pcCrossSearchInput').value, '');
  assert.equal(resEl.classList.contains('hidden'), true);
  assert.equal(h.els.get('pcCrossSearchClearBtn').classList.contains('hidden'), true);
}

// ---------------------------------------------------------------------------
// 4. Thumbnail cache graceful Node fallback + evictSeriesThumbCache
// ---------------------------------------------------------------------------
{
  const h = makeHarness();
  const bigData = 'data:image/jpeg;base64,' + 'A'.repeat(50000);
  const key = h.PC.makeSlotThumbKey('ser_t1', 1, 'real', bigData);
  assert.ok(key.startsWith('ser_t1_1_real_'), 'key format');
  // In Node (no Image constructor), must gracefully return original src
  assert.equal(h.PC.getSlotThumbSrc(bigData, key, 'ser_t1'), bigData);

  // Evict series entries and revoke blob URLs
  h.PC._slotThumbCache.clear();
  h.PC._slotThumbCache.set('k1', { url: 'blob:mock/t1', seriesId: 'ser_del' });
  h.PC._slotThumbCache.set('k2', { url: 'blob:mock/t2', seriesId: 'ser_keep' });
  h.PC.evictSeriesThumbCache('ser_del');
  assert.equal(h.PC._slotThumbCache.has('k1'), false);
  assert.equal(h.PC._slotThumbCache.has('k2'), true);
  assert.deepEqual(h.revokedUrls, ['blob:mock/t1']);
}

// ---------------------------------------------------------------------------
// 5. Slicer defaults, tab order, collapsed advanced details, prefill, gap toggle
// ---------------------------------------------------------------------------
{
  const h = makeHarness();
  assert.equal(h.PC.slicer.mode, 'grid', 'default slicer mode must be grid');

  h.els.delete('pcSlicerModal');
  h.PC.mountSlicerAndScannerUI();
  const ui = h.mountedHtml.join('\n');
  const gridTabPos = ui.indexOf('id="pcSliceModeGrid"');
  const autoTabPos = ui.indexOf('id="pcSliceModeAuto"');
  assert.ok(gridTabPos > 0 && autoTabPos > gridTabPos, '#pcSliceModeGrid must appear before #pcSliceModeAuto');
  assert.match(ui, /<details id="pcSliceAdvancedDetails" class="pc-ai-collapse[^"]*">/, '#pcSliceAdvancedDetails must be collapsed (no open attr)');
  assert.ok(!/<details id="pcSliceAdvancedDetails"[^>]*\bopen\b/.test(ui));
  assert.ok(ui.includes('id="pcSliceGapWrap"'), '#pcSliceGapWrap must exist');

  // Auto-prefill rows/cols from active series
  h.PC.state.seriesList = [{ id: 'ser_sl', title: 'Slicer', groupCols: 4, slots: Array.from({ length: 10 }, (_, i) => ({ idx: i + 1, qty: 0 })) }];
  h.PC.state.activeSeriesId = 'ser_sl';
  h.PC.openSlicerModal();
  assert.equal(h.els.get('pcSliceColsInp').value, '4', 'must prefill groupCols');
  assert.equal(h.els.get('pcSliceRowsInp').value, '3', 'must prefill ceil(10/4)=3 rows');
  assert.equal(h.els.get('pcSliceGapWrap').classList.contains('hidden'), false, 'gap wrap visible in grid mode');

  // Toggle to auto hides gap wrap
  h.PC.setSlicerMode('auto');
  assert.equal(h.els.get('pcSliceGapWrap').classList.contains('hidden'), true, 'gap wrap hidden in auto mode');
}

// ---------------------------------------------------------------------------
// 6. Scanner simplification + required IDs + live summary text
// ---------------------------------------------------------------------------
{
  const h = makeHarness();
  h.els.delete('pcSlicerModal');
  h.PC.mountSlicerAndScannerUI();
  const ui = h.mountedHtml.join('\n');

  assert.match(ui, /<details id="pcScanModeDetails" class="pc-ai-collapse[^"]*">/, '#pcScanModeDetails must be collapsed');
  assert.ok(!/<details id="pcScanModeDetails"[^>]*\bopen\b/.test(ui));
  assert.match(ui, /<details id="pcScanAdvancedSliders" class="pc-ai-collapse[^"]*">/, '#pcScanAdvancedSliders must be collapsed');
  assert.ok(!/<details id="pcScanAdvancedSliders"[^>]*\bopen\b/.test(ui));
  assert.ok(ui.includes('id="pcScanModeSummaryText"'), '#pcScanModeSummaryText required');

  // 2-button capture row
  assert.match(ui, /<div class="grid grid-cols-2 gap-1\.5 w-full">\s*<button[^>]*onclick="PCApp\.triggerSystemCameraScan\(\)"[^>]*>[\s\S]*?<button[^>]*pcScanFileInput[^>]*>/,
    'capture row must be 2-button grid-cols-2 (system camera + gallery)');

  // All required IDs preserved
  for (const id of [
    'pcSlicerModal', 'pcScanModal', 'pcScanCanvas', 'pcLiveCamWrap', 'pcLiveCamVideo',
    'pcScanCamInput', 'pcScanFileInput', 'pcQuadActionRow', 'pcScanZoomWrap', 'pcScanFineRotWrap',
    'pcScanZoom', 'pcScanFineRot', 'pcScanDeglare', 'pcScanSharpen', 'pcScanBright', 'pcScanRadius',
    'pcRatioBtn_63x88', 'pcRatioBtn_55x85', 'pcRatioBtn_89x127', 'pcModeBtnQuad', 'pcModeBtnAdjust',
    'pcFixOldCornerBtn', 'pcSliceRowsInp', 'pcSliceColsInp', 'pcSliceGapXSlider', 'pcSliceGapYSlider',
    'pcSliceTrimSlider', 'pcSliceThreshSlider'
  ]) {
    assert.ok(ui.includes(`id="${id}"`), `Required scanner/slicer ID missing: ${id}`);
  }

  // Live summary text updates
  h.PC.scanner.ratioKey = '55x85';
  h.PC.scanner.cropMode = 'adjust';
  h.PC.updateScannerControlsUI();
  assert.ok(h.els.get('pcScanModeSummaryText').textContent.includes('55×85'), 'summary must show 55×85');
  assert.ok(h.els.get('pcScanModeSummaryText').textContent.includes('拖曳縮放'), 'summary must show adjust mode');
  h.PC.scanner.ratioKey = '63x88';
  h.PC.scanner.cropMode = 'quad';
  h.PC.updateScannerControlsUI();
  assert.ok(h.els.get('pcScanModeSummaryText').textContent.includes('63×88'), 'summary must show 63×88');
  assert.ok(h.els.get('pcScanModeSummaryText').textContent.includes('四角裁切'), 'summary must show quad mode');
}

// ---------------------------------------------------------------------------
// 7. Trade Sheet note persistence + onlyMarked filter + 0-match empty state
// ---------------------------------------------------------------------------
{
  const h = makeHarness({ pc_trade_note: 'Saved Note HK' });
  assert.equal(h.PC.tradeCfg.note, 'Saved Note HK', 'tradeCfg.note must load from localStorage');
  assert.equal(h.PC.tradeCfg.onlyMarked, false);

  h.PC.onTradeNoteInput('Updated Trade Note');
  assert.equal(h.storage.get('pc_trade_note'), 'Updated Trade Note', 'onTradeNoteInput must persist to localStorage');

  const s = {
    id: 'ser_tr', title: 'Trade Set', ratio: '63x88', groupCols: 3,
    slots: [
      { idx: 1, member: 'A', qty: 1, wish: false }, // neither give nor seek
      { idx: 2, member: 'B', qty: 1, wish: false }
    ]
  };
  // All qty=1, no wish => 0 matches with onlyMarked=true
  h.PC.tradeCfg.seekMode = 'missing';
  h.PC.tradeCfg.onlyMarked = true;
  h.PC.state.seriesList = [s];
  h.PC.state.activeSeriesId = 'ser_tr';
  h.PC.openTradeSheetModal();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(h.els.get('pcTradeNoteInput').value, 'Updated Trade Note');
  h.canvasOps.length = 0;
  await h.PC.renderTradeSheetCanvas();
  const texts = h.canvasOps.filter(op => op[0] === 'fillText').map(op => op[1]);
  assert.ok(texts.some(t => t.includes('目前沒有符合')), '0-match empty state must be drawn on canvas');
  assert.ok(!texts.includes('#1'), 'unmarked card #1 must be excluded');

  // Add a duplicate + a missing card => only those 2 drawn
  s.slots.push({ idx: 3, member: 'C', qty: 2, wish: false }, { idx: 4, member: 'D', qty: 0, wish: false });
  h.canvasOps.length = 0;
  await h.PC.renderTradeSheetCanvas();
  const texts2 = h.canvasOps.filter(op => op[0] === 'fillText').map(op => op[1]);
  assert.ok(!texts2.includes('#1') && !texts2.includes('#2'), 'unmarked cards excluded');
  assert.ok(texts2.includes('#3') && texts2.includes('#4'), 'dup #3 and missing #4 included');
}

// ---------------------------------------------------------------------------
// 8. Backup modal (#pcBackupAdvancedDetails collapsed + #pcBackupAdvBadge toggle)
// ---------------------------------------------------------------------------
{
  const h = makeHarness();
  assert.match(pcJs, /<details id="pcBackupAdvancedDetails" class="pc-ai-collapse[^"]*">/, '#pcBackupAdvancedDetails must be collapsed');
  assert.ok(!/<details id="pcBackupAdvancedDetails"[^>]*\bopen\b/.test(pcJs));

  // Small/no redundant cache => badge hidden
  h.PC.getRedundantCacheStats = () => ({ count: 1, bytes: 50000 });
  h.PC.openPcBackupModal();
  assert.equal(h.els.get('pcBackupAdvBadge').classList.contains('hidden'), true, 'badge hidden <= 100 KB');
  assert.equal(h.els.get('pcCleanCacheBtn').classList.contains('hidden'), true);

  // > 100 KB redundant cache => badge visible
  h.PC.getRedundantCacheStats = () => ({ count: 3, bytes: 1500000 });
  h.PC.openPcBackupModal();
  assert.equal(h.els.get('pcBackupAdvBadge').classList.contains('hidden'), false, 'badge visible > 100 KB');
  assert.match(h.els.get('pcBackupAdvBadge').textContent, /1\.4MB/, 'badge shows MB size');
  assert.equal(h.els.get('pcCleanCacheBtn').classList.contains('hidden'), false);
}

console.log('ALL_PC_SWARM_NODE_ASSERTIONS_PASSED');
