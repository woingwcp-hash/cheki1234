import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

import { photocardJs, loadChekiModuleScripts, combinedChekiSource } from './_cheki_bundle.mjs';

const html = combinedChekiSource;
const pcJs = photocardJs;

// 1. Static assertions on CHEKI_AI_PROMPT
const promptStart = html.indexOf('const CHEKI_AI_PROMPT =');
const promptEnd = html.indexOf("].join('\\n');", promptStart);
assert.ok(promptStart > -1 && promptEnd > promptStart, 'CHEKI_AI_PROMPT definition not found');
const promptBlock = html.slice(promptStart, promptEnd + 15);
for (const forbidden of ['相中兩人', '眼鏡與口罩', '手指對手指', '透明隔板', '藍色舞台服裝', '星星光澤']) {
  assert.equal(promptBlock.includes(forbidden), false, `CHEKI_AI_PROMPT must not contain '${forbidden}'`);
}
for (const required of ['白邊', '簽名', '五官', '反光']) {
  assert.ok(promptBlock.includes(required), `CHEKI_AI_PROMPT must mention '${required}'`);
}

// Load classic ./js/cheki-*.js modules in document order
const scriptMatches = loadChekiModuleScripts().map(m => m.code);
assert.equal(scriptMatches.length, 8);

function makeElement(id = '', initialValue = '') {
  const cls = new Set();
  const children = [];
  const el = {
    id,
    tagName: id.toUpperCase() || 'DIV',
    value: initialValue,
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
    removeAttribute(k) { delete el.attributes[k]; },
    appendChild(c) { children.push(c); return c; },
    prepend(c) { children.unshift(c); return c; },
    insertBefore(c) { children.unshift(c); return c; },
    addEventListener() {},
    removeEventListener() {},
    closest() { return el; },
    querySelector() { return makeElement(); },
    querySelectorAll() { return []; },
    select() {},
    setSelectionRange() {},
    remove() {},
    click() { sandbox._clicks.push(el); },
    children
  };
  return el;
}

const domElements = new Map();
function ensureEl(id, val = '') {
  if (!domElements.has(id)) domElements.set(id, makeElement(id, val));
  return domElements.get(id);
}
for (const [id, val] of [
  ['sharpenSlider', '0'],
  ['posterTitleInput', 'TestPoster'],
  ['pcShowcasePosterCanvas', ''],
  ['pcTradeCanvas', ''],
  ['detectedSizeTag', ''],
  ['editPreviewImg', '']
]) ensureEl(id, val);

const canvasMock = {
  width: 630,
  height: 880,
  getContext: () => ({
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'high',
    fillStyle: '#fff',
    fillRect() {},
    drawImage() {},
    clearRect() {}
  }),
  toDataURL: () => 'data:image/jpeg;base64,' + Buffer.from('FAKE_JPEG_DATA').toString('base64'),
  toBlob: (cb, mime = 'image/png') => cb(new Blob([Buffer.from('FAKE_PNG_DATA')], { type: mime }))
};
domElements.set('pcShowcasePosterCanvas', canvasMock);
domElements.set('pcTradeCanvas', canvasMock);

const storageMap = new Map();
const fakeLocalStorage = {
  getItem: k => (storageMap.has(k) ? storageMap.get(k) : null),
  setItem: (k, v) => storageMap.set(k, String(v)),
  removeItem: k => storageMap.delete(k),
  key: i => [...storageMap.keys()][i] || null,
  get length() { return storageMap.size; }
};

let userActivationActive = false;
let copiedViaExec = '';
let copiedViaClipboardApi = '';
let shareCalls = [];
let alertCalls = [];
let shareModeBehavior = 'resolve'; // 'resolve' | 'abort' | 'notallowed'

