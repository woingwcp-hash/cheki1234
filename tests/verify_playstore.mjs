import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { repoDir, indexHtml, photocardJs, oshiShowcaseJs, loadChekiModuleScripts } from './_cheki_bundle.mjs';

const privacyHtml = fs.readFileSync(path.join(repoDir, 'privacy.html'), 'utf8');
const manifestJson = fs.readFileSync(path.join(repoDir, 'manifest.json'), 'utf8');
const swJs = fs.readFileSync(path.join(repoDir, 'sw.js'), 'utf8');
const i18nJs = fs.readFileSync(path.join(repoDir, 'js/cheki-i18n.js'), 'utf8');
const nativeBridgeJs = fs.readFileSync(path.join(repoDir, 'js/cheki-native-bridge.js'), 'utf8');
const moduleScripts = loadChekiModuleScripts();

// 1. Zero personal default strings across all web files
const webFiles = [
  { name: 'index.html', content: indexHtml },
  { name: 'privacy.html', content: privacyHtml },
  { name: 'manifest.json', content: manifestJson },
  { name: 'sw.js', content: swJs },
  { name: 'photocard.js', content: photocardJs },
  { name: 'oshi-showcase.js', content: oshiShowcaseJs },
  ...moduleScripts.map(m => ({ name: m.rel, content: m.code })),
];

const personalForbidden = [
  '6YGg6Jek44G+44KK44KT',
  '44G+44KK44KT',
  '6aaZ5riv44Gu44OI44Of44O8',
  '6aaZ5riv44GL44KJ56aP5bKh',
  '44OI44Of44O844Od44O844K6',
  '56aP5bKhIExpdmU=',
  'J1RPTU1ZJw==',
  'IlRPTU1ZIg==',
].map(b64 => Buffer.from(b64, 'base64').toString('utf8'));
for (const file of webFiles) {
  for (const term of personalForbidden) {
    assert.equal(
      file.content.includes(term),
      false,
      `Forbidden personal default string found in ${file.name}`
    );
  }
}

// 2. Zero INSTAX strings outside explicit non-affiliation legal disclaimers; confirm CHEKIPOCKET MEMORY & .chekipocket-back-ruled
for (const file of webFiles) {
  if (file.name === 'privacy.html' || file.name === './js/cheki-i18n.js') {
    const lines = file.content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (/INSTAX/i.test(lines[i])) {
        assert.ok(
          /FUJIFILM|富士フイルム|富士膠片|disclaimer|無任何關聯|提携|affiliated/i.test(lines[i]),
          `Unexpected INSTAX occurrence in ${file.name}:${i + 1}: ${lines[i]}`
        );
      }
    }
  } else {
    assert.equal(/INSTAX/i.test(file.content), false, `Forbidden trademark INSTAX found in ${file.name}`);
  }
}

const combinedMods = moduleScripts.map(m => m.code).join('\n');
assert.ok(combinedMods.includes('CHEKIPOCKET MEMORY'), 'Expected CHEKIPOCKET MEMORY plaque text in JS modules');
assert.ok(combinedMods.includes('.chekipocket-back-ruled'), 'Expected .chekipocket-back-ruled class in JS modules');
assert.ok(indexHtml.includes('chekipocket-back-ruled') || combinedMods.includes('chekipocket-back-ruled'), 'Expected chekipocket-back-ruled styles');

