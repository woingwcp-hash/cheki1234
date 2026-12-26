import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {
  repoDir,
  indexHtml,
  photocardJs,
  getChekiScriptPaths,
  loadChekiModuleScripts,
  combinedChekiSource,
} from './_cheki_bundle.mjs';

// 1. questions.js deleted
assert.equal(fs.existsSync(path.join(repoDir, 'questions.js')), false, 'questions.js must be deleted');

// 2. index.html slimmed down (< 1500 lines), loads all 8 ./js/cheki-*.js in order, zero large inline scripts
const htmlLines = indexHtml.split('\n').length;
assert.ok(htmlLines < 1500, `Expected slimmed index.html < 1500 lines, got ${htmlLines}`);

const expectedScripts = [
  './js/cheki-i18n.js',
  './js/cheki-core.js',
  './js/cheki-native-bridge.js',
  './js/cheki-cheer-tags.js',
  './js/cheki-remaster-poster.js',
  './js/cheki-ui-pro.js',
  './js/cheki-stats-batch.js',
  './js/cheki-sync-ledger.js',
];
assert.deepEqual(getChekiScriptPaths(), expectedScripts, 'Unexpected modular script order in index.html');

const inlineScripts = [...indexHtml.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)]
  .filter(m => !/src=/.test(m[0]))
  .map(m => m[1].trim())
  .filter(Boolean);
for (const s of inlineScripts) {
  assert.ok(s.length <= 500, `Unexpected large inline script left in index.html (${s.length} chars)`);
}

// Check script order relative to photocard.js and oshi-showcase.js
const syncIdx = indexHtml.indexOf('./js/cheki-sync-ledger.js');
const pcIdx = indexHtml.indexOf('./photocard.js');
const oshiIdx = indexHtml.indexOf('./oshi-showcase.js');
assert.ok(syncIdx !== -1 && pcIdx > syncIdx && oshiIdx > pcIdx, 'Modular scripts must load synchronously before deferred photocard.js & oshi-showcase.js');