const sandbox = {
  console,
  Math,
  Date,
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
  DOMException,
  Uint8Array,
  Uint8ClampedArray,
  Float32Array,
  Blob,
  File: class MockFile {
    constructor(parts, name, opts = {}) { this.parts = parts; this.name = name; this.type = opts.type || ''; this.size = 12; }
  },
  FileReader: class MockFileReader { readAsDataURL() {} },
  TextDecoder,
  atob: b64 => Buffer.from(b64, 'base64').toString('binary'),
  btoa: bin => Buffer.from(bin, 'binary').toString('base64'),
  performance: globalThis.performance,
  location: { href: 'http://localhost:8080/', origin: 'http://localhost:8080', hostname: 'localhost' },
  Image: class MockImage {
    set src(v) { this._src = v; this.naturalWidth = 600; this.naturalHeight = 880; if (this.onload) Promise.resolve().then(() => this.onload()); }
    get src() { return this._src || ''; }
  },
  document: {
    readyState: 'complete',
    head: makeElement('head'),
    documentElement: makeElement('html'),
    body: makeElement('body'),
    getElementById: id => domElements.get(id) || null,
    createElement: tag => {
      if (tag === 'canvas') return { ...canvasMock };
      const el = makeElement(tag);
      sandbox._createdElements.push(el);
      return el;
    },
    execCommand: cmd => {
      if (cmd === 'copy') {
        const lastTa = [...sandbox._createdElements].reverse().find(x => x.tagName === 'TEXTAREA');
        copiedViaExec = lastTa ? lastTa.value : '';
        return true;
      }
      return false;
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {}
  },
  localStorage: fakeLocalStorage,
  sessionStorage: fakeLocalStorage,
  navigator: {
    clipboard: {
      writeText: async txt => {
        // iOS Safari expires share gesture activation if async clipboard API runs before share!
        userActivationActive = false;
        copiedViaClipboardApi = txt;
      }
    },
    canShare: payload => Boolean(payload && Array.isArray(payload.files) && payload.files.length > 0),
    share: async payload => {
      shareCalls.push({ payload, userActivationAtCallTime: userActivationActive });
      if (!userActivationActive) {
        throw new DOMException('The request is not allowed by the user agent', 'NotAllowedError');
      }
      userActivationActive = false;
      if (shareModeBehavior === 'abort') {
        throw new DOMException('User cancelled share', 'AbortError');
      }
      if (shareModeBehavior === 'notallowed') {
        throw new DOMException('NotAllowedError', 'NotAllowedError');
      }
    }
  },
  matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }),
  alert: msg => { userActivationActive = false; alertCalls.push(msg); },
  confirm: () => true,
  URL: { createObjectURL: () => 'blob:mock-dl', revokeObjectURL: () => {} },
  addEventListener: () => {},
  removeEventListener: () => {},
  setInterval: () => 1,
  clearInterval: () => {},
  setTimeout: (fn, ms) => { sandbox._timeouts.push({ fn, ms }); return sandbox._timeouts.length; },
  clearTimeout: () => {},
  requestAnimationFrame: () => 1,
  _timeouts: [],
  _createdElements: [],
  _clicks: []
};
sandbox.window = sandbox;
sandbox.self = sandbox;
sandbox.indexedDB = {
  open: () => {
    const req = {};
    Promise.resolve().then(() => req.onsuccess?.({ target: { result: {
      objectStoreNames: { contains: () => true },
      close() {},
      transaction: () => ({
        objectStore: () => ({ getAll: () => ({}), get: () => ({}), put: () => ({}), delete: () => ({}) }),
        oncomplete: null, onerror: null, onabort: null
      })
    } } }));
    return req;
  }
};

const ctx = vm.createContext(sandbox);
for (const code of scriptMatches) vm.runInContext(code, ctx);
if (sandbox.ChekiBootstrap && !sandbox.ChekiBootstrap.isReady()) {
  sandbox.ChekiBootstrap.runAll();
}
for (const t of [...sandbox._timeouts]) {
  if (typeof t.fn === 'function' && t.ms >= 100 && t.ms <= 850) {
    try { await t.fn(); } catch (_) {}
  }
}
vm.runInContext(pcJs, ctx);
sandbox.setTimeout = globalThis.setTimeout;
sandbox.clearTimeout = globalThis.clearTimeout;
sandbox.showChekiToast = msg => { sandbox._lastToast = msg; };
sandbox.triggerHaptic = () => {};

function resetSpies(behavior = 'resolve') {
  userActivationActive = true;
  // Simulate iOS WebKit expiry as soon as current synchronous call stack yields to microtask queue
  queueMicrotask(() => { userActivationActive = false; });
  copiedViaExec = '';
  copiedViaClipboardApi = '';
  shareCalls = [];
  alertCalls = [];
  sandbox._clicks = [];
  sandbox._lastToast = '';
  shareModeBehavior = behavior;
}

const sampleDataUrl = 'data:image/jpeg;base64,' + Buffer.from('CHEKIPHOTO').toString('base64');

// --- Test 1: launchGeminiAppRemaster keeps WebKit user activation alive! ---
vm.runInContext(`currentUploadDataUrl = ${JSON.stringify(sampleDataUrl)};`, ctx);
resetSpies('resolve');
await sandbox.launchGeminiAppRemaster();
assert.equal(shareCalls.length, 1, 'launchGeminiAppRemaster must call navigator.share');
assert.equal(shareCalls[0].userActivationAtCallTime, true, 'navigator.share must be called synchronously before transient user activation expires');
assert.equal(alertCalls.length, 0, 'Must NOT call blocking alert() before navigator.share');
assert.ok(copiedViaExec.includes('簽名'), 'Must synchronously copy updated universal CHEKI_AI_PROMPT via execCommand');
assert.equal(sandbox._clicks.length, 0, 'Must not download file when share resolves');

