import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { photocardJs, repoDir } from './_cheki_bundle.mjs';

const swSource = fs.readFileSync(path.join(repoDir, 'sw.js'), 'utf8');
const i18nSource = fs.readFileSync(path.join(repoDir, 'js', 'cheki-i18n.js'), 'utf8');

// 1. Service Worker version >= v13
const swVerMatch = swSource.match(/const CACHE_NAME = 'chekipocket-offline-v(\d+)';/);
assert.ok(swVerMatch, 'Expected versioned CACHE_NAME in sw.js');
assert.ok(Number(swVerMatch[1]) >= 13, `Expected sw.js CACHE_NAME >= v13, got v${swVerMatch[1]}`);

// 2. Trilingual i18n key parity & new keys present
const i18nCtx = {
  window: { localStorage: { getItem: () => 'zh-Hant', setItem: () => {} } },
  document: { documentElement: { lang: 'zh-Hant' }, querySelectorAll: () => [], getElementById: () => null },
  navigator: { language: 'zh-Hant' },
  localStorage: { getItem: () => 'zh-Hant', setItem: () => {} },
  MutationObserver: class { observe() {} disconnect() {} },
  console,
  setTimeout,
  clearTimeout,
};
vm.createContext(i18nCtx);
vm.runInContext(i18nSource, i18nCtx);
const requiredNewKeys = [
  'pc.filterUnscanned',
  'pc.tradeCopyText',
  'pc.tradeWatermarkPlaceholder',
  'pc.editColVariants',
];
for (const lang of ['zh-Hant', 'ja', 'en']) {
  for (const k of requiredNewKeys) {
    assert.ok(
      i18nSource.includes(`'${k}':`),
      `Missing key ${k} in js/cheki-i18n.js`
    );
  }
  const occurrences = requiredNewKeys.map(k => (i18nSource.match(new RegExp(`'${k.replace('.', '\\.')}':`, 'g')) || []).length);
  occurrences.forEach((cnt, idx) => {
    assert.equal(cnt, 3, `Expected key ${requiredNewKeys[idx]} in all 3 locales (found ${cnt})`);
  });
}

// Helper DOM/Canvas mock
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