// 3. Load js/cheki-i18n.js in Node vm: test completeness, language switch, and getDefaultCurrency()
{
  const lsMap = new Map();
  const docElAttrs = new Map();
  const fakeNodes = [
    {
      dataset: { i18n: 'nav.desk' },
      attributes: { 'data-i18n': 'nav.desk' },
      getAttribute(k) { return this.attributes[k] ?? null; },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      classList: { toggle() {} },
      textContent: '',
    },
  ];
  const langBtns = ['zh-Hant', 'ja', 'en'].map(l => {
    const cls = new Set();
    return {
      dataset: { langSwitch: l },
      getAttribute(k) { return k === 'data-lang-switch' ? l : null; },
      classList: { toggle: (c, f) => (f ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) },
      _cls: cls,
    };
  });
  const topBadgeFake = { textContent: '中' };
  const sandbox = {
    console,
    navigator: { language: 'zh-TW' },
    localStorage: {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => lsMap.set(k, String(v)),
    },
    document: {
      title: '',
      documentElement: { lang: 'zh-Hant', setAttribute: (k, v) => docElAttrs.set(k, v) },
      querySelectorAll: (sel) => {
        if (sel.includes('data-i18n]')) return fakeNodes;
        if (sel.includes('data-lang-switch')) return langBtns;
        return [];
      },
      getElementById: (id) => (id === 'topLangBadge' ? topBadgeFake : null),
    },
    showChekiToast() {},
  };
  sandbox.window = sandbox;
  vm.runInNewContext(i18nJs, sandbox, { filename: 'js/cheki-i18n.js' });

  assert.ok(sandbox.ChekiI18n, 'window.ChekiI18n missing');
  const comp = sandbox.ChekiI18n.checkCompleteness();
  assert.ok(comp.baseCount >= 50, `Expected substantial i18n base dictionary, got ${comp.baseCount}`);
  assert.deepEqual(Array.from(comp.missing['zh-Hant']), [], 'Missing zh-Hant keys');
  assert.deepEqual(Array.from(comp.missing.ja), [], `Missing ja keys: ${comp.missing.ja.join(', ')}`);
  assert.deepEqual(Array.from(comp.missing.en), [], `Missing en keys: ${comp.missing.en.join(', ')}`);

  assert.equal(sandbox.ChekiI18n.getDefaultCurrency(), 'HKD');
  const zhDesk = sandbox.t('nav.desk');

  sandbox.ChekiI18n.setLang('ja', false);
  assert.equal(sandbox.ChekiI18n.getLang(), 'ja');
  assert.equal(topBadgeFake.textContent, '日');
  assert.equal(sandbox.ChekiI18n.getDefaultCurrency(), 'JPY');
  assert.notEqual(sandbox.t('nav.desk'), zhDesk);

  sandbox.ChekiI18n.setLang('en', false);
  assert.equal(sandbox.ChekiI18n.getLang(), 'en');
  assert.equal(topBadgeFake.textContent, 'EN');
  assert.equal(sandbox.ChekiI18n.getDefaultCurrency(), 'JPY');
  assert.equal(sandbox.t('nav.desk'), 'Desk');

  sandbox.ChekiI18n.setLang('zh-Hant', false);
  assert.equal(sandbox.ChekiI18n.getLang(), 'zh-Hant');
  assert.equal(sandbox.ChekiI18n.getDefaultCurrency(), 'HKD');
  assert.equal(sandbox.t('nav.desk'), zhDesk);
}

