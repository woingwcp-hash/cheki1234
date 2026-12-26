import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { photocardJs, repoDir } from './_cheki_bundle.mjs';

const swSource = fs.readFileSync(path.join(repoDir, 'sw.js'), 'utf8');
const i18nSource = fs.readFileSync(path.join(repoDir, 'js', 'cheki-i18n.js'), 'utf8');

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
    toString: () => [...set].join(' '),
  };
}

function makeCanvasRecorder(texts = []) {
  return {
    width: 0,
    height: 0,
    style: {},
    classList: makeClassList(),
    addEventListener: () => {},
    removeEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 420 }),
    getContext() {
      return {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        textAlign: 'left',
        textBaseline: 'alphabetic',
        shadowColor: '',
        shadowBlur: 0,
        shadowOffsetY: 0,
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high',
        fillRect: () => {},
        clearRect: () => {},
        strokeRect: () => {},
        drawImage: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        arcTo: () => {},
        closePath: () => {},
        clip: () => {},
        save: () => {},
        restore: () => {},
        fill: () => {},
        stroke: () => {},
        createLinearGradient: () => ({ addColorStop: () => {} }),
        getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(Math.max(4, w * h * 4)) }),
        putImageData: () => {},
        measureText: (t) => ({ width: String(t).length * 10 }),
        fillText: (t) => { texts.push(String(t)); },
      };
    },
    toBlob: (cb, mime = 'image/jpeg') => cb(new Blob([new Uint8Array([1, 2, 3, 4])], { type: mime })),
    toDataURL: (mime = 'image/jpeg', q = 0.9) => `data:${mime};base64,${Buffer.from(`mock:${mime}:${q}`).toString('base64')}`,
  };
}

function createMockIndexedDB(initialVersion = 1, seedSeries = []) {
  const stores = new Map();
  let version = initialVersion;
  const txLog = [];

  if (initialVersion >= 1) {
    const sMap = new Map();
    for (const item of seedSeries) sMap.set(item.id, structuredClone(item));
    stores.set('series', { keyPath: 'id', data: sMap });
  }

  const keyRangeApi = {
    bound: (lower, upper) => ({ __isBound: true, lower, upper }),
  };

  function makeReq() {
    return { result: undefined, error: null, onsuccess: null, onerror: null };
  }

  const db = {
    get objectStoreNames() {
      const names = [...stores.keys()];
      return { contains: (n) => names.includes(n), length: names.length, item: (i) => names[i] };
    },
    createObjectStore(name, opts = {}) {
      const st = { keyPath: opts.keyPath || 'k', data: new Map() };
      stores.set(name, st);
      return st;
    },
    close: () => {},
    onversionchange: null,
    onclose: null,
    transaction(storeNames, mode = 'readonly') {
      const list = Array.isArray(storeNames) ? storeNames : [storeNames];
      const entry = { stores: list, mode, puts: [], deletes: [] };
      txLog.push(entry);

      const tx = {
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
        _pending: 0,
        _scheduled: false,
        _bump() {
          this._pending++;
          if (!this._scheduled) {
            this._scheduled = true;
            queueMicrotask(() => this._finish());
          }
        },
        _finish() {
          if (this._pending > 0) {
            this._pending--;
            if (this._pending > 0) { queueMicrotask(() => this._finish()); return; }
          }
          if (this.oncomplete) this.oncomplete();
        },
        objectStore(name) {
          const st = stores.get(name);
          if (!st) throw new Error(`ObjectStore not found: ${name}`);
          return {
            getAll() {
              const req = makeReq();
              tx._bump();
              queueMicrotask(() => {
                req.result = [...st.data.values()].map(v => structuredClone(v));
                if (req.onsuccess) req.onsuccess();
              });
              return req;
            },
            get(key) {
              const req = makeReq();
              tx._bump();
              queueMicrotask(() => {
                const v = st.data.get(key);
                req.result = v === undefined ? undefined : structuredClone(v);
                if (req.onsuccess) req.onsuccess();
              });
              return req;
            },
            put(val) {
              const req = makeReq();
              const k = val[st.keyPath];
              st.data.set(k, structuredClone(val));
              entry.puts.push({ store: name, key: k });
              tx._bump();
              queueMicrotask(() => {
                req.result = k;
                if (req.onsuccess) req.onsuccess();
              });
              return req;
            },
            delete(keyOrRange) {
              const req = makeReq();
              if (keyOrRange && keyOrRange.__isBound) {
                for (const k of [...st.data.keys()]) {
                  if (String(k) >= String(keyOrRange.lower) && String(k) <= String(keyOrRange.upper)) {
                    st.data.delete(k);
                    entry.deletes.push({ store: name, key: k });
                  }
                }
              } else {
                st.data.delete(keyOrRange);
                entry.deletes.push({ store: name, key: keyOrRange });
              }
              tx._bump();
              queueMicrotask(() => {
                if (req.onsuccess) req.onsuccess();
              });
              return req;
            },
          };
        },
      };
      return tx;
    },
  };

  const indexedDB = {
    open(_name, reqVersion) {
      const req = makeReq();
      req.onupgradeneeded = null;
      req.onblocked = null;
      queueMicrotask(() => {
        if (reqVersion && reqVersion > version) {
          version = reqVersion;
          if (req.onupgradeneeded) req.onupgradeneeded({ target: { result: db } });
        }
        req.result = db;
        if (req.onsuccess) req.onsuccess({ target: { result: db } });
      });
      return req;
    },
  };

  return { indexedDB, IDBKeyRange: keyRangeApi, stores, txLog, getVersion: () => version };
}