function makeEl(id = '', tag = 'div') {
  let _html = '';
  let _inputs = [];
  const el = {
    id,
    tagName: tag.toUpperCase(),
    className: '',
    classList: makeClassList(),
    style: { setProperty: () => {} },
    value: '',
    checked: false,
    textContent: '',
    dataset: {},
    children: [],
    addEventListener: () => {},
    removeEventListener: () => {},
    appendChild(child) { this.children.push(child); return child; },
    get innerHTML() { return _html; },
    set innerHTML(v) {
      _html = String(v);
      _inputs = [];
      const re = /<input\b([^>]+)>/g;
      let m;
      while ((m = re.exec(_html)) !== null) {
        const attrs = m[1];
        const getA = (name) => {
          const am = attrs.match(new RegExp(`${name}="([^"]*)"`));
          return am ? am[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : '';
        };
        const ci = getA('data-col-idx');
        if (ci !== '') {
          _inputs.push({
            value: getA('value'),
            dataset: { colIdx: ci, origVal: getA('data-orig-val') },
            getAttribute: (n) => n === 'data-col-idx' ? ci : (n === 'data-orig-val' ? getA('data-orig-val') : ''),
          });
        }
      }
    },
    querySelectorAll(sel) {
      if (sel === 'input[data-col-idx]') return _inputs;
      return [];
    },
    _getParsedInputs() { return _inputs; },
  };
  return el;
}

function makeCanvasRecorder(record) {
  return {
    width: 0,
    height: 0,
    style: {},
    classList: makeClassList(),
    getContext() {
      return {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        textAlign: 'left',
        textBaseline: 'alphabetic',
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
        save: () => { record.saves++; },
        restore: () => { record.restores++; },
        translate: (x, y) => { record.translates.push([x, y]); },
        rotate: (a) => { record.rotates.push(a); },
        fill: () => {},
        stroke: () => {},
        strokeText: (t) => { record.strokeTexts.push(String(t)); },
        fillText: (t) => { record.texts.push(String(t)); },
        measureText: (t) => ({ width: String(t).length * 14 }),
        createLinearGradient: () => ({ addColorStop: () => {} }),
      };
    },
    toDataURL: () => 'data:image/png;base64,AAAA',
  };
}

const lsMap = new Map();
const localStorageMock = {
  getItem: (k) => lsMap.has(k) ? lsMap.get(k) : null,
  setItem: (k, v) => { lsMap.set(k, String(v)); },
  removeItem: (k) => { lsMap.delete(k); },
};

const els = new Map();
const canvasRec = { saves: 0, restores: 0, translates: [], rotates: [], texts: [], strokeTexts: [] };
const tradeCanvas = makeCanvasRecorder(canvasRec);
els.set('pcTradeCanvas', tradeCanvas);
[
  'pcDexRoot', 'pcDexContent', 'pcSeriesSelect', 'pcEditSeriesModal',
  'pcEditSeriesTitle', 'pcEditSeriesRatio', 'pcEditSeriesCols',
  'pcEditSeriesMembers', 'pcEditSeriesSlotCount', 'pcEditSeriesVariantsWrap',
  'pcEditSeriesVariantsGrid', 'pcTradeModal', 'pcTradeNoteInput',
  'pcTradeWatermarkInput', 'pcTradeCopyTextBtn', 'pcTradeSeekMissing',
  'pcTradeSeekWish', 'pcTradeCols3', 'pcTradeCols6',
  'pcTradeOnlyMarkedCb', 'pcTradeShowLabelsCb',
].forEach(id => els.set(id, makeEl(id)));

let lastCopiedText = '';
const toasts = [];
const sandbox = {
  document: {
    body: {
      dataset: {},
      classList: makeClassList(),
      appendChild: () => {},
    },
    head: { appendChild: () => {} },
    documentElement: { lang: 'zh-Hant', style: { setProperty: () => {} } },
    getElementById: (id) => els.get(id) || null,
    createElement: (tag) => makeEl('', tag),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
  },
  navigator: {
    language: 'zh-Hant',
    clipboard: {
      writeText: async (txt) => { lastCopiedText = String(txt); },
    },
  },
  localStorage: localStorageMock,
  showChekiToast: (msg) => { toasts.push(String(msg)); },
  triggerHaptic: () => {},
  fireCheerConfetti: () => {},
  t: (k) => {
    const m = {
      'pc.filterUnscanned': '📸 未掃真卡',
      'pc.tradeCopyText': '📋 複製文字版【譲／求】',
      'pc.tradeWatermarkPlaceholder': '浮水印 / 聯絡 ID（例：@ig_handle）',
      'pc.editColVariants': '🏷️ 各直排款式名稱（改動即套用整欄）',
    };
    return m[k] || k;
  },
  addEventListener: () => {},
  matchMedia: () => ({ matches: false, addEventListener: () => {} }),
  requestAnimationFrame: (cb) => { cb(); return 1; },
  innerWidth: 412,
  innerHeight: 915,
  console,
  setTimeout,
  clearTimeout,
  queueMicrotask,
  Promise,
  Map,
  Set,
  Date,
  Math,
  JSON,
  URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} },
  Blob,
  File: class {},
  Image: class {},
  userOshiProfile: { nickname: 'TestUser' },
  indexedDB: { open: () => ({}) },
};
sandbox.window = sandbox;
sandbox.self = sandbox;

vm.createContext(sandbox);
vm.runInContext(photocardJs, sandbox);

const PCApp = sandbox.PCApp;
assert.ok(PCApp, 'PCApp should be exposed');

const saveCalls = [];
PCApp.saveSeries = async (s, opts) => {
  saveCalls.push({ id: s.id, opts: opts || null });
  return true;
};
PCApp.loadSlotImageFromDbOrMem = async () => '';
PCApp.loadImgAsync = async () => null;