// 4. Load js/cheki-native-bridge.js in Node vm: test Web no-op + mocked Capacitor Android bridge
{
  const makeEl = (id, hidden = true) => {
    const cls = new Set(hidden ? ['hidden'] : []);
    return {
      id,
      classList: {
        add: (...c) => c.forEach(x => cls.add(x)),
        remove: (...c) => c.forEach(x => cls.delete(x)),
        contains: (c) => cls.has(c),
      },
    };
  };
  const webEls = new Map();
  const webSandbox = {
    console,
    Blob,
    FileReader: class { readAsDataURL() {} },
    document: { getElementById: (id) => webEls.get(id) || null, body: { dataset: {}, getAttribute: () => null } },
  };
  webSandbox.window = webSandbox;
  vm.runInNewContext(nativeBridgeJs, webSandbox, { filename: 'js/cheki-native-bridge.js' });
  assert.equal(webSandbox.ChekiNative.isNative(), false, 'Expected isNative() === false on Web');
  assert.equal(await webSandbox.ChekiNative.exportOrShareFile({ dataUrl: 'data:text/plain;base64,SGk=', filename: 'test.txt' }), false);
  assert.equal(webSandbox.ChekiMonetization.enabled, false, 'Expected ChekiMonetization.enabled === false');

  // Now mock Capacitor Android bridge
  const els = new Map([
    ['inspectModal', makeEl('inspectModal', false)],
    ['editCardModal', makeEl('editCardModal', false)],
    ['menuQuickCloudSyncBtn', makeEl('menuQuickCloudSyncBtn', false)],
    ['openGdriveSyncEntryBtn', makeEl('openGdriveSyncEntryBtn', false)],
    ['pcCloudSyncBtn', makeEl('pcCloudSyncBtn', false)],
  ]);
  const fsWrites = [];
  const shares = [];
  const switchedTabs = [];
  let backHandlerFn = null;

  const nativeSandbox = {
    console,
    currentTab: 'stats',
    Blob: class FakeBlob { constructor(parts) { this.parts = parts; } },
    FileReader: class {
      readAsDataURL() {
        this.result = 'data:application/json;base64,eyJvayI6dHJ1ZX0=';
        this.onloadend?.();
      }
    },
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        Filesystem: {
          writeFile: async (opts) => { fsWrites.push(opts); return { uri: `file:///cache/${opts.path}` }; },
        },
        Share: {
          share: async (opts) => { shares.push(opts); },
        },
        App: {
          addListener: (evt, fn) => { if (evt === 'backButton') backHandlerFn = fn; },
          exitApp: () => {},
        },
        StatusBar: {
          setStyle: async () => {},
          setBackgroundColor: async () => {},
        },
      },
    },
    document: {
      getElementById: (id) => els.get(id) || null,
      body: { dataset: {}, getAttribute: () => 'false' },
    },
    switchTab: (tab) => { switchedTabs.push(tab); },
    openCloudSyncModal: () => 'CLOUD_OPENED',
    showChekiToast() {},
    alert() {},
    t: (k) => k,
  };
  nativeSandbox.window = nativeSandbox;
  vm.runInNewContext(nativeBridgeJs, nativeSandbox, { filename: 'js/cheki-native-bridge.js' });
  nativeSandbox.ChekiNative.init();

  assert.equal(nativeSandbox.ChekiNative.isNativeAndroid(), true);
  assert.equal(nativeSandbox.ChekiMonetization.enabled, false);
  assert.ok(typeof backHandlerFn === 'function', 'Expected hardware backButton listener registration');

  // Test exportOrShareFile via Filesystem.writeFile + Share.share
  const sharedOk = await nativeSandbox.ChekiNative.exportOrShareFile({
    dataUrl: 'data:application/json;base64,eyJvayI6dHJ1ZX0=',
    filename: 'cheki/backup:1.json',
    title: 'Backup',
  });
  assert.equal(sharedOk, true, 'Expected native exportOrShareFile to succeed');
  assert.equal(fsWrites.length, 1);
  assert.equal(fsWrites[0].directory, 'CACHE');
  assert.equal(fsWrites[0].path, 'cheki_backup_1.json');
  assert.equal(shares.length, 1);
  assert.equal(shares[0].files[0], 'file:///cache/cheki_backup_1.json');

  // Test layered hardware back-button dismissal (editCardModal closes before inspectModal, both before tab switch)
  assert.equal(nativeSandbox.ChekiNative.handleHardwareBack(), true);
  assert.equal(els.get('editCardModal').classList.contains('hidden'), true, 'Topmost editCardModal should close first');
  assert.equal(els.get('inspectModal').classList.contains('hidden'), false, 'Lower inspectModal should still be open');
  assert.equal(switchedTabs.length, 0);

  assert.equal(nativeSandbox.ChekiNative.handleHardwareBack(), true);
  assert.equal(els.get('inspectModal').classList.contains('hidden'), true, 'inspectModal should close second');
  assert.equal(switchedTabs.length, 0);

  assert.equal(nativeSandbox.ChekiNative.handleHardwareBack(), true);
  assert.deepEqual(switchedTabs, ['desk'], 'Non-desk tab should return to desk when all modals are closed');

  // Test Drive feature gates on native Android
  assert.equal(nativeSandbox.document.body.dataset.nativeAndroid, '1');
  assert.equal(els.get('menuQuickCloudSyncBtn').classList.contains('hidden'), true);
  assert.equal(els.get('openGdriveSyncEntryBtn').classList.contains('hidden'), true);
  assert.equal(els.get('pcCloudSyncBtn').classList.contains('hidden'), true);
  assert.equal(nativeSandbox.openCloudSyncModal(), undefined, 'openCloudSyncModal must be gated on native Android');
}