function makeEl(id = '', tag = 'div') {
  let _html = '';
  const el = {
    id,
    tagName: tag.toUpperCase(),
    className: '',
    classList: makeClassList(),
    style: { setProperty: () => {} },
    value: '',
    checked: false,
    textContent: '',
    scrollTop: 0,
    disabled: false,
    open: false,
    dataset: {},
    parentElement: null,
    firstElementChild: null,
    children: [],
    appendChild(child) { this.children.push(child); child.parentElement = this; return child; },
    insertBefore(child) { this.children.unshift(child); child.parentElement = this; return child; },
    querySelectorAll: () => [],
    setPointerCapture: () => {},
    focus: () => {},
    select: () => {},
    blur: () => {},
    click: () => {},
    get innerHTML() { return _html; },
    set innerHTML(v) { _html = String(v); },
  };
  return el;
}

const bigImg = (tag) => `data:image/jpeg;base64,${Buffer.from(tag).toString('base64')}${'A'.repeat(60000)}`;

function buildSeedV1Series() {
  const slots = [];
  for (let i = 1; i <= 20; i++) {
    const g = Math.floor((i - 1) / 3);
    const slot = {
      idx: i,
      groupIdx: g,
      member: `成員${g + 1}`,
      variant: ['A', 'B', 'C'][(i - 1) % 3],
      sampleImg: bigImg(`sample-${i}`),
      realImg: i <= 18 ? bigImg(`real-${i}`) : '',
      realBackImg: i === 1 ? bigImg('realBack-1') : '',
      rawRectImg: i === 1 ? bigImg('rawRect-1') : undefined,
      rawRectBackImg: i === 1 ? bigImg('rawRectBack-1') : undefined,
      scanSrcImg: i === 1 ? bigImg('scanSrc-1') : undefined,
      scanSrcBackImg: i === 1 ? bigImg('scanSrcBack-1') : undefined,
      preAiRealImg: i === 1 ? bigImg('preAiReal-1') : undefined,
      preAiBackImg: i === 1 ? bigImg('preAiBack-1') : undefined,
      qty: i <= 5 ? 2 : (i <= 10 ? 1 : 0),
      wish: i === 12,
      rarity: i === 1 ? 'SIGN' : 'N',
      note: `note-${i}`,
    };
    Object.keys(slot).forEach(k => slot[k] === undefined && delete slot[k]);
    slots.push(slot);
  }
  return {
    id: 'pcs_v1_test',
    title: 'V2SplitTest',
    groupCols: 3,
    cardRatio: '63x88',
    createdAt: 1700000000000,
    backImage: bigImg('seriesBack'),
    backRawRectImg: bigImg('seriesBackRawRect'),
    backScanSrcImg: bigImg('seriesBackScanSrc'),
    slots,
  };
}

