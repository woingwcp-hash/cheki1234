import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { repoDir } from './_cheki_bundle.mjs';

const pcJs = fs.readFileSync(`${repoDir}/photocard.js`, 'utf8');

// 1. Static assertions
assert.equal(/\?key=/.test(pcJs), false, 'API key must NOT be passed in URL query string (?key=)');
assert.equal(/x-goog-api-key/.test(pcJs), true, 'API key must be passed in x-goog-api-key header');
assert.equal(/for \(let i = 0; i < localStorage\.length/.test(pcJs), false, 'Must NOT wildcard-scan unrelated localStorage keys');

function makeElement(id = '', initialValue = '') {
  const cls = new Set();
  const children = [];
  const el = {
    id,
    tagName: id.toUpperCase() || 'DIV',
    value: initialValue,
    open: false,
    disabled: false,
    textContent: '',
    innerHTML: '',
    dataset: {},
    style: {},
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
    appendChild(c) { children.push(c); return c; },
    addEventListener() {},
    removeEventListener() {},
    closest() { return el; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    remove() {},
    click() {},
    children
  };
  return el;
}

function buildSandbox(initialLocalStorage = {}) {
  const storageMap = new Map(Object.entries(initialLocalStorage));
  const fakeLocalStorage = {
    getItem: k => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: k => storageMap.delete(k),
    key: i => [...storageMap.keys()][i] || null,
    get length() { return storageMap.size; }
  };

  const domElements = new Map();
  for (const id of [
    'pcAiCompareBox', 'pcAiSideBar', 'pcAiKeyInput', 'pcAiApiAdvancedDetails',
    'pcAiRemasterModal', 'pcAiModelSelect', 'pcAiPresetSelect', 'pcAiBeforeImg',
    'pcAiAfterCanvas', 'pcAiDividerLine', 'pcAiBeforeTag', 'pcAiAfterTag',
    'pcAiCompareSliderWrap', 'pcAiResultActions', 'pcAiCompareRange',
    'pcAiLoadingOverlay', 'pcAiLoadingMsg'
  ]) {
    domElements.set(id, makeElement(id));
  }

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
    toDataURL: () => 'data:image/jpeg;base64,' + Buffer.from('FAKE_IMG').toString('base64')
  };

  const alerts = [];
  const toasts = [];
  const fetchCalls = [];
  let fetchResponder = async () => ({ ok: true, status: 200, json: async () => ({}) });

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
    Uint8Array,
    Blob,
    TextDecoder,
    performance: globalThis.performance,
    encodeURIComponent,
    decodeURIComponent,
    document: {
      readyState: 'complete',
      body: makeElement('body'),
      getElementById: id => domElements.get(id) || null,
      createElement: tag => (tag === 'canvas' ? { ...canvasMock } : makeElement(tag)),
      addEventListener: () => {}
    },
    localStorage: fakeLocalStorage,
    sessionStorage: fakeLocalStorage,
    Image: class MockImage {
      set src(v) { this._src = v; this.width = 630; this.height = 880; if (this.onload) Promise.resolve().then(() => this.onload()); }
      get src() { return this._src || ''; }
    },
    alert: msg => alerts.push(msg),
    confirm: () => true,
    showChekiToast: msg => toasts.push(msg),
    triggerHaptic: () => {},
    fetch: async (url, init) => {
      fetchCalls.push({ url, init });
      return fetchResponder(url, init, fetchCalls.length);
    },
    indexedDB: undefined,
    setTimeout: () => 1,
    clearTimeout: () => {},
    requestAnimationFrame: () => 1
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(pcJs, ctx);
  sandbox.setTimeout = globalThis.setTimeout;
  sandbox.clearTimeout = globalThis.clearTimeout;

  return {
    sandbox,
    PCApp: sandbox.PCApp,
    domElements,
    storageMap,
    alerts,
    toasts,
    fetchCalls,
    setFetchResponder(fn) { fetchResponder = fn; }
  };
}

// --- Test 1: Legacy model migration + openAiRemasterModal UI sync ---
{
  const env = buildSandbox({ pc_gemini_model: 'gemini-2.0-flash-exp-image-generation' });
  const { PCApp, domElements, storageMap } = env;
  assert.equal(PCApp.aiState.model, 'gemini-2.5-flash-image', 'Retired 2.0-flash-exp model must auto-migrate to 2.5-flash-image');
  assert.equal(storageMap.get('pc_gemini_model'), 'gemini-2.5-flash-image');

  PCApp.state.seriesList = [{
    id: 's1', title: 'TestS', ratioKey: '63x88',
    slots: [{ idx: 1, member: 'M1', variant: 'A', rarity: 'N', qty: 1, sampleImg: 'data:image/jpeg;base64,AAA=' }]
  }];
  PCApp.state.activeSeriesId = 's1';
  PCApp.prepareStandardBeforeCanvas = async () => null;
  await PCApp.openAiRemasterModal(1, 'front');
  assert.equal(domElements.get('pcAiModelSelect').value, 'gemini-2.5-flash-image', 'openAiRemasterModal must sync #pcAiModelSelect');

  PCApp.setAiModel('gemini-3-pro-image-preview');
  assert.equal(PCApp.aiState.model, 'gemini-3-pro-image');
  assert.equal(domElements.get('pcAiModelSelect').value, 'gemini-3-pro-image');

  PCApp.setAiModel('totally-bogus-model');
  assert.equal(PCApp.aiState.model, 'gemini-3.1-flash-image', 'Unknown model must fall back to AI_MODELS[0]');
}

// --- Test 2: Strict getStoredGeminiKey() does NOT grab unrelated AIza keys + clearAiKeyFromUI ---
{
  const env = buildSandbox({
    google_maps_api_key: 'AIzaSyNotAGeminiKey1234567890123456789012',
    firebase_web_key: 'AIzaSyAnotherUnrelatedKey98765432109876543'
  });
  const { PCApp, domElements, storageMap } = env;
  assert.equal(PCApp.getStoredGeminiKey(), '', 'Must ignore non-Gemini AIza keys in localStorage');

  domElements.get('pcAiKeyInput').value = 'AIzaSyValidGeminiKey123456789012345678';
  PCApp.saveAiKeyFromUI();
  assert.equal(PCApp.getStoredGeminiKey(), 'AIzaSyValidGeminiKey123456789012345678');

  PCApp.clearAiKeyFromUI();
  assert.equal(storageMap.has('pc_gemini_api_key'), false);
  assert.equal(domElements.get('pcAiKeyInput').value, '');
  assert.equal(PCApp.getStoredGeminiKey(), '');
}

// --- Test 3: x-goog-api-key header + 429 / 403 model-restricted / text-only 200 fallback loop ---
{
  const testKey = 'AIzaSySecretTestGeminiKey1234567890123456';
  const env = buildSandbox({
    pc_gemini_model: 'gemini-3.1-flash-image',
    pc_gemini_api_key: testKey
  });
  const { PCApp, domElements, alerts, toasts, fetchCalls, setFetchResponder } = env;
  PCApp.state.seriesList = [{ id: 's1', title: 'TestS', ratioKey: '63x88', slots: [{ idx: 1, member: 'M1', variant: 'A', rarity: 'N', qty: 1 }] }];
  PCApp.state.activeSeriesId = 's1';
  PCApp.aiState.beforeDataUrl = 'data:image/jpeg;base64,AAA=';
  PCApp.loadImgAsync = async () => ({ width: 630, height: 880 });
  let alignedOut = '';
  PCApp.loadAndAutoAlignAiSource = async (raw) => { alignedOut = raw; };

  setFetchResponder(async (_url, _init, callNum) => {
    if (callNum === 1) {
      return { ok: false, status: 429, json: async () => ({ error: { message: 'Quota limit: 0 for gemini-3.1-flash-image', status: 'RESOURCE_EXHAUSTED' } }) };
    }
    if (callNum === 2) {
      return { ok: false, status: 403, json: async () => ({ error: { message: 'Caller does not have allowlist permission for gemini-3-pro-image' } }) };
    }
    if (callNum === 3) {
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Cannot generate right now' }] }, finishReason: 'OTHER' }] }) };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'SU1HRkFLRQ==' } }] } }]
      })
    };
  });

  await PCApp.runGeminiPhotocardHD();
  assert.equal(fetchCalls.length, 4, 'Should fall back across 429, 403 model error, and text-only 200 until 4th model succeeds');
  assert.deepEqual(
    fetchCalls.map(c => c.url),
    [
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent',
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-image:generateContent',
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite-image:generateContent',
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent'
    ]
  );
  for (const call of fetchCalls) {
    assert.equal(call.url.includes('?key='), false, 'URL must never expose API key in query string');
    assert.equal(call.init.headers['x-goog-api-key'], testKey, 'API key must be sent in x-goog-api-key header');
  }
  assert.equal(alignedOut, 'data:image/png;base64,SU1HRkFLRQ==');
  assert.equal(alerts.length, 0);
  assert.ok(toasts.some(t => t.includes('gemini-2.5-flash-image')));
}

