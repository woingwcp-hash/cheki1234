import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { repoDir } from './_cheki_bundle.mjs';

const pcJs = fs.readFileSync(path.join(repoDir, 'photocard.js'), 'utf8');
const swJs = fs.readFileSync(path.join(repoDir, 'sw.js'), 'utf8');

// 1. Static check for SW v7+
assert.match(swJs, /const CACHE_NAME = 'chekipocket-offline-v(?:[7-9]|[1-9]\d+)';/, 'Expected sw.js CACHE_NAME v7+');

// 2. Build minimal DOM + Sandbox to load photocard.js
const els = new Map();
const makeEl = (id, init = {}) => {
  const el = {
    id,
    value: init.value ?? '',
    textContent: init.textContent ?? '',
    innerHTML: init.innerHTML ?? '',
    style: {},
    dataset: {},
    width: 315,
    height: 440,
    parentElement: { clientWidth: 340 },
    classList: {
      _set: new Set((init.className || '').split(/\s+/).filter(Boolean)),
      add(...a) { a.forEach(c => this._set.add(c)); },
      remove(...a) { a.forEach(c => this._set.delete(c)); },
      toggle(c, force) {
        if (force === undefined) {
          if (this._set.has(c)) { this._set.delete(c); return false; }
          this._set.add(c); return true;
        }
        force ? this._set.add(c) : this._set.delete(c);
        return Boolean(force);
      },
      contains(c) { return this._set.has(c); }
    },
    addEventListener() {},
    appendChild() {},
    setAttribute() {},
    querySelectorAll: () => [],
    remove() {},
    select() {},
    setSelectionRange() {},
    getContext: () => ({
      fillStyle: '', strokeStyle: '', lineWidth: 1,
      fillRect() {}, clearRect() {}, drawImage() {},
      beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
      arc() {}, fill() {}, stroke() {}, save() {}, restore() {}, clip() {}
    }),
    toDataURL: () => 'data:image/jpeg;base64,FAKE',
    toBlob: (cb) => cb(new Blob(['FAKE'], { type: 'image/jpeg' }))
  };
  return el;
};

[
  'pcScanCanvas', 'pcScanModal', 'pcSlotModal', 'pcSlotModalBody',
  'pcSlotSideFrontBtn', 'pcSlotSideBackBtn', 'pcSlotPrimaryActions',
  'pcSlotExportPanel', 'pcSlotExportToggleBtn', 'pcSlotExportCaret', 'pc3DCardInner',
  'pcAiCompareBox', 'pcAiSideBar', 'pcAiKeyInput', 'pcAiApiAdvancedDetails',
  'pcAiRemasterModal', 'pcAiModelSelect', 'pcAiPresetSelect', 'pcAiBeforeImg',
  'pcAiAfterCanvas', 'pcAiDividerLine', 'pcAiBeforeTag', 'pcAiAfterTag',
  'pcAiCompareSliderWrap', 'pcAiResultActions', 'pcAiCompareRange',
  'pcAiLoadingOverlay', 'pcAiLoadingMsg',
  'pcAiModalSubTitle', 'pcAiCompareHint', 'pcAiAlignTitle',
  'pcAiImportBtnText', 'pcAiStep2Hint', 'pcAiApplyBtn',
  'pcAiSideFront', 'pcAiSideBack',
  'pcAiAlignDetails', 'pcAiWorkflowDetails', 'pcAiWorkflowSummary', 'pcAiWorkflowBody'
].forEach(id => els.set(id, makeEl(id)));

const storage = new Map();
const fetchBodies = [];
const clipboardWrites = [];
const downloadNames = [];

const sandbox = {
  console, Math, Date, Set, Map, Array, Object, Number, String, Boolean, JSON, Promise, RegExp, Error, Uint8Array, Blob,
  File: class FakeFile { constructor(parts, name, opts) { this.name = name; this.type = opts?.type || ''; } },
  encodeURIComponent, decodeURIComponent,
  atob: (b) => Buffer.from(b, 'base64').toString('binary'),
  btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  setTimeout: (fn) => { return setTimeout(fn, 0); },
  clearTimeout,
  requestAnimationFrame: (fn) => setTimeout(fn, 0),
  innerWidth: 412,
  innerHeight: 915,
  addEventListener() {},
  navigator: {
    clipboard: { writeText: async (t) => { clipboardWrites.push(t); } }
  },
  localStorage: {
    getItem: k => storage.has(k) ? storage.get(k) : null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k)
  },
  document: {
    body: { appendChild() {}, dataset: {} },
    head: { appendChild() {} },
    createElement: (tag) => makeEl(`_gen_${tag}`),
    getElementById: (id) => els.get(id) || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    execCommand: () => true
  },
  URL: { createObjectURL: () => 'blob:mock/1', revokeObjectURL() {} },
  alert() {},
  confirm: () => true,
  showChekiToast() {},
  fetch: async (_url, opts) => {
    fetchBodies.push(JSON.parse(opts.body));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: Buffer.from('PNG').toString('base64') } }] } }]
      })
    };
  }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;