const seedV1 = buildSeedV1Series();
const mockIdb = createMockIndexedDB(1, [seedV1]);
const elements = new Map();
const canvasTexts = [];
const alertMsgs = [];
const confirmResponses = [];
const promptResponses = ['PromptRenamedRow'];
const exportedBlobs = [];
const storageMap = new Map();

function regEl(id, tag = 'div') {
  const el = makeEl(id, tag);
  elements.set(id, el);
  return el;
}

[
  'pcDexRoot', 'pcSlotModal', 'pcSlotModalBody', 'pcRenameGroupModal',
  'pcRenameGroupTitle', 'pcRenameGroupSubTitle', 'pcRenameGroupInput',
  'pcEditSeriesTitle', 'pcEditSeriesRatio', 'pcEditSeriesCols', 'pcEditSeriesMembers', 'pcEditSeriesSlotCount',
  'pcScanModal', 'pcScanSaveSubmitBtn', 'pcScanSaveNextBtn', 'pcScanTitle', 'pcScanModeSummaryText',
  'pcScanSideSwitchBar', 'pcSideBtnFront', 'pcSideBtnBack', 'pcQuadActionRow', 'pcScanZoomWrap', 'pcScanFineRotWrap', 'pcLiveCamWrap',
  'pcModeBtnQuad', 'pcModeBtnAdjust', 'pcRatioBtn_63x88', 'pcRatioBtn_55x85', 'pcRatioBtn_89x127',
  'pcDownloadCenterModal', 'pcTradeModal', 'pcBackupModal', 'pcCleanCacheBtn', 'pcBackupAdvBadge',
  'pcPosterShowLabelsCb', 'pcTradeShowLabelsCb', 'pcTradeOnlyMarkedCb',
].forEach(id => regEl(id, id.endsWith('Canvas') ? 'canvas' : 'div'));

const posterCv = makeCanvasRecorder(canvasTexts);
const tradeCv = makeCanvasRecorder(canvasTexts);
elements.set('pcShowcasePosterCanvas', posterCv);
elements.set('pcTradeCanvas', tradeCv);
elements.set('pcScanCanvas', makeCanvasRecorder());

const windowObj = {
  addEventListener: () => {},
  triggerHaptic: () => {},
  fireCheerConfetti: () => {},
  showChekiToast: () => {},
  innerWidth: 412,
  innerHeight: 915,
};

function MockImage() {
  this.width = 630;
  this.height = 880;
  this.naturalWidth = 630;
  this.naturalHeight = 880;
  this.onload = null;
  this.onerror = null;
  Object.defineProperty(this, 'src', {
    get() { return this._src || ''; },
    set(v) {
      this._src = v;
      queueMicrotask(() => { if (this.onload) this.onload(); });
    },
  });
}

const ctxObj = {
  document: {
    head: makeEl('head'),
    body: makeEl('body'),
    createElement: (tag) => tag.toLowerCase() === 'canvas' ? makeCanvasRecorder(canvasTexts) : makeEl('', tag),
    getElementById: (id) => elements.get(id) || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
  },
  localStorage: {
    getItem: (k) => storageMap.has(k) ? storageMap.get(k) : null,
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: (k) => storageMap.delete(k),
  },
  indexedDB: mockIdb.indexedDB,
  IDBKeyRange: mockIdb.IDBKeyRange,
  Image: MockImage,
  Blob,
  URL: {
    createObjectURL: () => 'blob:mock-thumb',
    revokeObjectURL: () => {},
  },
  confirm: () => confirmResponses.length ? confirmResponses.shift() : true,
  alert: (m) => alertMsgs.push(String(m)),
  prompt: () => promptResponses.length ? promptResponses.shift() : null,
  setTimeout,
  clearTimeout,
  requestAnimationFrame: (cb) => { cb(); return 1; },
  console,
  performance,
  navigator: {},
  addEventListener: () => {},
  triggerHaptic: () => {},
  fireCheerConfetti: () => {},
  showChekiToast: () => {},
  innerWidth: 412,
  innerHeight: 915,
};
ctxObj.window = ctxObj;
ctxObj.self = ctxObj;
const ctx = vm.createContext(ctxObj);