const sampleSeries = {
  id: 'ser_feat_test',
  title: '2026 Winter Tour',
  cardRatio: '63x88',
  groupCols: 3,
  slots: [
    // Row 0: Member1
    { idx: 1, groupIdx: 0, member: 'Member1', variant: 'A', sampleImg: '', realImg: '', _imgFlags: { realImg: true }, qty: 3, wish: false, rarity: 'N', note: '' },
    { idx: 2, groupIdx: 0, member: 'Member1', variant: 'B', sampleImg: '', realImg: '', _imgFlags: { realImg: false }, qty: 1, wish: false, rarity: 'N', note: '' },
    { idx: 3, groupIdx: 0, member: 'Member1', variant: '親簽', sampleImg: '', realImg: '', _imgFlags: { realImg: false }, qty: 0, wish: true, rarity: 'SR', note: '' },
    // Row 1: Member2
    { idx: 4, groupIdx: 1, member: 'Member2', variant: 'A', sampleImg: '', realImg: '', _imgFlags: { realImg: true }, qty: 2, wish: false, rarity: 'N', note: '' },
    { idx: 5, groupIdx: 1, member: 'Member2', variant: 'B', sampleImg: '', realImg: '', _imgFlags: { realImg: false }, qty: 0, wish: false, rarity: 'N', note: '' },
    { idx: 6, groupIdx: 1, member: 'Member2', variant: 'C', sampleImg: '', realImg: '', _imgFlags: { realImg: false }, qty: 1, wish: true, rarity: 'R', note: '' },
  ],
};

PCApp.state.seriesList = [sampleSeries];
PCApp.state.activeSeriesId = sampleSeries.id;

// 3. Test UNSCANNED filter pill & filtering (respects unhydrated _imgFlags)
PCApp.state.filter = 'ALL';
PCApp.renderDex();
let dexHtml = els.get('pcDexRoot').innerHTML;
assert.ok(dexHtml.includes("PCApp.setFilter('UNSCANNED')"), 'Expected UNSCANNED filter pill button in renderDex');
assert.ok(dexHtml.includes('📸 未掃真卡'), 'Expected UNSCANNED filter pill label');

PCApp.setFilter('UNSCANNED');
dexHtml = els.get('pcDexRoot').innerHTML;
assert.ok(!dexHtml.includes('PCApp.onSlotClick(1)'), 'Slot #1 has _imgFlags.realImg=true and must be filtered out');
assert.ok(!dexHtml.includes('PCApp.onSlotClick(4)'), 'Slot #4 has _imgFlags.realImg=true and must be filtered out');
assert.ok(dexHtml.includes('PCApp.onSlotClick(2)'), 'Slot #2 has _imgFlags.realImg=false and must be visible');
assert.ok(dexHtml.includes('PCApp.onSlotClick(3)'), 'Slot #3 has _imgFlags.realImg=false and must be visible');
assert.ok(dexHtml.includes('PCApp.onSlotClick(5)'), 'Slot #5 has _imgFlags.realImg=false and must be visible');
assert.ok(dexHtml.includes('PCApp.onSlotClick(6)'), 'Slot #6 has _imgFlags.realImg=false and must be visible');

// 4. Test vertical column variant batch rename (Edit Series Modal + helper)
PCApp.openEditSeriesModal();
const varGrid = els.get('pcEditSeriesVariantsGrid');
const parsedInputs = varGrid._getParsedInputs();
assert.equal(parsedInputs.length, 3, 'Expected 3 column variant inputs for 3-col series');
assert.equal(parsedInputs[0].value, 'A');
assert.equal(parsedInputs[1].value, 'B');
assert.equal(parsedInputs[2].value, '親簽', 'Tie-breaker should pick first non-empty variant name in col 2');

// Simulate user changing ONLY column 0 ('A' -> '打歌服'), leaving col 1 and col 2 untouched
parsedInputs[0].value = '打歌服';
saveCalls.length = 0;
await PCApp.saveEditSeriesModal();
assert.equal(saveCalls.length, 1);
assert.equal(saveCalls[0].opts?.metaOnly, true, 'saveEditSeriesModal must save with metaOnly: true');
assert.equal(sampleSeries.slots[0].variant, '打歌服');
assert.equal(sampleSeries.slots[3].variant, '打歌服');
assert.equal(sampleSeries.slots[1].variant, 'B');
assert.equal(sampleSeries.slots[4].variant, 'B');
assert.equal(sampleSeries.slots[2].variant, '親簽', 'Untouched column must preserve custom per-slot name 親簽');
assert.equal(sampleSeries.slots[5].variant, 'C', 'Untouched column must preserve C');

