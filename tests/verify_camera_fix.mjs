import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { repoDir, indexHtml, photocardJs, loadChekiModuleScripts } from './_cheki_bundle.mjs';

const modScripts = loadChekiModuleScripts();
const i18nCode = fs.readFileSync(path.join(repoDir, 'js/cheki-i18n.js'), 'utf8');
const coreCode = fs.readFileSync(path.join(repoDir, 'js/cheki-core.js'), 'utf8');
const nativeCode = fs.readFileSync(path.join(repoDir, 'js/cheki-native-bridge.js'), 'utf8');
const remasterCode = fs.readFileSync(path.join(repoDir, 'js/cheki-remaster-poster.js'), 'utf8');
const swCode = fs.readFileSync(path.join(repoDir, 'sw.js'), 'utf8');

// 1. HTML primary CTA order & explicit type="button" checks
{
  const inAppPos = indexHtml.indexOf('data-i18n="edit.camInAppBtn"');
  const galleryPos = indexHtml.indexOf('id="photoGalleryInput"');
  const sysBtnPos = indexHtml.indexOf('onclick="triggerSystemCameraInput()"');
  assert.ok(inAppPos > 0 && galleryPos > inAppPos && sysBtnPos > galleryPos, 'Expected In-App Camera first, then Gallery, then fallback System Camera');

  assert.ok(/<button\s+type="button"\s+onclick="closeEditModal\(\)"/.test(indexHtml), 'closeEditModal button must specify type="button"');
  assert.ok(/<button\s+type="button"\s+onclick="openLiveCameraScanner\(\)"/.test(indexHtml), 'openLiveCameraScanner button must specify type="button"');
  assert.ok(/<button\s+type="button"\s+onclick="triggerSystemCameraInput\(\)"/.test(indexHtml), 'triggerSystemCameraInput button must specify type="button"');
  for (const fn of ['closeLiveCameraScanner()', 'switchCameraFacing()', 'captureLivePhoto()']) {
    const escaped = fn.replace(/[()]/g, '\\$&');
    assert.ok(new RegExp(`<button\\s+type="button"\\s+onclick="${escaped}"`).test(indexHtml), `liveCameraModal ${fn} button must specify type="button"`);
  }
  assert.ok(photocardJs.includes('onclick="PCApp.triggerSystemCameraScan()"'), 'pcScanModal system camera button must call PCApp.triggerSystemCameraScan()');
}

// 2. Manifest safety + SW version bump
{
  const camManifest = fs.readFileSync(path.join(repoDir, 'node_modules/@capacitor/camera/android/src/main/AndroidManifest.xml'), 'utf8');
  for (const badPerm of ['READ_MEDIA_IMAGES', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'ACCESS_BACKGROUND_LOCATION']) {
    assert.equal(camManifest.includes(badPerm), false, `@capacitor/camera manifest must NOT contain ${badPerm}`);
  }
  assert.ok(/const CACHE_NAME = 'chekipocket-offline-v\d+';/.test(swCode), 'Expected sw.js CACHE_NAME versioned');
}