vm.runInContext(photocardJs, ctx, { filename: 'photocard.js' });
const PCApp = ctx.PCApp;
assert.ok(PCApp, 'PCApp should exist');

// 1. SW version & i18n trilingual keys
const swVerMatch = swSource.match(/const CACHE_NAME = 'chekipocket-offline-v(\d+)';/);
assert.ok(swVerMatch && Number(swVerMatch[1]) >= 11, `sw.js CACHE_NAME must be >= v11, got ${swVerMatch?.[0]}`);
for (const key of ['pc.showLabels', 'pc.saveAndScanNext', 'pc.renameGroupTitle']) {
  const hits = i18nSource.match(new RegExp(`'${key.replace('.', '\\.')}':`, 'g')) || [];
  assert.equal(hits.length, 3, `i18n key ${key} must exist in all 3 locales (found ${hits.length})`);
}

// 2. DB v2 upgrade & object stores
await PCApp.initDB();
assert.equal(mockIdb.getVersion(), 2, 'DB must upgrade to v2');
assert.ok(mockIdb.stores.has('series'), 'series store must exist');
assert.ok(mockIdb.stores.has('slotBlobs'), 'slotBlobs store must exist');
assert.ok(mockIdb.stores.has('slotThumbs'), 'slotThumbs store must exist');

// 3. v1 -> v2 split migration & >90% metadata size reduction
await PCApp.loadSeriesList();
const fullV1Bytes = JSON.stringify(seedV1).length;
await PCApp.migratePhotocardV1ToV2();
const metaRecord = mockIdb.stores.get('series').data.get('pcs_v1_test');
assert.equal(metaRecord._v2Split, true, 'series record must be marked _v2Split');
const metaBytes = JSON.stringify(metaRecord).length;
const reductionPct = ((fullV1Bytes - metaBytes) / fullV1Bytes) * 100;
assert.ok(reductionPct > 90, `Expected >90% metadata reduction, got ${reductionPct.toFixed(2)}% (${fullV1Bytes} -> ${metaBytes})`);

const blobStore = mockIdb.stores.get('slotBlobs').data;
const thumbStore = mockIdb.stores.get('slotThumbs').data;
for (const sf of ['backImage', 'backRawRectImg', 'backScanSrcImg']) {
  assert.ok(blobStore.has(PCApp.seriesBlobKey('pcs_v1_test', sf)), `Missing series blob ${sf}`);
}
for (const rf of ['sampleImg', 'realImg', 'realBackImg', 'rawRectImg', 'rawRectBackImg', 'scanSrcImg', 'scanSrcBackImg', 'preAiRealImg', 'preAiBackImg']) {
  assert.ok(blobStore.has(PCApp.slotBlobKey('pcs_v1_test', 1, rf)), `Missing slot 1 blob ${rf}`);
}
assert.ok(thumbStore.has(PCApp.slotThumbKey('pcs_v1_test', 1)), 'slot 1 thumb must be persisted');
assert.equal(metaRecord.backImage, '', 'series metadata must strip backImage');
assert.equal(metaRecord.slots[0].realImg, '', 'slot metadata must strip realImg');
assert.equal(metaRecord.slots[0]._imgFlags.realImg, true, 'slot metadata must keep _imgFlags.realImg');