// Direct helper batchRenameVariantColumn
saveCalls.length = 0;
const renamedOk = await PCApp.batchRenameVariantColumn(1, '私服');
assert.equal(renamedOk, true);
assert.equal(saveCalls.length, 1);
assert.equal(saveCalls[0].opts?.metaOnly, true, 'batchRenameVariantColumn must use metaOnly: true');
assert.equal(sampleSeries.slots[1].variant, '私服');
assert.equal(sampleSeries.slots[4].variant, '私服');
assert.equal(sampleSeries.slots[2].variant, '親簽');

// Verify draft preservation when column count changes
PCApp.openEditSeriesModal();
const inputsBeforeColChange = varGrid._getParsedInputs();
inputsBeforeColChange[0].value = 'DraftCol0';
PCApp.renderEditSeriesVariantInputs(4, { preserveDrafts: true });
const inputsAfterColChange = varGrid._getParsedInputs();
assert.equal(inputsAfterColChange.length, 4, 'Expected 4 column inputs after changing cols to 4');
assert.equal(inputsAfterColChange[0].value, 'DraftCol0', 'Draft value must persist across col change');
assert.equal(inputsAfterColChange[0].dataset.origVal, '打歌服', 'Original baseline must persist across col change');

// 5. Test buildTradeListText & copyTradeListText
PCApp.tradeCfg.note = 'MTR face-to-face OK';
PCApp.onTradeWatermarkInput('@demo_id');
assert.equal(localStorageMock.getItem('pc_trade_watermark'), '@demo_id', 'Watermark must persist in localStorage');

PCApp.tradeCfg.seekMode = 'missing';
const missingText = PCApp.buildTradeListText();
assert.ok(missingText.includes('2026 Winter Tour (@demo_id)'), 'Header should include series title and watermark ID');
assert.ok(missingText.includes('【譲】Member1·打歌服×2 / Member2·打歌服'), 'Give list should show extra×N only when extra > 1');
assert.ok(missingText.includes('【求】Member1·親簽 / Member2·私服'), 'Seek list in missing mode should include qty=0 slots');
assert.ok(missingText.includes('MTR face-to-face OK'), 'Note should be appended');

PCApp.tradeCfg.seekMode = 'wish';
const copyRes = await PCApp.copyTradeListText();
assert.equal(copyRes.ok, true);
assert.equal(lastCopiedText, copyRes.text);
assert.ok(copyRes.text.includes('【求】Member1·親簽 / Member2·C'), 'Seek list in wish mode should include wish=true slots');
assert.ok(toasts.some(t => t.includes('已複製文字版')), 'Should display confirmation toast on copy');

// 6. Test renderTradeSheetCanvas watermark & footer rendering
canvasRec.saves = 0; canvasRec.restores = 0; canvasRec.translates = []; canvasRec.rotates = []; canvasRec.texts = []; canvasRec.strokeTexts = [];
await PCApp.renderTradeSheetCanvas();
assert.ok(canvasRec.rotates.length >= 1, 'Expected rotated diagonal watermark draw');
assert.ok(canvasRec.texts.includes('@demo_id'), 'Expected diagonal watermark text drawn on canvas');
assert.ok(canvasRec.texts.some(t => t.includes('@demo_id') && t.includes('TestUser')), 'Expected footer line to include watermark ID');
assert.equal(canvasRec.saves, canvasRec.restores, 'ctx.save/restore must stay balanced');

// Clear watermark and confirm omitted from canvas
PCApp.onTradeWatermarkInput('');
assert.equal(localStorageMock.getItem('pc_trade_watermark'), '');
canvasRec.saves = 0; canvasRec.restores = 0; canvasRec.translates = []; canvasRec.rotates = []; canvasRec.texts = []; canvasRec.strokeTexts = [];
await PCApp.renderTradeSheetCanvas();
assert.equal(canvasRec.rotates.length, 0, 'No diagonal watermark should be drawn when empty');
assert.ok(!canvasRec.texts.includes('@demo_id'));
assert.ok(canvasRec.texts.some(t => t.includes('TestUser') && !t.includes('@demo_id')));

// Ensure no banned trademark/personal strings exist in modified test
assert.ok(!fs.readFileSync(path.join(repoDir, 'tests', 'verify_pc_features.mjs'), 'utf8').toLowerCase().includes('insta' + 'x'));

console.log('ALL_PC_FEATURES_ASSERTIONS_PASSED');