// --- Test 2: launchGeminiAppRemaster respects AbortError (no fallback download or alert!) ---
resetSpies('abort');
await sandbox.launchGeminiAppRemaster();
assert.equal(shareCalls.length, 1);
assert.equal(shareCalls[0].userActivationAtCallTime, true);
assert.equal(sandbox._clicks.length, 0, 'Cancelling Share Sheet (AbortError) must NOT trigger force download');
assert.equal(alertCalls.length, 0, 'Cancelling Share Sheet (AbortError) must NOT show error alert');

// --- Test 3: shareChekiPoster, shareShowcaseCard, shareStatsWrappedImg keep user activation alive & handle AbortError ---
vm.runInContext(`
  posterCurrentDataUrl = ${JSON.stringify(sampleDataUrl)};
  showcaseCurrentDataUrl = ${JSON.stringify(sampleDataUrl)};
  statsWrappedDataUrl = ${JSON.stringify(sampleDataUrl)};
`, ctx);
for (const fn of ['shareChekiPoster', 'shareShowcaseCard', 'shareStatsWrappedImg']) {
  resetSpies('resolve');
  await sandbox[fn]();
  assert.equal(shareCalls.length, 1, `${fn} must call navigator.share`);
  assert.equal(shareCalls[0].userActivationAtCallTime, true, `${fn} must preserve transient user activation`);

  resetSpies('abort');
  await sandbox[fn]();
  assert.equal(sandbox._clicks.length, 0, `${fn} must NOT trigger fallback download on AbortError`);
}

// --- Test 4: PCApp.sendCardToGeminiApp, exportShowcasePoster(true), exportTradeSheet(true) ---
const PCApp = sandbox.PCApp;
PCApp.state.seriesList = [{
  id: 'ser5',
  title: 'TestSeries5',
  slots: [{ idx: 1, member: 'Member1', variant: 'A', rarity: 'N', qty: 1 }]
}];
PCApp.state.activeSeriesId = 'ser5';
PCApp.aiState.slotIdx = 1;
PCApp.aiState.beforeDataUrl = sampleDataUrl;

resetSpies('resolve');
await PCApp.sendCardToGeminiApp();
assert.equal(shareCalls.length, 1, 'PCApp.sendCardToGeminiApp must call navigator.share');
assert.equal(shareCalls[0].userActivationAtCallTime, true, 'PCApp.sendCardToGeminiApp must preserve transient user activation on iOS Safari');
assert.ok(copiedViaExec.includes('日本偶像實體小卡'), 'Must sync-copy Photocard prompt via execCommand before share');
assert.equal(alertCalls.length, 0);

resetSpies('abort');
let pcDownloads = 0;
PCApp.triggerBlobDownload = () => { pcDownloads++; };
await PCApp.sendCardToGeminiApp();
assert.equal(pcDownloads, 0, 'PCApp.sendCardToGeminiApp must NOT download when user cancels share (AbortError)');

resetSpies('resolve');
PCApp.exportShowcasePoster(true);
assert.equal(shareCalls.length, 1);
assert.equal(shareCalls[0].userActivationAtCallTime, true, 'exportShowcasePoster(true) must call navigator.share within user activation');

resetSpies('resolve');
PCApp.exportTradeSheet(true);
assert.equal(shareCalls.length, 1);
assert.equal(shareCalls[0].userActivationAtCallTime, true, 'exportTradeSheet(true) must call navigator.share within user activation');

// --- Test 5: Desktop fallback (no navigator.share) downloads file cleanly + copies prompt ---
sandbox.navigator.share = undefined;
resetSpies();
await sandbox.launchGeminiAppRemaster();
assert.equal(sandbox._clicks.length, 1, 'Desktop fallback should trigger anchor download');
assert.ok(sandbox._lastToast.includes('超清修復指令'), 'Desktop fallback should show non-blocking toast');

resetSpies();
await PCApp.sendCardToGeminiApp();
assert.equal(pcDownloads, 1, 'Desktop PCApp fallback should trigger blob download');

// --- Test 6: renderGeminiAiToolbar mounts #copyChekiAiPromptBtn and copyChekiAiPromptOnly works ---
const panel = makeElement('filterPanel');
ensureEl('sharpenSlider').closest = () => panel;
sandbox.renderGeminiAiToolbar();
assert.ok(panel.children.length > 0 && panel.children[0].innerHTML.includes('copyChekiAiPromptOnly'), 'renderGeminiAiToolbar must include copyChekiAiPromptOnly button');
await sandbox.copyChekiAiPromptOnly();
assert.ok(copiedViaClipboardApi.includes('簽名'), 'copyChekiAiPromptOnly must copy new CHEKI_AI_PROMPT');

console.log('ALL_FIX5_NODE_ASSERTIONS_PASSED');
process.exit(0);
