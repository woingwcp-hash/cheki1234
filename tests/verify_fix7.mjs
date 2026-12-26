import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

import { photocardJs as pcCode, combinedChekiSource as htmlCode } from './_cheki_bundle.mjs';

function makeClassList(initial = []) {
  const set = new Set(initial.filter(Boolean));
  return {
    add: (...cls) => cls.forEach(c => c && set.add(c)),
    remove: (...cls) => cls.forEach(c => set.delete(c)),
    toggle: (c, force) => {
      if (force === true) { set.add(c); return true; }
      if (force === false) { set.delete(c); return false; }
      if (set.has(c)) { set.delete(c); return false; }
      set.add(c); return true;
    },
    contains: (c) => set.has(c),
    toString: () => [...set].join(' ')
  };
}

function makeEl(tag, opts = {}) {
  let _innerHTML = opts.innerHTML || '';
  const el = {
    tagName: tag.toUpperCase(),
    id: opts.id || '',
    className: opts.className || '',
    classList: makeClassList((opts.className || '').split(/\s+/)),
    style: opts.style || {},
    value: opts.value ?? '',
    checked: Boolean(opts.checked),
    textContent: opts.textContent ?? '',
    scrollTop: 0,
    disabled: false,
    open: false,
    dataset: {},
    parentElement: opts.parentElement || null,
    firstElementChild: null,
    children: [],
    insertBefore(child) {
      this.children.unshift(child);
      this.firstElementChild = this.children[0] || null;
      child.parentElement = this;
      if (child.id) elements.set(child.id, child);
      return child;
    },
    appendChild(child) {
      this.children.push(child);
      this.firstElementChild = this.children[0] || null;
      child.parentElement = this;
      if (child.id) elements.set(child.id, child);
      return child;
    },
    querySelectorAll: () => [],
    setPointerCapture: () => {},
    focus: () => {},
    blur: () => {},
    click: () => {},
    getContext: () => ({
      fillStyle: '', font: '', textAlign: '', textBaseline: '',
      fillRect: () => {}, fillText: () => {}, drawImage: () => {},
      beginPath: () => {}, moveTo: () => {}, arcTo: () => {}, closePath: () => {},
      clip: () => {}, save: () => {}, restore: () => {},
      clearRect: () => {}, strokeRect: () => {}, stroke: () => {}, fill: () => {}
    }),
    get innerHTML() { return _innerHTML; },
    set innerHTML(val) {
      _innerHTML = String(val);
      if (this.id === 'pcSlotModalBody') {
        syncSlotFormInputsFromHtml(_innerHTML);
      }
    }
  };
  if (el.id) elements.set(el.id, el);
  return el;
}

const elements = new Map();
const decodeAttr = (s) => String(s || '')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function syncSlotFormInputsFromHtml(html) {
  const memberM = html.match(/id="pcEditSlotMember"[^>]*value="([^"]*)"/);
  const variantM = html.match(/id="pcEditSlotVariant"[^>]*value="([^"]*)"/);
  const dateM = html.match(/id="pcEditSlotDate"[^>]*value="([^"]*)"/);
  const noteM = html.match(/id="pcEditSlotNote"[^>]*>([\s\S]*?)<\/textarea>/);
  const cbTag = html.match(/<input id="pcEditSlotApplyRowCb"[^>]*>/);

  const setOrMake = (id, tag, props) => {
    const el = elements.get(id) || makeEl(tag, { id });
    Object.assign(el, props);
    elements.set(id, el);
  };
  setOrMake('pcEditSlotMember', 'input', { value: decodeAttr(memberM?.[1] || '') });
  setOrMake('pcEditSlotVariant', 'input', { value: decodeAttr(variantM?.[1] || '') });
  setOrMake('pcEditSlotDate', 'input', { value: decodeAttr(dateM?.[1] || '') });
  setOrMake('pcEditSlotNote', 'textarea', { value: decodeAttr(noteM?.[1] || '') });
  setOrMake('pcEditSlotApplyRowCb', 'input', { checked: /\bchecked\b/.test(cbTag?.[0] || '') });
}