// 5. Verify privacy.html compliance & trilingual sections
assert.ok(privacyHtml.includes('support@chekipocket.app'), 'privacy.html missing support email');
assert.ok(privacyHtml.includes('com.chekipocket.app'), 'privacy.html missing package ID');
assert.ok(/FUJIFILM/i.test(privacyHtml) && /INSTAX/i.test(privacyHtml), 'privacy.html missing FUJIFILM/INSTAX disclaimer');
for (const langTag of ['zh-Hant', 'ja', 'en']) {
  assert.ok(privacyHtml.includes(langTag), `privacy.html missing language ${langTag}`);
}

// 6. Verify AndroidManifest.xml permissions & features
const androidManifest = fs.readFileSync(path.join(repoDir, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
assert.ok(androidManifest.includes('android.permission.CAMERA'), 'AndroidManifest.xml missing CAMERA');
assert.ok(androidManifest.includes('android.permission.ACCESS_COARSE_LOCATION'), 'AndroidManifest.xml missing ACCESS_COARSE_LOCATION');
assert.ok(androidManifest.includes('android.permission.ACCESS_FINE_LOCATION'), 'AndroidManifest.xml missing ACCESS_FINE_LOCATION');
assert.ok(androidManifest.includes('android:required="false"'), 'AndroidManifest.xml missing optional hardware uses-feature');
assert.equal(androidManifest.includes('ACCESS_BACKGROUND_LOCATION'), false, 'AndroidManifest.xml must NEVER request ACCESS_BACKGROUND_LOCATION');

// 7. Verify android/app/build.gradle settings
const buildGradle = fs.readFileSync(path.join(repoDir, 'android/app/build.gradle'), 'utf8');
assert.ok(buildGradle.includes('applicationId "com.chekipocket.app"'), 'build.gradle applicationId mismatch');
assert.ok(/versionCode\s+([2-9]\d*|\d{2,})/.test(buildGradle) && buildGradle.includes('versionCode 2'), 'build.gradle missing versionCode 2');
assert.ok(buildGradle.includes('versionName "1.0.1"'), 'build.gradle missing versionName "1.0.1"');
assert.ok(buildGradle.includes('minifyEnabled true'), 'build.gradle must enable release minification');

// 8. Verify .gitignore excludes secrets, keystores, deps, and binaries
const gitignore = fs.readFileSync(path.join(repoDir, '.gitignore'), 'utf8');
for (const pat of ['node_modules/', 'dist/', '*.keystore', '*.jks', 'keystore.properties', 'android/app/build/', '*.aab', '*.apk']) {
  assert.ok(gitignore.includes(pat), `.gitignore missing critical rule: ${pat}`);
}

// 9. Verify Play Store PNG dimensions & opaque RGB color-type (type 2)
function parsePngIhdr(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(buf.subarray(0, 8).equals(sig), true, `Invalid PNG header: ${filePath}`);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25]; // 2 = truecolor RGB (no alpha), 6 = RGBA
  return { width, height, bitDepth, colorType };
}

const iconMeta = parsePngIhdr(path.join(repoDir, 'store-assets/icon-512.png'));
assert.deepEqual({ width: iconMeta.width, height: iconMeta.height, colorType: iconMeta.colorType }, { width: 512, height: 512, colorType: 2 }, 'store-assets/icon-512.png must be 512x512 opaque RGB PNG');

for (const fg of ['feature-graphic-zh.png', 'feature-graphic-ja.png', 'feature-graphic-en.png']) {
  const meta = parsePngIhdr(path.join(repoDir, 'store-assets', fg));
  assert.deepEqual({ width: meta.width, height: meta.height, colorType: meta.colorType }, { width: 1024, height: 500, colorType: 2 }, `store-assets/${fg} must be 1024x500 opaque RGB PNG`);
}

console.log('ALL_PLAYSTORE_NODE_ASSERTIONS_PASSED');