// Shared lightweight DOM harness
function createSandboxHarness({
  getUserMediaImpl,
  capacitorMock,
  initialSessionStorage = [],
  existingCards = [],
} = {}) {
  const elMap = new Map();
  const toasts = [];
  const alerts = [];
  const revokedUrls = [];
  const createdCanvasSizes = [];
  const canvasInstances = [];
  let compressedCalls = [];
  const ssMap = new Map(initialSessionStorage);
  const lsMap = new Map([['cheki_app_lang', 'zh-Hant']]);

  function makeEl(id = '', initialVal = '') {
    const cls = new Set(['hidden']);
    if (!id) cls.clear();
    const attrs = {};
    const children = [];
    const el = {
      id,
      value: initialVal,
      textContent: '',
      innerHTML: '',
      src: '',
      naturalWidth: 1000,
      naturalHeight: 1000,
      width: 1000,
      height: 1000,
      disabled: false,
      style: { setProperty() {}, removeProperty() {} },
      dataset: {},
      classList: {
        add: (...c) => c.forEach(x => x && cls.add(x)),
        remove: (...c) => c.forEach(x => cls.delete(x)),
        toggle: (c, f) => { const n = f === undefined ? !cls.has(c) : Boolean(f); if (n) cls.add(c); else cls.delete(c); return n; },
        contains: (c) => cls.has(c),
      },
      setAttribute(k, v) { attrs[k] = String(v); },
      getAttribute(k) { return attrs[k] ?? null; },
      removeAttribute(k) { delete attrs[k]; if (k === 'src') el.src = ''; },
      appendChild(c) { children.push(c); return c; },
      prepend(c) { children.unshift(c); return c; },
      insertBefore(c) { children.unshift(c); return c; },
      querySelector() { return makeEl(); },
      querySelectorAll() { return []; },
      closest() { return null; },
      addEventListener() {},
      removeEventListener() {},
      click() { el._clicks = (el._clicks || 0) + 1; },
      focus() {},
      remove() {},
      getContext() {
        return {
          imageSmoothingEnabled: true,
          imageSmoothingQuality: 'high',
          fillStyle: '#000',
          fillRect() {},
          fillText() {},
          drawImage() {},
          clearRect() {},
          translate() {},
          rotate() {},
        };
      },
      toDataURL: (mime = 'image/jpeg') => `data:${mime};base64,MOCK`,
      children,
    };
    return el;
  }

  for (const id of [
    'albumsList', 'albumsShowcaseSection', 'albumFilterPills', 'memberFilterPills',
    'binderGrid', 'binderAlbumActionBar', 'currentAlbumActionBar',
    'searchBar', 'searchInput', 'searchCompactBar', 'compactSearchText',
    'editCardModal', 'modalTitle', 'cardMemberInput', 'cardDateInput', 'cardLocationInput',
    'cardNoteInput', 'cardPriceAmountInput', 'cardPriceCurrencySelect', 'editAlbumPills',
    'quickMemberSuggestions', 'quickVenuePills', 'selectedColorNameBadge', 'customBackColorInput',
    'editPreviewImg', 'previewContainer', 'cropperModal', 'cropTargetImg', 'detectedSizeTag',
    'liveCameraModal', 'cameraVideo', 'glareWarningBadge', 'dualShotGhostImg', 'dualShotStepHint',
    'cameraDirectInput', 'photoGalleryInput',
    'pcScanModal', 'pcScanCanvas', 'pcLiveCamWrap', 'pcLiveCamVideo', 'pcScanCamInput',
    'pcScanFileInput', 'pcFixOldCornerBtn', 'pcScanTitle', 'pcScanSaveSubmitBtn',
    'pcQuadActionRow', 'pcScanZoomWrap', 'pcScanFineRotWrap',
    'pcScanZoom', 'pcScanFineRot', 'pcScanDeglare', 'pcScanSharpen', 'pcScanBright', 'pcScanRadius',
    'pcScanZoomVal', 'pcScanFineRotVal', 'pcScanDeglareVal', 'pcScanSharpenVal', 'pcScanBrightVal', 'pcScanRadiusVal',
    'nav-desk', 'nav-binder', 'nav-albums', 'nav-calendar', 'nav-stats',
    'tab-desk', 'tab-binder', 'tab-albums', 'tab-calendar', 'tab-stats',
    'headerStats',
  ]) {
    elMap.set(id, makeEl(id));
  }
  elMap.get('tab-desk').classList.remove('hidden');

  const imagesCreated = [];
  class MockImage {
    constructor() {
      this._src = '';
      this.naturalWidth = 6000;
      this.naturalHeight = 3000;
      imagesCreated.push(this);
    }
    set src(val) {
      this._src = val;
    }
    get src() { return this._src; }
  }

  const sandbox = {
    console,
    Math,
    Date,
    JSON,
    Set,
    Map,
    Array,
    Number,
    String,
    Boolean,
    Promise,
    Error,
    Image: MockImage,
    URL: {
      createObjectURL: (f) => `blob:mock/${f.name || 'photo.jpg'}`,
      revokeObjectURL: (u) => revokedUrls.push(u),
    },
    localStorage: {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => lsMap.set(k, String(v)),
      removeItem: (k) => lsMap.delete(k),
    },
    sessionStorage: {
      getItem: (k) => (ssMap.has(k) ? ssMap.get(k) : null),
      setItem: (k, v) => ssMap.set(k, String(v)),
      removeItem: (k) => ssMap.delete(k),
    },
    navigator: {
      language: 'zh-TW',
      mediaDevices: getUserMediaImpl ? { getUserMedia: getUserMediaImpl } : undefined,
      storage: { estimate: async () => ({ usage: 0, quota: 1e9 }) },
    },
    location: { href: 'http://localhost:8080/', origin: 'http://localhost:8080', protocol: 'http:', hostname: 'localhost' },
    Capacitor: capacitorMock,
    document: {
      readyState: 'loading',
      title: '',
      head: makeEl('head'),
      body: makeEl('body'),
      documentElement: makeEl('html'),
      getElementById: (id) => {
        if (!elMap.has(id)) elMap.set(id, makeEl(id));
        return elMap.get(id);
      },
      createElement: (tag) => {
        const el = makeEl(tag);
        if (tag === 'canvas') {
          let w = 0, h = 0;
          Object.defineProperty(el, 'width', {
            get() { return w; },
            set(v) { w = v; if (v > 0) createdCanvasSizes.push({ w, h }); },
          });
          Object.defineProperty(el, 'height', {
            get() { return h; },
            set(v) { h = v; if (v > 0 && w > 0) createdCanvasSizes.push({ w, h }); },
          });
          canvasInstances.push(el);
        }
        return el;
      },
      querySelector: () => makeEl(),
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
              transaction: () => ({
                objectStore: () => ({
                  getAll: () => {
                    const r = {};
                    Promise.resolve().then(() => r.onsuccess?.({ target: { result: existingCards } }));
                    return r;
                  },
                  get: () => {
                    const r = {};
                    Promise.resolve().then(() => r.onsuccess?.({ target: { result: null } }));
                    return r;
                  },
                  put: () => ({}),
                  delete: () => ({}),
                }),
                oncomplete: null,
                onerror: null,
                onabort: null,
              }),
            },
          },
        }));
        return req;
      },
    },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: (fn) => { return 1; },
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame: (cb) => { try { cb(); } catch (_) {} return 1; },
    addEventListener() {},
    removeEventListener() {},
    alert: (m) => alerts.push(m),
    confirm: () => true,
    showChekiToast: (m, dur) => toasts.push({ m, dur }),
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(i18nCode, ctx, { filename: 'js/cheki-i18n.js' });
  vm.runInContext(coreCode, ctx, { filename: 'js/cheki-core.js' });
  vm.runInContext(nativeCode, ctx, { filename: 'js/cheki-native-bridge.js' });
  vm.runInContext(remasterCode, ctx, { filename: 'js/cheki-remaster-poster.js' });

  const origCompress = sandbox.compressAndSetImage;
  sandbox.compressAndSetImage = function(d, openCrop) {
    compressedCalls.push({ d, openCrop });
    return origCompress.call(this, d, openCrop);
  };

  return {
    sandbox,
    ctx,
    elMap,
    toasts,
    alerts,
    revokedUrls,
    imagesCreated,
    canvasInstances,
    compressedCalls,
    ssMap,
    evalCode: (code) => vm.runInContext(code, ctx),
  };
}