// Create Cheki DOM nodes
const mainEl = makeEl('main');
const headerRightBox = makeEl('div', { id: 'headerRightBox' });
const topSearchBtn = makeEl('button', { id: 'topSearchBtn', className: 'w-9 h-9 bg-white', parentElement: headerRightBox });
headerRightBox.appendChild(topSearchBtn);
const searchBar = makeEl('div', { id: 'searchBar', className: 'hidden' });
const searchInput = makeEl('input', { id: 'searchInput', value: '花音' });
const compactBar = makeEl('div', { id: 'activeSearchCompactBar', className: 'hidden' });
const floatNav = makeEl('div', { id: 'floatingBinderNavWrap', style: {} });
const batchDock = makeEl('div', { id: 'binderBatchFloatingDock', className: '' });
const scrubberList = makeEl('div', { id: 'monthScrubberList', className: '' });
const pcRoot = makeEl('div', { id: 'pcDexRoot', className: 'hidden' });

const tabs = ['albums', 'binder', 'calendar', 'stats', 'desk'];
tabs.forEach(t => {
  makeEl('section', { id: `tab-${t}`, className: t === 'binder' ? '' : 'hidden' });
  makeEl('button', {
    id: `nav-${t}`,
    className: t === 'binder' ? 'text-cheki-accent font-black' : 'text-zinc-400 font-bold'
  });
});

// Photocard modal nodes
['pcCreateModal', 'pcEditSeriesModal', 'pcSlotModal', 'pcSlicerModal', 'pcScanModal', 'pcAiRemasterModal', 'pcDownloadCenterModal', 'pcTradeModal', 'pcBackupModal'].forEach(id => {
  makeEl('div', { id, className: 'hidden' });
});
makeEl('div', { id: 'pcSlotModalBody' });
makeEl('div', { id: 'pc3DCardInner' });
makeEl('button', { id: 'pc3DFlipBtn' });
makeEl('input', { id: 'pcEditSeriesTitle', value: '' });
makeEl('select', { id: 'pcEditSeriesRatio', value: '63x88' });
makeEl('input', { id: 'pcEditSeriesCols', value: '3' });
makeEl('textarea', { id: 'pcEditSeriesMembers', value: '' });
makeEl('strong', { id: 'pcEditSeriesSlotCount', textContent: '0' });
makeEl('canvas', { id: 'pcScanCanvas', className: 'hidden' });
Object.keys({ '63x88': 1, '55x85': 1, '89x127': 1 }).forEach(k => makeEl('button', { id: `pcRatioBtn_${k}` }));

const calls = [];
let storageMap = new Map();
let multiSelectActive = true;

const ctxObj = {
  addEventListener: () => {},
  triggerHaptic: (n) => calls.push(['haptic', n]),
  fireCheerConfetti: () => calls.push(['confetti']),
  showChekiToast: (m) => calls.push(['toast', m]),
  toggleBinderMultiSelectMode: (v) => {
    multiSelectActive = Boolean(v);
    calls.push(['multiSelect', multiSelectActive]);
    ctxObj.renderBinderBatchFloatingDock();
  },
  renderBinderBatchFloatingDock: null,
  switchTab: (t) => {
    tabs.forEach(x => {
      elements.get(`tab-${x}`).classList.toggle('hidden', x !== t);
      const nb = elements.get(`nav-${x}`);
      if (x === t) { nb.classList.remove('text-zinc-400'); nb.classList.add('text-cheki-accent', 'font-black'); }
      else { nb.classList.add('text-zinc-400'); nb.classList.remove('text-cheki-accent', 'font-black'); }
    });
    calls.push(['origSwitchTab', t]);
  },
  openAddModal: () => calls.push(['origOpenAddModal']),
  toggleSearchBar: () => {
    searchBar.classList.remove('hidden');
    compactBar.classList.add('hidden');
    calls.push(['origToggleSearchBar']);
  },
  expandSearchPanel: () => {
    searchBar.classList.remove('hidden');
    compactBar.classList.add('hidden');
    calls.push(['origExpandSearchPanel']);
  },
  openInspectModal: (id) => calls.push(['origOpenInspectModal', id]),
  document: {
    head: makeEl('head'),
    body: makeEl('body'),
    createElement: (tag) => makeEl(tag),
    getElementById: (id) => elements.get(id) || null,
    querySelector: (sel) => sel === 'main' ? mainEl : (sel === 'header button' ? topSearchBtn : null),
    querySelectorAll: () => [],
    addEventListener: () => {}
  },
  localStorage: {
    getItem: (k) => storageMap.has(k) ? storageMap.get(k) : null,
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: (k) => storageMap.delete(k)
  },
  confirm: () => true,
  alert: (m) => calls.push(['alert', m]),
  prompt: () => 'Renamed Member Row',
  setTimeout,
  clearTimeout,
  requestAnimationFrame: (cb) => { cb(); return 1; },
  console,
  performance,
  URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
  Blob,
  currentTab: 'binder',
  binderMultiSelectActive: true,
  binderSelectedIdSet: new Set(['c1']),
  ensureBinderBatchFloatingDock: () => {},
};
ctxObj.window = ctxObj;
ctxObj.globalThis = ctxObj;
const windowObj = ctxObj;