// 4. Reload cleanly from v2 & check persisted thumb usage + badges
PCApp._hydratedSlotKeys = [];
await PCApp.loadSeriesList();
const sLoaded = PCApp.getActiveSeries();
assert.equal(sLoaded.slots[0].realImg, '', 'cold load must keep realImg unhydrated');
assert.equal(PCApp.hasSlotImg(sLoaded.slots[0], 'realImg'), true, 'hasSlotImg must report true from _imgFlags');
assert.equal(PCApp.getSlotDisplayThumb(sLoaded, sLoaded.slots[0]).isPersisted, true, 'getSlotDisplayThumb must use persisted thumb');
PCApp.renderDex();
assert.ok(elements.get('pcDexRoot').innerHTML.includes('真卡 18 張'), 'renderDex must count unhydrated real cards via _imgFlags');
assert.ok(elements.get('pcDexRoot').innerHTML.includes('pcClearSeriesBackBtn'), 'renderDex must show clear shared back button from _imgFlags');

// 5. metaOnly safety: 0 writes to slotBlobs/slotThumbs while keeping flags & blobs intact
const txStart = mockIdb.txLog.length;
await PCApp.quickAdjustSlotQty(1, 1);
await PCApp.adjustSlotQty(2, 1);
await PCApp.setSlotMeta(3, 'wish', true);
elements.set('pcEditSlotMember', Object.assign(makeEl('pcEditSlotMember', 'input'), { value: '成員一' }));
elements.set('pcEditSlotVariant', Object.assign(makeEl('pcEditSlotVariant', 'input'), { value: 'A' }));
elements.set('pcEditSlotDate', Object.assign(makeEl('pcEditSlotDate', 'input'), { value: '2026-12-26' }));
elements.set('pcEditSlotNote', Object.assign(makeEl('pcEditSlotNote', 'textarea'), { value: 'updated' }));
elements.set('pcEditSlotApplyRowCb', Object.assign(makeEl('pcEditSlotApplyRowCb', 'input'), { checked: false }));
await PCApp.saveSlotMetaEdit(1);

// Inline rename modal test
await PCApp.renameGroupMember(0);
assert.equal(elements.get('pcRenameGroupModal').classList.contains('hidden'), false, '#pcRenameGroupModal must open');
elements.get('pcRenameGroupInput').value = 'InlineRenamed';
await PCApp.confirmRenameGroupMember();
assert.equal(elements.get('pcRenameGroupModal').classList.contains('hidden'), true, '#pcRenameGroupModal must close');
assert.equal(sLoaded.slots[0].member, 'InlineRenamed');
assert.equal(sLoaded.slots[1].member, 'InlineRenamed');
assert.equal(sLoaded.slots[2].member, 'InlineRenamed');

const metaTxs = mockIdb.txLog.slice(txStart).filter(tx => tx.mode === 'readwrite');
assert.ok(metaTxs.length >= 5, 'expected >=5 meta readwrite transactions');
for (const tx of metaTxs) {
  assert.deepEqual([...tx.stores], ['series'], `metaOnly readwrite tx must only open series store, got ${tx.stores.join(',')}`);
  assert.equal(tx.puts.filter(p => p.store !== 'series').length, 0, 'metaOnly must write 0 blobs/thumbs');
}
assert.equal(mockIdb.stores.get('series').data.get('pcs_v1_test').slots[0]._imgFlags.realImg, true);

// 6. prompt() fallback when #pcRenameGroupModal is absent
const savedRenameModal = elements.get('pcRenameGroupModal');
elements.delete('pcRenameGroupModal');
await PCApp.renameGroupMember(1);
assert.equal(sLoaded.slots[3].member, 'PromptRenamedRow', 'prompt() fallback must still work');
elements.set('pcRenameGroupModal', savedRenameModal);

// 7. LRU hydration eviction (MAX_HYDRATED_SLOTS = 16) keeping open slot hydrated
PCApp.state.openSlotIdx = 1;
for (let i = 1; i <= 18; i++) {
  await PCApp.hydrateSlotImages(sLoaded, i);
}
const hydratedCount = sLoaded.slots.filter(sl => Boolean(sl.realImg || sl.sampleImg)).length;
assert.ok(hydratedCount <= PCApp.MAX_HYDRATED_SLOTS, `Hydrated slots (${hydratedCount}) must stay <= ${PCApp.MAX_HYDRATED_SLOTS}`);
assert.ok(sLoaded.slots[0].realImg.length > 0, 'Currently open slot #1 must remain hydrated');
assert.equal(sLoaded.slots[1].realImg, '', 'Oldest evicted slot #2 must be evicted from RAM');
assert.equal(PCApp.hasSlotImg(sLoaded.slots[1], 'realImg'), true, 'Evicted slot must retain _imgFlags.realImg');