const ctx = vm.createContext(sandbox);
vm.runInContext(pcJs, ctx);
const PCApp = ctx.PCApp;

// 3. Test Figure 1: applyCanvasBoxForCurrentMode aspect ratio preservation
const cv = els.get('pcScanCanvas');
PCApp.scanner = PCApp.scanner || {};
PCApp.scanner.ratioKey = '63x88';
PCApp.scanner.cropMode = 'quad';

for (const [iw, ih, label] of [[720, 1280, 'tall portrait'], [720, 960, 'standard portrait'], [1280, 720, 'landscape']]) {
  PCApp.scanner.rawPreviewImg = { width: iw, height: ih };
  PCApp.applyCanvasBoxForCurrentMode();
  const cssW = parseFloat(cv.style.width);
  const cssH = parseFloat(cv.style.height);
  assert.ok(cssW > 0 && cssH > 0, `Expected positive CSS dims for ${label}`);
  assert.equal(cv.style.maxHeight, '', `Expected no conflicting maxHeight for ${label}`);
  const intrinsicRatio = cv.width / cv.height;
  const renderedRatio = cssW / cssH;
  assert.ok(Math.abs(renderedRatio - intrinsicRatio) < 0.02, `Aspect ratio mismatch for ${label}: ${renderedRatio} vs ${intrinsicRatio}`);
}
// Switch back to adjust -> must clear cv.style.height
PCApp.scanner.cropMode = 'adjust';
PCApp.applyCanvasBoxForCurrentMode();
assert.equal(cv.style.height, '', 'adjust mode must clear stale pixel height');
assert.equal(cv.style.width, '', 'adjust mode must clear stale pixel width');

// 4. Test Figure 2A: Back card renders full-bleed with NO borderCls or p-3 when backSrc exists
const seriesWithBack = {
  id: 's1', title: 'MILKY STAR', ratio: '63x88', backImage: 'data:image/jpeg;base64,BACK_FULL', backRadiusPct: 6,
  slots: [
    { idx: 1, member: '花梨', variant: 'A', sampleImg: '', realImg: 'data:image/jpeg;base64,FRONT1', realBackImg: 'data:image/jpeg;base64,BACK1', qty: 1, rarity: 'N', radiusPct: 6, backRadiusPct: 6, wish: false, note: '' },
    { idx: 2, member: '花梨', variant: 'B', sampleImg: '', realImg: '', realBackImg: '', qty: 0, rarity: 'N', radiusPct: 6, wish: false, note: '' }
  ]
};
PCApp.state.seriesList = [seriesWithBack];
PCApp.state.activeSeriesId = 's1';
PCApp.onSlotClick(1);
let html1 = els.get('pcSlotModalBody').innerHTML;
const backMatch1 = html1.match(/<div class="pc-3d-face pc-3d-back([^"]*)"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/);
assert.ok(backMatch1, 'Must render .pc-3d-back for slot 1');
assert.ok(!backMatch1[0].includes('bg-zinc-900 p-[2.5px]'), 'Back card with image must NOT have dark borderCls frame');
assert.ok(!backMatch1[0].includes(' p-3 '), 'Back card with image must NOT have p-3 padding');

// Empty back placeholder still gets placeholder card styling
seriesWithBack.backImage = '';
PCApp.onSlotClick(2);
let html2 = els.get('pcSlotModalBody').innerHTML;
const backMatch2 = html2.match(/<div class="pc-3d-face pc-3d-back([^"]*)"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/);
assert.ok(backMatch2 && backMatch2[0].includes('p-3 text-center'), 'Empty back placeholder must keep placeholder layout');

// 5. Test Figure 2B: Dedicated back-side Gemini prompts & UI copy
PCApp.loadImgAsync = async () => ({ width: 630, height: 880 });
PCApp.prepareStandardBeforeCanvas = async () => makeEl('_std_cv');
PCApp.prepareCleanJpegFile = async () => ({ blob: new Blob(['J'], { type: 'image/jpeg' }) });
PCApp.triggerBlobDownload = (_blob, name) => downloadNames.push(name);
const origLoadAndAutoAlign = PCApp.loadAndAutoAlignAiSource.bind(PCApp);
PCApp.loadAndAutoAlignAiSource = async () => {};