// Extract exact renderBinderBatchFloatingDock from modular JS and wire it into VM to test index/module change too!
const dockMatch = htmlCode.match(/function renderBinderBatchFloatingDock\(\)\s*\{[\s\S]*?\n\s*\}(?=\s*\n\s*\/\/ 儲存完批次修改後)/);
assert.ok(dockMatch, 'Expected renderBinderBatchFloatingDock in Cheki modules');
const dockFnBody = dockMatch[0] + '\nwindow.renderBinderBatchFloatingDock = renderBinderBatchFloatingDock;';

const ctx = vm.createContext(ctxObj);
vm.runInContext(pcCode, ctx);

// Patch ctx globals for renderBinderBatchFloatingDock test
vm.runInContext(`
  window.ensureBinderBatchFloatingDock = ensureBinderBatchFloatingDock;
  function getDockTestWrapper() { return { setMulti: (v) => { binderMultiSelectActive = v; }, getMulti: () => binderMultiSelectActive }; }
  ${dockFnBody}
`, ctx);
const dockTest = ctx.getDockTestWrapper();
windowObj.renderBinderBatchFloatingDock = ctx.window.renderBinderBatchFloatingDock;

const PCApp = ctx.window.PCApp;

// Seed realistic series (with some slots missing groupIdx to test Bug #4)
const seedSeries = {
  id: 'pcs_test',
  title: 'Original Series',
  groupCols: 3,
  cardRatio: '63x88',
  backImage: 'data:image/jpeg;base64,SERIESBACK',
  createdAt: 1000,
  slots: [
    { idx: 1, member: 'LegacyA', variant: 'A', sampleImg: 'data:image/jpeg;base64,SAMPLE1', realImg: '', realBackImg: '', qty: 0, wish: true, rarity: 'N', note: '' },
    { idx: 2, groupIdx: null, member: 'LegacyA', variant: 'B', sampleImg: '', realImg: '', realBackImg: '', qty: 0, wish: false, rarity: 'N', note: '' },
    { idx: 3, member: 'LegacyA', variant: 'C', sampleImg: '', realImg: '', realBackImg: '', qty: 0, wish: false, rarity: 'N', note: '' },
    { idx: 4, member: 'LegacyB', variant: 'A', sampleImg: '', realImg: 'data:image/jpeg;base64,REAL4', realBackImg: 'data:image/jpeg;base64,AIBACK4', preAiBackImg: 'data:image/jpeg;base64,ORIGBACK4', scanSrcBackImg: 'data:image/jpeg;base64,SRC4', qty: 1, wish: false, rarity: 'SIGN', note: '' },
    { idx: 5, member: 'LegacyB', variant: 'B', sampleImg: '', realImg: '', realBackImg: 'data:image/jpeg;base64,BACKONLY5', preAiBackImg: 'data:image/jpeg;base64,ORIGBACK5', scanSrcBackImg: 'data:image/jpeg;base64,SRC5', qty: 1, wish: false, rarity: 'HOLO', note: '' },
    { idx: 6, member: 'LegacyB', variant: 'C', sampleImg: '', realImg: '', realBackImg: '', qty: 0, wish: false, rarity: 'N', note: '' }
  ]
};
PCApp.state.seriesList = [seedSeries];
PCApp.state.activeSeriesId = seedSeries.id;

let saveCount = 0;
PCApp.saveSeries = async (s) => {
  saveCount++;
  const i = PCApp.state.seriesList.findIndex(x => x.id === s.id);
  if (i >= 0) PCApp.state.seriesList[i] = s;
  return true;
};

// Mount header switch btn & wrappers
PCApp.mountHeaderSwitchBtn();
assert.ok(elements.get('topPcModeSwitchBtn'), 'Expected #topPcModeSwitchBtn mounted');