// 8. Guard: slicer save on unhydrated realImg slot must NOT overwrite real thumb
const guarded = PCApp._buildStrippedSeriesForV2({
  id: 'pcs_guard',
  _v2Split: true,
  slots: [{ idx: 2, sampleImg: bigImg('newSample'), realImg: '', _imgFlags: { realImg: true, sampleImg: true } }],
});
assert.equal(guarded.thumbTargets.length, 0, 'unhydrated realImg slot must not regenerate thumb from sampleImg');

// 9. stepOpenSlot boundary & unsaved draft confirm
PCApp.onSlotClick(1, { discardDraft: true });
assert.ok(elements.get('pcSlotModalBody').innerHTML.includes('id="pcSlotPrevBtn"'), 'prev button must render');
assert.ok(elements.get('pcSlotModalBody').innerHTML.includes('id="pcSlotNextBtn"'), 'next button must render');
PCApp.stepOpenSlot(-1);
assert.equal(PCApp.state.openSlotIdx, 1, 'stepOpenSlot(-1) must stop at first slot');
elements.get('pcEditSlotNote').value = 'unsaved-draft-change';
confirmResponses.push(false);
PCApp.stepOpenSlot(1);
assert.equal(PCApp.state.openSlotIdx, 1, 'declining confirm must keep current slot open');
confirmResponses.push(true);
PCApp.stepOpenSlot(1);
assert.equal(PCApp.state.openSlotIdx, 2, 'accepting confirm must advance to slot #2');

// 10. saveScannedCard({ scanNext: true }) advances to next unscanned slot (#19 -> #20)
let reopened = null;
const origOpenScanner = PCApp.openCardScanner.bind(PCApp);
PCApp.openCardScanner = (slotIdx, side) => { reopened = { slotIdx, side }; origOpenScanner(slotIdx, side); };
PCApp.renderUnclippedRectCanvas = () => makeCanvasRecorder();
PCApp.makeScaledCanvas = () => makeCanvasRecorder();
PCApp.scanner = {
  slotIdx: 19,
  targetSide: 'front',
  ratioKey: '63x88',
  cropMode: 'adjust',
  hiResImg: { width: 630, height: 880 },
  img: { width: 630, height: 880 },
  rawHiResImg: { width: 630, height: 880 },
  quadPts: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
  scale: 1, ox: 0, oy: 0, rot: 0, fineRot: 0, deglare: 0, sharpen: 0, bright: 100, radiusPct: 6,
};
await PCApp.saveScannedCard({ scanNext: true });
assert.equal(reopened?.slotIdx, 20, 'saveScannedCard({scanNext:true}) must advance to next unscanned slot #20');
assert.equal(reopened?.side, 'front', 'saveScannedCard({scanNext:true}) must preserve front targetSide');
PCApp.openCardScanner = origOpenScanner;

// 11. showLabels pills on Poster and Trade Sheet canvases
canvasTexts.length = 0;
PCApp.posterCfg.cols = 6;
PCApp.posterCfg.showLabels = true;
await PCApp.renderDexShowcasePoster();
assert.ok(canvasTexts.some(t => t.includes('InlineRen…')), `Poster 6-col must truncate pill label, got ${canvasTexts.slice(0, 12).join(' | ')}`);
canvasTexts.length = 0;
PCApp.posterCfg.cols = 3;
await PCApp.renderDexShowcasePoster();
assert.ok(canvasTexts.some(t => t.includes('InlineRenamed·A')), 'Poster 3-col must draw full member·variant pill when showLabels=true');
canvasTexts.length = 0;
PCApp.posterCfg.showLabels = false;
await PCApp.renderDexShowcasePoster();
assert.ok(!canvasTexts.some(t => t.includes('InlineRenamed·A') || t.includes('InlineRen…')), 'Poster must omit pill when showLabels=false');