// 3. Test progressive getUserMedia tiers & NotAllowedError safety (NO system camera fallback loop!)
{
  const attempts = [];
  const fakeTrack = { stop() {}, getCapabilities: () => ({}), applyConstraints: async () => {} };
  const fakeStream = { getTracks: () => [fakeTrack], getVideoTracks: () => [fakeTrack] };

  const h1 = createSandboxHarness({
    getUserMediaImpl: async (constraints) => {
      attempts.push(constraints);
      if (attempts.length < 3) {
        const err = new Error('Overconstrained');
        err.name = 'OverconstrainedError';
        throw err;
      }
      return fakeStream;
    },
  });
  h1.evalCode("openLiveCameraScanner()");
  await new Promise(r => setTimeout(r, 20));
  assert.equal(attempts.length, 3, 'Expected progressive 3-tier constraint retry on OverconstrainedError');
  assert.deepEqual(JSON.parse(JSON.stringify(attempts[2])), { video: true, audio: false }, 'Expected tier 3 fallback to { video: true, audio: false }');
  assert.equal(h1.elMap.get('liveCameraModal').classList.contains('hidden'), false, 'liveCameraModal must stay open when tier 3 succeeds');

  // Now test NotAllowedError: must close modal, show toast, and NEVER click cameraDirectInput!
  let deniedCalls = 0;
  const h2 = createSandboxHarness({
    getUserMediaImpl: async () => {
      deniedCalls++;
      const err = new Error('Permission denied');
      err.name = 'NotAllowedError';
      throw err;
    },
  });
  h2.evalCode("openLiveCameraScanner()");
  await new Promise(r => setTimeout(r, 20));
  assert.equal(deniedCalls, 1, 'Must stop immediately on NotAllowedError without retrying constraint tiers');
  assert.equal(h2.elMap.get('liveCameraModal').classList.contains('hidden'), true, 'liveCameraModal must close on NotAllowedError');
  assert.equal(h2.elMap.get('cameraDirectInput')._clicks || 0, 0, 'NotAllowedError must NOT silently trigger external cameraDirectInput.click()');
  assert.ok(h2.toasts.some(t => t.m.includes('相機權限') || t.m.includes('Camera permission')), 'Expected clear camera permission toast');
}