// ---------------------------------------------------------------------------
// 1. Mode collision checks
// ---------------------------------------------------------------------------
compactBar.classList.remove('hidden');
topSearchBtn.classList.add('bg-pink-200');
topSearchBtn.classList.remove('bg-white');

PCApp.toggleMode('pc');
assert.equal(PCApp.state.mode, 'pc');
assert.ok(mainEl.classList.contains('hidden'), 'main should be hidden in pc mode');
assert.ok(!pcRoot.classList.contains('hidden'), 'pcDexRoot should be visible in pc mode');
assert.equal(floatNav.style.display, 'none', '#floatingBinderNavWrap must stay hidden in pc mode');
assert.ok(batchDock.classList.contains('hidden'), '#binderBatchFloatingDock must stay hidden in pc mode');
assert.ok(compactBar.classList.contains('hidden'), '#activeSearchCompactBar must hide in pc mode');
assert.ok(searchBar.classList.contains('hidden'), '#searchBar must hide in pc mode');
assert.ok(scrubberList.classList.contains('hidden'), '#monthScrubberList must hide in pc mode');
assert.equal(multiSelectActive, false, 'binder multi-select must be turned off when entering pc mode');
tabs.forEach(t => {
  const nb = elements.get(`nav-${t}`);
  assert.ok(!nb.classList.contains('text-cheki-accent'), `nav-${t} should not have text-cheki-accent in pc mode`);
  assert.ok(!nb.classList.contains('font-black'), `nav-${t} should not have font-black in pc mode`);
  assert.ok(nb.classList.contains('text-zinc-400'), `nav-${t} should have text-zinc-400 in pc mode`);
});

// Re-invoking renderBinderBatchFloatingDock while in pc mode must keep floatNav & batchDock hidden
dockTest.setMulti(true);
windowObj.renderBinderBatchFloatingDock();
assert.equal(floatNav.style.display, 'none', 'renderBinderBatchFloatingDock must NOT unhide floatNav during pc mode');
assert.ok(batchDock.classList.contains('hidden'), 'renderBinderBatchFloatingDock must NOT show batchDock during pc mode');
dockTest.setMulti(false);

// Exiting via wrapped entrypoints (openAddModal, toggleSearchBar, expandSearchPanel, openInspectModal, switchTab)
['pcSlotModal', 'pcEditSeriesModal', 'pcAiRemasterModal'].forEach(id => elements.get(id).classList.remove('hidden'));
PCApp.liveCamStream = { getTracks: () => [{ stop: () => calls.push(['camStopped']) }] };
windowObj.openAddModal();
assert.equal(PCApp.state.mode, 'cheki', 'openAddModal from pc mode must exit pc mode');
assert.ok(calls.some(c => c[0] === 'origOpenAddModal'), 'openAddModal must still run original handler');
assert.ok(calls.some(c => c[0] === 'camStopped'), 'leaving pc mode must stop live camera');
assert.ok(elements.get('pcSlotModal').classList.contains('hidden'), 'pcSlotModal should close when leaving pc mode');
assert.ok(elements.get('pcEditSeriesModal').classList.contains('hidden'), 'pcEditSeriesModal should close when leaving pc mode');
assert.ok(elements.get('pcAiRemasterModal').classList.contains('hidden'), 'pcAiRemasterModal should close when leaving pc mode');
assert.ok(!compactBar.classList.contains('hidden'), '#activeSearchCompactBar should restore when returning with active search query');
assert.ok(elements.get('nav-binder').classList.contains('text-cheki-accent'), 'active Cheki nav button highlight must restore');

PCApp.toggleMode('pc');
windowObj.toggleSearchBar();
assert.equal(PCApp.state.mode, 'cheki');
assert.ok(!searchBar.classList.contains('hidden'), 'toggleSearchBar should open searchBar after exiting pc mode');

PCApp.toggleMode('pc');
windowObj.openInspectModal('c_1');
assert.equal(PCApp.state.mode, 'cheki');
assert.ok(calls.some(c => c[0] === 'origOpenInspectModal' && c[1] === 'c_1'));

PCApp.toggleMode('pc');
windowObj.switchTab('albums');
assert.equal(PCApp.state.mode, 'cheki');
assert.ok(elements.get('nav-albums').classList.contains('text-cheki-accent'));

// Back to pc mode for Tests 2..5
PCApp.toggleMode('pc');