canvasTexts.length = 0;
PCApp.tradeCfg.cols = 3;
PCApp.tradeCfg.showLabels = true;
PCApp.tradeCfg.onlyMarked = false;
await PCApp.renderTradeSheetCanvas();
assert.ok(canvasTexts.some(t => t.includes('InlineRenamed·A')), 'Trade sheet 3-col must draw member·variant pill when showLabels=true');
canvasTexts.length = 0;
PCApp.tradeCfg.showLabels = false;
await PCApp.renderTradeSheetCanvas();
assert.ok(!canvasTexts.some(t => t.includes('InlineRenamed·A')), 'Trade sheet must omit pill when showLabels=false');

// 12. Gemini fallback alert label matches UI button text
PCApp.aiState.slotIdx = 1;
PCApp.aiState.side = 'front';
PCApp.aiState.beforeDataUrl = 'data:image/jpeg;base64,abc';
PCApp.copyTextSync = () => false;
PCApp.copyTextReliable = async () => { throw new Error('clipboard denied'); };
await PCApp.sendCardToGeminiApp();
assert.ok(alertMsgs.some(m => m.includes('備用：存圖＋複製指令') && !m.includes('複製指令＋存圖')), `Unexpected Gemini alert: ${alertMsgs.join(' | ')}`);

// 13. buildFullSeriesForExport & exportPhotocardJson 100% v1-compatible
const exportedFull = await PCApp.buildFullSeriesForExport(sLoaded);
assert.equal('_v2Split' in exportedFull, false, 'export must strip _v2Split');
assert.equal('_imgFlags' in exportedFull, false, 'export must strip _imgFlags');
assert.equal('_imgFlags' in exportedFull.slots[0], false, 'export slot must strip _imgFlags');
assert.ok(exportedFull.backImage.length > 50000, 'export must restore series backImage');
assert.ok(exportedFull.slots[0].realImg.length > 50000, 'export must restore slot 1 realImg');
assert.ok(exportedFull.slots[1].realImg.length > 50000, 'export must restore evicted slot 2 realImg');
PCApp.triggerBlobDownload = (blob) => exportedBlobs.push(blob);
await PCApp.exportPhotocardJson();
assert.equal(exportedBlobs.length, 1, 'exportPhotocardJson must produce a Blob');
const exportedJson = JSON.parse(await exportedBlobs[0].text());
assert.equal(exportedJson.seriesList[0].slots[1].realImg.length > 50000, true, 'exported JSON must embed evicted slot image');

// 14. clearSlotRealImg hydrates fallback sampleImg
sLoaded.slots[1].realImg = '';
await PCApp.clearSlotRealImg(2);
assert.equal(PCApp.hasSlotImg(sLoaded.slots[1], 'realImg'), false);
assert.equal(PCApp.hasSlotImg(sLoaded.slots[1], 'sampleImg'), true);

// 15. Orphan cleanup on remOne & deleteSeriesById
const beforeLen = sLoaded.slots.length;
await PCApp.editSeriesModifySlots('remOne');
assert.equal(sLoaded.slots.length, beforeLen - 1);
assert.equal(blobStore.has(PCApp.slotBlobKey('pcs_v1_test', beforeLen, 'sampleImg')), false, 'remOne must delete removed slot sampleImg blob');
assert.equal(thumbStore.has(PCApp.slotThumbKey('pcs_v1_test', beforeLen)), false, 'remOne must delete removed slot thumb');

await PCApp.deleteSeriesById('pcs_v1_test');
assert.equal(mockIdb.stores.get('series').data.size, 0, 'series store must be empty after delete');
assert.equal(blobStore.size, 0, 'slotBlobs must have 0 orphans after deleteSeriesById');
assert.equal(thumbStore.size, 0, 'slotThumbs must have 0 orphans after deleteSeriesById');

console.log(`ALL_PC_STORAGE_V2_ASSERTIONS_PASSED (reduction=${reductionPct.toFixed(1)}%)`);