// 4. Test OOM-safe handlePhotoUpload (URL.createObjectURL + <=2048px + deferred input reset + zero canvas leak)
{
  const h = createSandboxHarness();
  h.elMap.get('editCardModal').classList.remove('hidden');
  h.sandbox.savePendingCameraDraft('cheki');
  assert.ok(h.ssMap.has('cheki_pending_camera_draft'));

  const fakeInput = { files: [{ name: 'huge_50mp.jpg' }], value: 'C:\\fakepath\\huge_50mp.jpg' };
  h.sandbox.handlePhotoUpload({ target: fakeInput });

  // Draft cleared once file arrives; input.value MUST NOT be cleared before img.onload completes!
  assert.equal(h.ssMap.has('cheki_pending_camera_draft'), false, 'Pending draft must clear when captured file arrives');
  assert.equal(fakeInput.value, 'C:\\fakepath\\huge_50mp.jpg', 'input.value must NOT be cleared synchronously before img.onload');

  const uploadedImg = h.imagesCreated[h.imagesCreated.length - 1];
  assert.equal(uploadedImg.src, 'blob:mock/huge_50mp.jpg', 'handlePhotoUpload must decode via URL.createObjectURL instead of FileReader Base64');

  // Fire onload for a 6000x3000 bitmap
  uploadedImg.naturalWidth = 6000;
  uploadedImg.naturalHeight = 3000;
  uploadedImg.onload();

  assert.equal(fakeInput.value, '', 'input.value must be cleared in finally after img.onload completes');
  assert.deepEqual(h.revokedUrls, ['blob:mock/huge_50mp.jpg'], 'ObjectURL must be revoked after decode');

  const lastCanvas = h.canvasInstances[h.canvasInstances.length - 1];
  assert.equal(lastCanvas.width, 0, 'Temporary decode canvas width must be zeroed after toDataURL');
  assert.equal(lastCanvas.height, 0, 'Temporary decode canvas height must be zeroed after toDataURL');
  assert.equal(h.compressedCalls.length, 1, 'Expected compressAndSetImage called once with downscaled dataUrl');
  assert.equal(h.compressedCalls[0].openCrop, true);

  // Trigger compressAndSetImage onload with 4000x3000 to verify <= 2048px cap
  const compImg = h.imagesCreated[h.imagesCreated.length - 1];
  compImg.naturalWidth = 4000;
  compImg.naturalHeight = 3000;
  compImg.onload();
  assert.ok(h.elMap.get('detectedSizeTag').textContent.includes('2048×1536'), 'compressAndSetImage must cap >=2048px inputs to 2048px');
}

// 5. Test Cheki reload recovery + Capacitor appRestoredResult (does NOT jump back to Desk Home)
{
  const savedCard = { id: 99, member: '現有卡', date: '2026-12-01', albums: ['預設相簿'], image: 'mock://99' };
  const hSave = createSandboxHarness({ existingCards: [savedCard] });
  hSave.evalCode("switchTab('binder'); openAddModal();");
  hSave.elMap.get('cardMemberInput').value = '測試偶像';
  hSave.elMap.get('cardLocationInput').value = 'Livehouse B1';
  hSave.elMap.get('cardNoteInput').value = '防彈回首頁測試';
  hSave.elMap.get('cardPriceAmountInput').value = '1500';
  hSave.sandbox.triggerSystemCameraInput();

  assert.equal(hSave.elMap.get('cameraDirectInput')._clicks, 1);
  const savedRaw = hSave.ssMap.get('cheki_pending_camera_draft');
  assert.ok(savedRaw, 'Expected sessionStorage draft saved before opening system camera');

  // Simulate OS killing the tab and reloading from scratch at default currentTab = 'desk' with closed modal!
  const hReload = createSandboxHarness({
    initialSessionStorage: [['cheki_pending_camera_draft', savedRaw]],
    existingCards: [savedCard],
  });
  // Emulate appRestoredResult delivering captured photo (e.g. Capacitor Android Activity recreation)
  hReload.sandbox.__chekiRestoredCameraPhoto = 'data:image/jpeg;base64,RESTORED_PHOTO';
  hReload.evalCode("ChekiBootstrap.markDbReady();");

  assert.equal(hReload.ssMap.has('cheki_pending_camera_draft'), false, 'Draft must be consumed on restore');
  assert.equal(hReload.evalCode("currentTab"), 'binder', 'Restored page must stay on binder tab instead of dumping back to desk home');
  assert.equal(hReload.elMap.get('editCardModal').classList.contains('hidden'), false, 'editCardModal must re-open automatically');
  assert.equal(hReload.elMap.get('cardMemberInput').value, '測試偶像');
  assert.equal(hReload.elMap.get('cardLocationInput').value, 'Livehouse B1');
  assert.equal(hReload.elMap.get('cardNoteInput').value, '防彈回首頁測試');
  assert.equal(hReload.elMap.get('cardPriceAmountInput').value, '1500');
  assert.equal(hReload.compressedCalls[0]?.d, 'data:image/jpeg;base64,RESTORED_PHOTO', 'Restored photo must pass straight into compressAndSetImage');
  assert.ok(hReload.toasts.some(t => t.m.includes('已自動還原剛才拍攝的相片')), 'Expected photo restore toast');

  // Also test Web reload without __chekiRestoredCameraPhoto -> shows reload guidance toast & opens editCardModal
  const hWebReload = createSandboxHarness({
    initialSessionStorage: [['cheki_pending_camera_draft', savedRaw]],
  });
  hWebReload.evalCode("ChekiBootstrap.markDbReady();");
  assert.equal(hWebReload.evalCode("currentTab"), 'binder');
  assert.equal(hWebReload.elMap.get('editCardModal').classList.contains('hidden'), false);
  assert.ok(hWebReload.toasts.some(t => t.m.includes('內建相機拍照')), 'Expected reload recovery hint toast');
}