// ---------------------------------------------------------------------------
// 2. #pcSlotModal unsaved draft & scroll preservation
// ---------------------------------------------------------------------------
PCApp.onSlotClick(1);
assert.equal(PCApp.state.openSlotIdx, 1);
elements.get('pcEditSlotMember').value = 'Draft Member';
elements.get('pcEditSlotVariant').value = 'Special Z';
elements.get('pcEditSlotApplyRowCb').checked = true;
elements.get('pcEditSlotDate').value = '2026-12-06';
elements.get('pcEditSlotNote').value = 'Draft Note Keep Me';
elements.get('pcSlotModalBody').scrollTop = 240;

await PCApp.adjustSlotQty(1, 1);
assert.equal(seedSeries.slots[0].qty, 1, 'adjustSlotQty should increment qty');
assert.equal(elements.get('pcEditSlotMember').value, 'Draft Member');
assert.equal(elements.get('pcEditSlotVariant').value, 'Special Z');
assert.equal(elements.get('pcEditSlotApplyRowCb').checked, true);
assert.equal(elements.get('pcEditSlotDate').value, '2026-12-06');
assert.equal(elements.get('pcEditSlotNote').value, 'Draft Note Keep Me');
assert.equal(elements.get('pcSlotModalBody').scrollTop, 240, 'modal body scrollTop must be preserved');
assert.ok(elements.get('pcSlotModalBody').innerHTML.includes('pcSlotUnsavedBadge'), 'should show unsaved draft indicator');

await PCApp.setSlotMeta(1, 'rarity', 'HOLO');
assert.equal(seedSeries.slots[0].rarity, 'HOLO');
assert.equal(elements.get('pcEditSlotNote').value, 'Draft Note Keep Me');
assert.equal(elements.get('pcSlotModalBody').scrollTop, 240);

await PCApp.saveSlotMetaEdit(1);
assert.equal(seedSeries.slots[0].member, 'Draft Member');
assert.equal(seedSeries.slots[1].member, 'Draft Member', 'applyRow should apply to row even with groupIdx null');
assert.equal(seedSeries.slots[0].variant, 'Special Z');
assert.equal(seedSeries.slots[0].acquiredDate, '2026-12-06');
assert.equal(seedSeries.slots[0].note, 'Draft Note Keep Me');
assert.equal(elements.get('pcEditSlotApplyRowCb').checked, false, 'applyRow checkbox resets after explicit save');
assert.ok(!elements.get('pcSlotModalBody').innerHTML.includes('pcSlotUnsavedBadge'), 'unsaved badge clears after save');
PCApp.closeSlotModal();
assert.equal(PCApp.state.openSlotIdx, -1);

// ---------------------------------------------------------------------------
// 3. #pcEditSeriesModal draft preservation on editSeriesModifySlots
// ---------------------------------------------------------------------------
PCApp.openEditSeriesModal();
elements.get('pcEditSeriesTitle').value = 'Draft Title Keep Me';
elements.get('pcEditSeriesRatio').value = '55x85';
elements.get('pcEditSeriesCols').value = '3';
elements.get('pcEditSeriesMembers').value = 'RowOneDraft\nRowTwoDraft';

await PCApp.editSeriesModifySlots('addOne');
assert.equal(seedSeries.slots.length, 7);
assert.equal(elements.get('pcEditSeriesTitle').value, 'Draft Title Keep Me');
assert.equal(elements.get('pcEditSeriesRatio').value, '55x85');
assert.equal(elements.get('pcEditSeriesSlotCount').textContent, '7');
assert.ok(elements.get('pcEditSeriesMembers').value.startsWith('RowOneDraft\nRowTwoDraft\n'));

await PCApp.editSeriesModifySlots('remOne');
assert.equal(seedSeries.slots.length, 6);
assert.equal(elements.get('pcEditSeriesTitle').value, 'Draft Title Keep Me');
assert.equal(elements.get('pcEditSeriesMembers').value, 'RowOneDraft\nRowTwoDraft');

await PCApp.editSeriesModifySlots('addRow');
assert.equal(seedSeries.slots.length, 9);
assert.equal(elements.get('pcEditSeriesTitle').value, 'Draft Title Keep Me');
assert.equal(elements.get('pcEditSeriesSlotCount').textContent, '9');