// 3. Zero plugin bootstrap setTimeout calls across index.html, js/*.js, and photocard.js
const bootTimeoutRe = /setTimeout\(\s*(?:\(\)\s*=>\s*)?(?:window\.)?(?:init\w+Plugin|initPerformanceAndBinderUpgrade|initCleanSimplifiedUI|renderGeminiAiToolbar|consolidateTopHeaderLayout|loadCheerDataFromDB|switchCheerModalTab|window\.requestPersistentStorageLock)\b/m;
const batchAutoClearTimeoutRe = /setTimeout\(\(\)\s*=>\s*\{[\s\S]{0,160}applyBatchEditToSelectedCards/;
assert.equal(bootTimeoutRe.test(indexHtml), false, 'index.html still contains plugin bootstrap setTimeout');
assert.equal(bootTimeoutRe.test(combinedChekiSource), false, 'js/*.js still contains plugin bootstrap setTimeout');
assert.equal(batchAutoClearTimeoutRe.test(combinedChekiSource), false, 'js/*.js still contains inline 800ms applyBatchEditToSelectedCards setTimeout');
assert.equal(/mountHeaderSwitchBtn\(\),\s*820/.test(photocardJs), false, 'photocard.js still uses 820ms timer for mountHeaderSwitchBtn');

// 4. overflow-x: clip on body (no html, body overflow-x: hidden trap breaking sticky/scrollY)
assert.ok(indexHtml.includes('overflow-x: clip;'), 'Expected overflow-x: clip in index.html');
assert.equal(/body\s*\{[^}]*overflow-x:\s*hidden/.test(indexHtml), false, 'index.html body must not set overflow-x: hidden');
assert.equal(/html,\s*body\s*\{[^}]*overflow-x:\s*hidden/.test(photocardJs), false, 'photocard.js must not set html, body overflow-x: hidden');
assert.ok(/body\s*\{\s*overflow-x:\s*clip/.test(photocardJs), 'Expected body { overflow-x: clip; } in photocard.js');

// 5. Run all 6 js/cheki-*.js + photocard.js in VM and verify deterministic ChekiBootstrap
const elMap = new Map();
function makeEl(tag = 'DIV', id = '') {
  const cls = new Set();
  const children = [];
  const el = {
    id,
    tagName: tag.toUpperCase(),
    value: '',
    textContent: '',
    innerHTML: '',
    style: { setProperty() {}, removeProperty() {} },
    dataset: {},
    attributes: {},
    checked: false,
    disabled: false,
    classList: {
      add: (...c) => c.forEach(x => x && cls.add(x)),
      remove: (...c) => c.forEach(x => cls.delete(x)),
      toggle: (c, f) => { const n = f === undefined ? !cls.has(c) : Boolean(f); if (n) cls.add(c); else cls.delete(c); return n; },
      contains: (c) => cls.has(c),
      [Symbol.iterator]: () => cls.values(),
    },
    setAttribute(k, v) { el.attributes[k] = String(v); },
    getAttribute(k) { return el.attributes[k] ?? null; },
    removeAttribute(k) { delete el.attributes[k]; },
    appendChild(c) { children.push(c); return c; },
    prepend(c) { children.unshift(c); return c; },
    insertBefore(c) { children.unshift(c); return c; },
    insertAdjacentElement(_pos, c) { children.push(c); return c; },
    insertAdjacentHTML(_pos, h) { el.innerHTML += String(h ?? ''); },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return makeEl('DIV'); },
    querySelectorAll() { return []; },
    closest() { return makeEl('DIV'); },
    getBoundingClientRect: () => ({ width: 360, height: 480, top: 0, left: 0 }),
    remove() {},
    get firstElementChild() { return children[0] || null; },
    get parentElement() { return makeEl('DIV'); },
    children,
  };
  return el;
}

const rightBox = makeEl('DIV');
const topSearchBtn = makeEl('BUTTON', 'topSearchBtn');
rightBox.appendChild(topSearchBtn);
topSearchBtn.__defineGetter__('parentElement', () => rightBox);
const topBrandBox = makeEl('DIV');
const headerRow = makeEl('HEADER');
headerRow.appendChild(topBrandBox);
headerRow.appendChild(rightBox);
topBrandBox.__defineGetter__('parentElement', () => headerRow);
rightBox.__defineGetter__('parentElement', () => headerRow);
elMap.set('topSearchBtn', topSearchBtn);
['albumsGrid', 'binderGrid', 'deskCardsLayer', 'deskCanvas', 'deskCustomBgLayer', 'deskBgDotsLayer',
  'calendarDays', 'calendarTitle', 'calendarDayList', 'statsSubTabNav', 'topOshiHighlightCard',
  'idolStatsLeaderboard', 'countdownModal', 'heroCountdownCard'].forEach(id => elMap.set(id, makeEl('DIV', id)));

const sandbox = {
  console,
  Math,
  Date,
  JSON,
  Array,
  Object,
  String,
  Number,
  Boolean,
  Set,
  Map,
  Promise,
  RegExp,
  URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
  Blob,
  FileReader: class { readAsText() {} },
  Image: class {},
  localStorage: {
    _m: new Map(),
    getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
    setItem(k, v) { this._m.set(k, String(v)); },
    removeItem(k) { this._m.delete(k); },
  },
  sessionStorage: {
    _m: new Map(),
    getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
    setItem(k, v) { this._m.set(k, String(v)); },
    removeItem(k) { this._m.delete(k); },
  },
  navigator: {
    storage: { estimate: async () => ({ usage: 0, quota: 1e9 }) },
  },
  location: { href: 'http://localhost:8080/', origin: 'http://localhost:8080', protocol: 'http:', hostname: 'localhost' },
  L: { map: () => ({ setView: () => ({}), invalidateSize: () => {}, fitBounds: () => {} }), tileLayer: () => ({ addTo: () => {} }), layerGroup: () => ({ addTo: () => ({ clearLayers: () => {}, addLayer: () => {} }) }) },
  document: {
    readyState: 'complete',
    head: makeEl('HEAD'),
    documentElement: makeEl('HTML'),
    body: makeEl('BODY'),
    getElementById: (id) => {
      if (!elMap.has(id)) elMap.set(id, makeEl('DIV', id));
      return elMap.get(id);
    },
    createElement: (tag) => makeEl(tag),
    querySelector: (sel) => (sel === 'header' ? headerRow : null),
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
  },
  indexedDB: {
    open: () => {
      const req = {};
      Promise.resolve().then(() => req.onsuccess?.({
        target: {
          result: {
            objectStoreNames: { contains: () => true },
            close() {},
            transaction: () => {
              const tx = {
                objectStore: () => ({
                  getAll: () => {
                    const r = {};
                    Promise.resolve().then(() => {
                      r.onsuccess?.({ target: { result: [] } });
                      Promise.resolve().then(() => tx.oncomplete?.());
                    });
                    return r;
                  },
                  get: () => { const r = {}; Promise.resolve().then(() => r.onsuccess?.({ target: { result: null } })); return r; },
                  put: () => ({}),
                  delete: () => ({}),
                }),
                oncomplete: null,
                onerror: null,
                onabort: null,
              };
              return tx;
            },
          },
        },
      }));
      return req;
    },
  },
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  setTimeout: () => 1,
  clearTimeout: () => {},
  setInterval: () => 1,
  clearInterval: () => {},
  requestAnimationFrame: (cb) => { try { cb(); } catch (_) {} return 1; },
  addEventListener() {},
  removeEventListener() {},
  alert: () => {},
  confirm: () => true,
};
sandbox.window = sandbox;
sandbox.self = sandbox;

const ctx = vm.createContext(sandbox);
for (const mod of loadChekiModuleScripts()) {
  vm.runInContext(mod.code, ctx, { filename: mod.rel });
}

assert.ok(sandbox.ChekiBootstrap, 'Expected window.ChekiBootstrap');
assert.equal(sandbox.ChekiBootstrap.isReady(), true, 'ChekiBootstrap must be ready after cheki-sync-ledger.js runs start()');
assert.equal(sandbox.__chekiPluginsReady, true, 'window.__chekiPluginsReady must be true');

const list = sandbox.ChekiBootstrap.list();
assert.equal(list.length, 26, `Expected 26 registered plugins, got ${list.length}`);
for (let i = 0; i < list.length; i++) {
  assert.equal(list[i].ran, true, `Plugin did not run: ${list[i].name}`);
  if (i > 0) {
    assert.ok(list[i].order > list[i - 1].order, `Plugins not strictly ascending: ${list[i - 1].name}(${list[i - 1].order}) -> ${list[i].name}(${list[i].order})`);
  }
}

// Run photocard.js (readyState === 'complete', so PCApp.start() runs immediately and binds mountHeaderSwitchBtn synchronously via onChekiPluginsReady)
vm.runInContext(photocardJs, ctx, { filename: 'photocard.js' });
await new Promise(r => setTimeout(r, 20));
assert.ok(elMap.has('topPcModeSwitchBtn') || rightBox.children.some(c => c.id === 'topPcModeSwitchBtn'), 'PCApp.mountHeaderSwitchBtn should run via onChekiPluginsReady without 820ms timer');

console.log('ALL_FIX12_NODE_ASSERTIONS_PASSED');