// 6. Test Capacitor native Camera bridge + appRestoredResult + Photocard restore
{
  const camOptsSeen = [];
  let appRestoredCb = null;
  const capMock = {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
    Plugins: {
      Camera: {
        getPhoto: async (opts) => {
          camOptsSeen.push(opts);
          return { dataUrl: 'data:image/jpeg;base64,NATIVE_CAP_PHOTO' };
        },
      },
      App: {
        addListener: (evt, cb) => { if (evt === 'appRestoredResult') appRestoredCb = cb; },
      },
      StatusBar: { setStyle: async () => {}, setBackgroundColor: async () => {} },
    },
  };

  const hNat = createSandboxHarness({ capacitorMock: capMock });
  // Load photocard.js in same sandbox
  vm.runInContext(photocardJs, hNat.ctx, { filename: 'photocard.js' });
  hNat.evalCode("ChekiBootstrap.markDbReady(); ChekiNative.init();");

  // Native Cheki capture uses @capacitor/camera without triggering #cameraDirectInput!
  hNat.sandbox.triggerSystemCameraInput();
  await new Promise(r => setTimeout(r, 15));
  assert.equal(camOptsSeen.length, 1);
  assert.equal(camOptsSeen[0].source, 'CAMERA');
  assert.equal(camOptsSeen[0].resultType, 'dataUrl');
  assert.equal(camOptsSeen[0].width, 2048);
  assert.equal(camOptsSeen[0].saveToGallery, false);
  assert.equal(hNat.elMap.get('cameraDirectInput')._clicks || 0, 0, 'Native Android must use @capacitor/camera instead of #cameraDirectInput');
  assert.equal(hNat.compressedCalls[0]?.d, 'data:image/jpeg;base64,NATIVE_CAP_PHOTO');

  // Test Photocard session reload recovery + appRestoredResult
  assert.ok(typeof appRestoredCb === 'function', 'Expected App.addListener("appRestoredResult") bound');
  hNat.sandbox.PCApp.state.series = [{ id: 's1', name: 'TestSeries', groupName: 'G', ratio: '63x88', slots: [{ idx: 1, member: 'A', variant: '1' }] }];
  hNat.sandbox.PCApp.state.activeSeriesId = 's1';
  hNat.sandbox.savePendingCameraDraft('pc', { pcSeriesId: 's1', pcSlotIdx: 0, pcTargetSide: 'front' });
  const loadedScannerUrls = [];
  hNat.sandbox.PCApp.loadDataUrlToScanner = (d) => loadedScannerUrls.push(d);
  appRestoredCb({ pluginId: 'Camera', success: true, data: { dataUrl: 'data:image/jpeg;base64,PC_APP_RESTORED' } });
  assert.equal(hNat.sandbox.PCApp.state.mode, 'pc', 'Expected Photocard mode restored');
  assert.equal(hNat.elMap.get('pcScanModal').classList.contains('hidden'), false, 'Expected pcScanModal reopened');
  assert.deepEqual(loadedScannerUrls, ['data:image/jpeg;base64,PC_APP_RESTORED'], 'Expected appRestoredResult photo sent into PC scanner');
}

console.log('ALL_CAMERA_FIX_NODE_ASSERTIONS_PASSED');