await PCApp.openAiRemasterModal(1, 'front');
const frontPreset = PCApp.getActiveAiPreset();
assert.ok(frontPreset.appPrompt.includes('五官'), 'Front preset must include portrait/五官 guidance');
assert.ok(els.get('pcAiPresetSelect').innerHTML.includes('標準高清去反光'), 'Front select must show front presets');
assert.ok(els.get('pcAiApplyBtn').textContent.includes('真卡'), 'Front apply button must reference front card');

await PCApp.setAiTargetSide('back');
const backPresets = PCApp.getAiPresetsForSide('back');
const forbiddenBackTerms = ['五官', '眼神光', '膚質', '睫毛', '妝容', 'facial identity', 'skin tone', 'eyelash'];
for (const [k, p] of Object.entries(backPresets)) {
  for (const term of forbiddenBackTerms) {
    assert.ok(!p.appPrompt.includes(term), `Back preset ${k} appPrompt must NOT contain "${term}"`);
    assert.ok(!p.apiPrompt.toLowerCase().includes(term.toLowerCase()), `Back preset ${k} apiPrompt must NOT contain "${term}"`);
  }
  assert.ok(p.apiPrompt.includes('NO borders') || p.apiPrompt.includes('no border') || p.apiPrompt.includes('NO border'), `Back preset ${k} must forbid added borders`);
}
assert.ok(els.get('pcAiPresetSelect').innerHTML.includes('背面標準高清修復'), 'Back select must show back presets');
assert.ok(els.get('pcAiApplyBtn').textContent.includes('卡背'), 'Back apply button must reference back card');
assert.ok(els.get('pcAiModalSubTitle').textContent.includes('文字、標誌與簽名'), 'Back subtitle must describe back graphics/text');

// Copy & download uses back prompt + _back filename suffix
PCApp.aiState.preset = 'signature';
await PCApp.copyPromptAndDownloadCard();
assert.ok(clipboardWrites[clipboardWrites.length - 1].includes('簽名'), 'Clipboard must contain back signature prompt');
assert.ok(downloadNames[downloadNames.length - 1].includes('_back_for_Gemini.jpg'), 'Downloaded filename must include _back suffix');

// API run sends back apiPrompt
els.get('pcAiKeyInput').value = 'AIzaSyFakeKeyForTesting1234567890';
await PCApp.runGeminiPhotocardHD();
assert.equal(fetchBodies.length, 1);
assert.equal(fetchBodies[0].contents[0].parts[0].text, backPresets.signature.apiPrompt, 'API request must send active back preset apiPrompt');