// --- Test 4: Fatal auth/service errors fail fast on attempt #1 and redact key ---
for (const tc of [
  {
    name: 'API_KEY_INVALID',
    status: 400,
    body: (k) => ({ error: { message: `API key not valid: ${k}`, details: [{ reason: 'API_KEY_INVALID' }] } }),
    expectedHint: 'API Key 無效'
  },
  {
    name: 'API_KEY_SERVICE_BLOCKED',
    status: 403,
    body: () => ({ error: { message: 'Requests to this API generativelanguage.googleapis.com are blocked.', details: [{ reason: 'API_KEY_SERVICE_BLOCKED' }] } }),
    expectedHint: 'Generative Language API'
  }
]) {
  const testKey = 'AIzaSyFatalKeyShouldNeverLeak1234567890123';
  const env = buildSandbox({ pc_gemini_api_key: testKey });
  const { PCApp, alerts, fetchCalls, setFetchResponder } = env;
  PCApp.state.seriesList = [{ id: 's1', title: 'TestS', ratioKey: '63x88', slots: [{ idx: 1 }] }];
  PCApp.state.activeSeriesId = 's1';
  PCApp.aiState.beforeDataUrl = 'data:image/jpeg;base64,AAA=';
  PCApp.loadImgAsync = async () => ({ width: 630, height: 880 });

  setFetchResponder(async () => ({ ok: false, status: tc.status, json: async () => tc.body(testKey) }));
  await PCApp.runGeminiPhotocardHD();
  assert.equal(fetchCalls.length, 1, `${tc.name} must fail fast without retrying remaining models`);
  assert.equal(alerts.length, 1);
  assert.ok(alerts[0].includes(tc.expectedHint), `${tc.name} alert must include clear Chinese guidance`);
  assert.equal(alerts[0].includes(testKey), false, `${tc.name} alert must never echo raw API key`);
}

console.log('ALL_FIX6_NODE_ASSERTIONS_PASSED');
process.exit(0);