await PCApp.editSeriesModifySlots('remRow');
assert.equal(seedSeries.slots.length, 6);
assert.equal(elements.get('pcEditSeriesTitle').value, 'Draft Title Keep Me');
assert.equal(elements.get('pcEditSeriesMembers').value, 'RowOneDraft\nRowTwoDraft');
PCApp.closeEditSeriesModal();

// ---------------------------------------------------------------------------
// 4. Back-only slot controls, back-side AI undo, slot back clear, shared back clear
// ---------------------------------------------------------------------------
PCApp.onSlotClick(5); // Back-only slot (!realImg && !sampleImg && realBackImg && preAiBackImg)
const backOnlyHtml = elements.get('pcSlotModalBody').innerHTML;
assert.ok(backOnlyHtml.includes("editSavedSlotImage(5, 'back')"), 'Back-only slot must render edit back button');
assert.ok(backOnlyHtml.includes("openAiRemasterModal(5, 'back')"), 'Back-only slot must render AI back button');
assert.ok(backOnlyHtml.includes("undoSlotAiRemaster(5, 'back')"), 'Back-only slot must render back AI undo button');
assert.ok(backOnlyHtml.includes("clearSlotBackImg(5)"), 'Back-only slot must render clear back image button');
assert.ok(backOnlyHtml.includes("downloadSingleSlotImage(5, 'back')"), 'Back-only slot must render back download button');

let sawAutoFlipFor5 = false;
const origBind3D = PCApp.bind3DTiltCard.bind(PCApp);
PCApp.bind3DTiltCard = (idx) => {
  if (PCApp.state.autoFlipSlotOnce === 5) sawAutoFlipFor5 = true;
  return origBind3D(idx);
};
await PCApp.undoSlotAiRemaster(5, 'back');
assert.equal(seedSeries.slots[4].realBackImg, 'data:image/jpeg;base64,ORIGBACK5');
assert.equal(seedSeries.slots[4].preAiBackImg, undefined);
assert.equal(seedSeries.slots[4].scanBackSyncedLen, 'data:image/jpeg;base64,ORIGBACK5'.length);
assert.ok(sawAutoFlipFor5, 'undoSlotAiRemaster back must set autoFlipSlotOnce = 5 before bind3DTiltCard');
assert.equal(PCApp.state.autoFlipSlotOnce, -1, 'bind3DTiltCard must consume autoFlipSlotOnce back to -1');

await PCApp.clearSlotBackImg(5);
assert.equal(seedSeries.slots[4].realBackImg, '');
assert.equal(seedSeries.slots[4].scanSrcBackImg, undefined);

assert.ok(pcRoot.innerHTML.includes('pcClearSeriesBackBtn'), 'renderDex should show clear shared back button');
await PCApp.clearSeriesBackImage();
assert.equal(seedSeries.backImage, '');
assert.ok(!pcRoot.innerHTML.includes('pcClearSeriesBackBtn'), 'clear shared back button disappears after clearing');

// ---------------------------------------------------------------------------
// 5. renameGroupMember with undefined/null groupIdx
// ---------------------------------------------------------------------------
seedSeries.slots[3].groupIdx = undefined;
seedSeries.slots[4].groupIdx = null;
seedSeries.slots[5].groupIdx = undefined;
await PCApp.renameGroupMember(1);
assert.equal(seedSeries.slots[3].member, 'Renamed Member Row');
assert.equal(seedSeries.slots[4].member, 'Renamed Member Row');
assert.equal(seedSeries.slots[5].member, 'Renamed Member Row');
assert.equal(seedSeries.slots[3].groupIdx, 1, 'groupIdx should be backfilled as numeric');

// ---------------------------------------------------------------------------
// 6. setScanCardRatio must NOT mutate s.cardRatio or call saveSeries before save
// ---------------------------------------------------------------------------
const savesBeforeRatio = saveCount;
seedSeries.cardRatio = '63x88';
PCApp.openCardScanner(1, 'front');
PCApp.setScanCardRatio('55x85');
assert.equal(PCApp.scanner.ratioKey, '55x85', 'scanner preview ratio updates');
assert.equal(seedSeries.cardRatio, '63x88', 'series cardRatio must NOT mutate before saving');
assert.equal(saveCount, savesBeforeRatio, 'setScanCardRatio must NOT call saveSeries before user saves');

console.log('ALL_FIX7_NODE_ASSERTIONS_PASSED');