// 6. Test Figure 3: Consolidated Detail Modal (Front/Back switch, export panel, collapsed <details>, empty slot)
seriesWithBack.slots[0].preAiRealImg = 'data:image/jpeg;base64,PRE_FRONT';
seriesWithBack.slots[0].preAiBackImg = 'data:image/jpeg;base64,PRE_BACK';
PCApp.onSlotClick(1);
assert.equal(PCApp.state.detailSide, 'front', 'Slot with front image must default to front side');
assert.equal(PCApp.state.detailExportOpen, false, 'Export panel must default to closed');
const htmlFull = els.get('pcSlotModalBody').innerHTML;
assert.ok(htmlFull.includes("openCardScanner(1, 'front')"), 'Default front actions must target front scanner');
assert.ok(htmlFull.includes("editSavedSlotImage(1, 'front')"), 'Default front actions must target front edit');
assert.ok(htmlFull.includes("openAiRemasterModal(1, 'front')"), 'Default front actions must target front AI');
assert.ok(/id="pcSlotExportPanel" class="hidden /.test(htmlFull), 'Export panel must start hidden');
assert.ok(/<details id="pcSlotMoreManageDetails" class="pc-slot-more-details[^"]*"(?!\s*open)>/.test(htmlFull), 'More-manage <details> must start collapsed');
assert.ok(htmlFull.includes('clearSlotRealImg(1)'), 'More-manage drawer must contain clearSlotRealImg');
assert.ok(htmlFull.includes('clearSlotBackImg(1)'), 'More-manage drawer must contain clearSlotBackImg');
assert.ok(htmlFull.includes("undoSlotAiRemaster(1, 'front')"), 'More-manage drawer must contain front AI undo');
assert.ok(htmlFull.includes("undoSlotAiRemaster(1, 'back')"), 'More-manage drawer must contain back AI undo');

// Switch to back side -> primary action bar must dynamically switch to back targets
PCApp.setSlotDetailSide('back');
assert.equal(PCApp.state.detailSide, 'back');
const backActionsHtml = els.get('pcSlotPrimaryActions').innerHTML;
assert.ok(backActionsHtml.includes("openCardScanner(1, 'back')"), 'Back actions must target back scanner');
assert.ok(backActionsHtml.includes("editSavedSlotImage(1, 'back')"), 'Back actions must target back edit');
assert.ok(backActionsHtml.includes("openAiRemasterModal(1, 'back')"), 'Back actions must target back AI');

// Toggle export panel open / closed
els.get('pcSlotExportPanel').classList.add('hidden');
PCApp.toggleSlotExportPanel();
assert.equal(PCApp.state.detailExportOpen, true);
assert.equal(els.get('pcSlotExportPanel').classList.contains('hidden'), false);
assert.equal(els.get('pcSlotExportCaret').textContent, '▴');
PCApp.toggleSlotExportPanel();
assert.equal(PCApp.state.detailExportOpen, false);
assert.equal(els.get('pcSlotExportPanel').classList.contains('hidden'), true);
assert.equal(els.get('pcSlotExportCaret').textContent, '▾');

// Empty slot omits <details> and disables Edit / AI / Export buttons
PCApp.onSlotClick(2);
const htmlEmpty = els.get('pcSlotModalBody').innerHTML;
assert.ok(!htmlEmpty.includes('id="pcSlotMoreManageDetails"'), 'Empty slot must omit more-manage <details>');
assert.ok(htmlEmpty.includes('尚無正面圖片'), 'Empty slot must disable edit button');
assert.ok(htmlEmpty.includes('先掃正面再修'), 'Empty slot must disable AI button');
assert.ok(htmlEmpty.includes('尚無可下載圖'), 'Empty slot must disable export button');

// 7. Test Simplified Gemini AI Remaster Modal (#pcAiRemasterModal)
const aiModalIdx = pcJs.indexOf('id="pcAiRemasterModal"');
const aiModalEndIdx = pcJs.indexOf('id="pcDownloadCenterModal"', aiModalIdx);
assert.ok(aiModalIdx > 0 && aiModalEndIdx > aiModalIdx, 'Must locate #pcAiRemasterModal template');
const aiModalHtml = pcJs.slice(aiModalIdx, aiModalEndIdx);
assert.ok(!aiModalHtml.includes('openGeminiWebApp()'), 'Simplified AI modal must NOT render broken openGeminiWebApp button');
assert.ok(aiModalHtml.indexOf('id="pcAiResultActions"') < aiModalHtml.indexOf('id="pcAiWorkflowDetails"'), '#pcAiResultActions must appear before #pcAiWorkflowDetails');
assert.ok(/<details id="pcAiAlignDetails" class="[^"]*"(?!\s*open)>/.test(aiModalHtml), '#pcAiAlignDetails must default to collapsed');

// Before AI import: workflow open, summary hidden, result actions hidden
PCApp.aiState.rawAiImg = null;
PCApp.refreshAiModalPreviewState();
assert.equal(els.get('pcAiWorkflowDetails').open, true, 'Workflow drawer must stay open before AI image import');
assert.equal(els.get('pcAiWorkflowSummary').classList.contains('hidden'), true, 'Workflow summary must be hidden before import');
assert.equal(els.get('pcAiResultActions').classList.contains('hidden'), true, 'Result actions must be hidden before import');

// After AI import: workflow collapses, summary visible, result actions visible, align stays collapsed
els.get('pcAiAlignDetails').open = true;
PCApp.aiState.rawAiImg = { width: 630, height: 880 };
PCApp.refreshAiModalPreviewState();
assert.equal(els.get('pcAiWorkflowDetails').open, false, 'Workflow drawer must collapse after AI image import');
assert.equal(els.get('pcAiWorkflowSummary').classList.contains('hidden'), false, 'Workflow summary must show after import');
assert.equal(els.get('pcAiResultActions').classList.contains('hidden'), false, 'Result actions must show after import');

// Ensure loadAndAutoAlignAiSource explicitly collapses align details
PCApp.aiState.rawAiImg = null;
els.get('pcAiAlignDetails').open = true;
PCApp.computeAutoAlignment = () => ({ zoom: 1, shiftX: 0, shiftY: 0 });
await origLoadAndAutoAlign('data:image/png;base64,FAKE', seriesWithBack);
assert.equal(els.get('pcAiAlignDetails').open, false, 'loadAndAutoAlignAiSource must collapse #pcAiAlignDetails');

console.log('ALL_PHOTOCARD_FIXES_NODE_ASSERTIONS_PASSED');
process.exit(0);
