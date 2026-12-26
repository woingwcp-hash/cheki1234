import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { repoDir } from './_cheki_bundle.mjs';

const coreJs = fs.readFileSync(path.join(repoDir, 'js/cheki-core.js'), 'utf8');
const uiProJs = fs.readFileSync(path.join(repoDir, 'js/cheki-ui-pro.js'), 'utf8');
const statsBatchJs = fs.readFileSync(path.join(repoDir, 'js/cheki-stats-batch.js'), 'utf8');
const cheerTagsJs = fs.readFileSync(path.join(repoDir, 'js/cheki-cheer-tags.js'), 'utf8');
const syncLedgerJs = fs.readFileSync(path.join(repoDir, 'js/cheki-sync-ledger.js'), 'utf8');
const remasterJs = fs.readFileSync(path.join(repoDir, 'js/cheki-remaster-poster.js'), 'utf8');
const swJs = fs.readFileSync(path.join(repoDir, 'sw.js'), 'utf8');

function extractSlice(code, startMarker, endMarker) {
  const s = code.indexOf(startMarker);
  assert.ok(s !== -1, `Missing start marker: ${startMarker}`);
  const e = code.indexOf(endMarker, s);
  assert.ok(e !== -1, `Missing end marker: ${endMarker}`);
  return code.slice(s, e);
}

// --- 1. Static Contract Checks ---
assert.match(coreJs, /const DB_VERSION = 2;/, 'Expected DB_VERSION = 2');
assert.ok(coreJs.includes("d.createObjectStore('cardImages', { keyPath: 'id' })"), 'Expected cardImages store');
assert.ok(coreJs.includes("d.createObjectStore('cardThumbs', { keyPath: 'id' })"), 'Expected cardThumbs store');
assert.match(swJs, /const CACHE_NAME = 'chekipocket-offline-v([6-9]|\d{2,})';/, 'Expected sw.js CACHE_NAME >= v6');

// Ensure all 3 exportAllData definitions use getCardFullImage with bypassLru
const coreExport = extractSlice(coreJs, 'async function exportAllData() {', 'function importAllData(');
assert.ok(coreExport.includes('window.getCardFullImage(c, { bypassLru: true })'), 'Core exportAllData must use getCardFullImage bypassLru');
const uiProExport = extractSlice(uiProJs, 'window.exportAllData = function() {', '// 👆 3. 大圖檢視');
assert.ok(uiProExport.includes('window.getCardFullImage(c, { bypassLru: true })'), 'UI Pro exportAllData must use getCardFullImage bypassLru');
const ledgerExport = extractSlice(syncLedgerJs, 'const blobParts = [\'{"cards":[\'];', 'const fname = `ChekiPocket_Backup_');
assert.ok(ledgerExport.includes('window.getCardFullImage(c, { bypassLru: true })'), 'Final ledger exportAllData must use getCardFullImage bypassLru');

// Ensure Google Drive backup/restore use cloudImageSig and getCardFullImage
assert.ok(syncLedgerJs.includes('c.cloudImageSig || (c.image ? getCloudCardImageSig(c.image) : \'\')'), 'Drive backup must use cloudImageSig');
assert.ok(syncLedgerJs.includes('window.getCardFullImage(task.card, { bypassLru: true })'), 'Drive upload must fetch full image on demand');
assert.ok(syncLedgerJs.includes('window.deleteCardsBatchFromDB(orphanIds, { strict: true })'), 'Drive mirror delete must batch delete');

// Ensure unified getCardDisplaySrc across major views
assert.ok(statsBatchJs.includes('window.getCardDisplaySrc(card)'), 'createBinderCardSlotNode must use getCardDisplaySrc');
assert.ok(coreJs.includes('window.getCardDisplaySrc(coverCard)'), 'renderAlbums must use getCardDisplaySrc');
assert.ok(cheerTagsJs.includes('window.getCardDisplaySrc(c)'), 'renderBatchTagCardsGrid must use getCardDisplaySrc');
assert.ok(remasterJs.includes('window.getCardDisplaySrc(c)'), 'remaster pickers must use getCardDisplaySrc');
assert.ok(remasterJs.includes('window.getCardFullImage(c, { bypassLru: true })'), 'poster generator must use getCardFullImage');

// Ensure renderDesk is no longer redundantly wrapped in runWithThumbnailProxy
const proxyListLine = uiProJs.match(/\[('renderBinder'[^\]]+)\]\.forEach/);
assert.ok(proxyListLine && !proxyListLine[1].includes('renderDesk'), 'renderDesk must not be in runWithThumbnailProxy list');

// --- 2. In-Memory Mock IndexedDB (supports v1 -> v2 upgrade & tx abort simulation) ---
function createMockIndexedDB(initialVersion = 1, seed = {}) {
  const stores = new Map();
  let currentVersion = initialVersion;
  let forceAbortStores = null;
  const txLog = [];

  for (const [name, rows] of Object.entries(seed)) {
    const m = new Map();
    rows.forEach(([k, v]) => m.set(k, structuredClone(v)));
    stores.set(name, m);
  }

  function makeDbObj() {
    const keyPaths = { cards: 'id', meta: 'key', cardImages: 'id', cardThumbs: 'id' };
    return {
      objectStoreNames: {
        contains: (name) => stores.has(name),
        get length() { return stores.size; }
      },
      createObjectStore: (name, opts) => {
        if (!stores.has(name)) stores.set(name, new Map());
        keyPaths[name] = opts?.keyPath || 'id';
        return {};
      },
      close: () => {},
      transaction: (storeNames, mode) => {
        const names = Array.isArray(storeNames) ? storeNames : [storeNames];
        txLog.push({ stores: [...names], mode, ops: [] });
        const logEntry = txLog[txLog.length - 1];
        const snapshot = new Map();
        if (mode === 'readwrite') {
          names.forEach(n => {
            const copy = new Map();
            const src = stores.get(n);
            if (!src) throw new Error(`Missing store: ${n}`);
            src.forEach((v, k) => copy.set(k, structuredClone(v)));
            snapshot.set(n, copy);
          });
        }
        const tx = {
          error: null,
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore: (n) => {
            const m = stores.get(n);
            if (!m) throw new Error(`Unknown store: ${n}`);
            const kp = keyPaths[n] || 'id';
            return {
              get: (key) => {
                const req = { result: undefined, onsuccess: null, onerror: null };
                queueMicrotask(() => {
                  req.result = m.has(key) ? structuredClone(m.get(key)) : undefined;
                  req.onsuccess && req.onsuccess({ target: req });
                });
                return req;
              },
              getAll: () => {
                const req = { result: undefined, onsuccess: null, onerror: null };
                queueMicrotask(() => {
                  req.result = [...m.values()].map(v => structuredClone(v));
                  req.onsuccess && req.onsuccess({ target: req });
                });
                return req;
              },
              put: (val) => {
                logEntry.ops.push({ op: 'put', store: n, key: val[kp] });
                m.set(val[kp], structuredClone(val));
                const req = { result: val[kp], onsuccess: null, onerror: null };
                queueMicrotask(() => req.onsuccess && req.onsuccess({ target: req }));
                return req;
              },
              delete: (key) => {
                logEntry.ops.push({ op: 'delete', store: n, key });
                m.delete(key);
                const req = { result: undefined, onsuccess: null, onerror: null };
                queueMicrotask(() => req.onsuccess && req.onsuccess({ target: req }));
                return req;
              }
            };
          }
        };

        setTimeout(() => {
          const shouldAbort = forceAbortStores && names.some(n => forceAbortStores.has(n));
          if (shouldAbort && mode === 'readwrite') {
            // Rollback snapshot
            snapshot.forEach((copy, n) => stores.set(n, copy));
            tx.error = Object.assign(new Error('Simulated QuotaExceededError'), { name: 'QuotaExceededError' });
            tx.onabort && tx.onabort({ target: tx });
          } else {
            tx.oncomplete && tx.oncomplete({ target: tx });
          }
        }, 2);
        return tx;
      }
    };
  }

  return {
    stores,
    txLog,
    setForceAbortStores: (arr) => { forceAbortStores = arr ? new Set(arr) : null; },
    getVersion: () => currentVersion,
    open: (_name, version) => {
      const req = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => {
        const dbObj = makeDbObj();
        if (version > currentVersion) {
          currentVersion = version;
          req.onupgradeneeded && req.onupgradeneeded({ target: { result: dbObj } });
        }
        req.result = dbObj;
        req.onsuccess && req.onsuccess({ target: req });
      });
      return req;
    }
  };
}

const makeBigJpeg = (seed) => `data:image/jpeg;base64,${String(seed).padStart(4, '0')}${'A'.repeat(36000)}${String(seed).padStart(6, 'x')}`;
const smallImg = 'data:image/jpeg;base64,SMALLIMG';

const legacyCardsSeed = [];
for (let i = 1; i <= 25; i++) {
  legacyCardsSeed.push([i, {
    id: i,
    createdAt: 1000 + i,
    member: i % 2 === 0 ? 'MemberA' : 'MemberB',
    date: '2026-12-01',
    albums: ['預設相簿', '舊相簿'],
    album: '預設相簿',
    image: makeBigJpeg(i),
    ...(i === 1 ? { baseImage: makeBigJpeg(9001) } : {})
  }]);
}
legacyCardsSeed.push([26, {
  id: 26,
  createdAt: 2000,
  member: 'SmallCard',
  date: '2026-12-02',
  albums: ['預設相簿'],
  album: '預設相簿',
  image: smallImg
}]);

const legacyThumbsSeed = {};
const legacyThumbSigsSeed = {};
for (let i = 1; i <= 5; i++) {
  const img = legacyCardsSeed[i - 1][1].image;
  legacyThumbsSeed[i] = `data:image/jpeg;base64,THUMB_${i}`;
  legacyThumbSigsSeed[i] = `${img.length}_${img.slice(-48)}`;
}

const mockIdb = createMockIndexedDB(1, {
  cards: legacyCardsSeed,
  meta: [
    ['albums', { key: 'albums', value: ['預設相簿', '舊相簿'] }],
    ['chekiThumbsMap', { key: 'chekiThumbsMap', value: legacyThumbsSeed }],
    ['chekiThumbSigMap', { key: 'chekiThumbSigMap', value: legacyThumbSigsSeed }]
  ]
});

const revokedBlobs = [];
const storageCoreSlice = extractSlice(coreJs, 'const EXTERNAL_IMAGE_MIN_CHARS = 32000;', 'function saveAlbumsToDB(');
const albumOpsSlice = extractSlice(coreJs, 'async function renameAlbum(', '// --- 批次勾選現有 Cheki');
const batchAlbumSaveSlice = extractSlice(coreJs, 'async function saveBatchAlbumSelection(', '// --- 單張卡片快速調動相簿');
const thumbSlice = extractSlice(uiProJs, 'const chekiThumbBlobMap = {};', '// 📦 關鍵修復：分段串流備份引擎');
const cloudSigFn = extractSlice(syncLedgerJs, 'function getCloudCardImageSig(imgStr)', '// 將 Base64 DataURL 轉為原生二進制 Blob');
const batchTagSlice = extractSlice(cheerTagsJs, 'async function saveBatchTagOldChekis()', '// 額外快取機制：');
const delTagSlice = extractSlice(cheerTagsJs, 'function deleteCustomChekiTag(tagId)', '// --- ⚡ 批次為舊 Cheki');

const ctxObj = {
  console,
  setTimeout,
  clearTimeout,
  Promise,
  Map,
  Set,
  Math,
  Date,
  Number,
  String,
  Boolean,
  Object,
  Array,
  JSON,
  Error,
  Blob,
  Uint8Array,
  atob: (b64) => Buffer.from(b64, 'base64').toString('binary'),
  URL: {
    createObjectURL: () => `blob:mock/${Math.random().toString(36).slice(2)}`,
    revokeObjectURL: (u) => revokedBlobs.push(u)
  },
  indexedDB: mockIdb,
  DB_NAME: 'ChekiPocketDB',
  DB_VERSION: 2,
  db: null,
  _mainDbOpenPromise: null,
  cards: [],
  albums: ['預設相簿', '舊相簿'],
  customChekiTags: [{ id: 't_custom', label: '自訂', group: 'extra' }],
  editingChekiTags: new Set(),
  selectedTagFilter: 'ALL',
  selectedAlbumFilter: 'ALL',
  currentTab: 'albums',
  batchTargetAlbum: '舊相簿',
  batchSelectedCardIds: new Set([1, 2, 3]),
  batchTagCurrentId: 't_custom',
  batchTagSelectedCardIds: new Set([4, 5]),
  chekiThumbMap: {},
  thumbGenQueueRunning: false,
  deskBgConfig: {},
  reportIndexedDBError: () => {},
  createNeutralFilterConfig: () => ({ sharpen: 0, deglare: 0, brightness: 100, contrast: 100 }),
  getCardAlbums: (c) => Array.isArray(c.albums) ? c.albums : [c.album || '預設相簿'],
  setCardAlbums: (c, a) => { c.albums = a; c.album = a[0] || '預設相簿'; },
  getAllChekiTagOptions: () => [{ id: 't_custom', label: '自訂', group: 'extra' }],
  applyDeskBgVisuals: () => {},
  updateHeaderStats: () => {},
  renderCurrentTab: () => {},
  saveAlbumsToDB: async () => true,
  saveCustomTagsToDB: () => {},
  renderEditChekiTagPills: () => {},
  closeBatchAlbumPicker: () => {},
  closeBatchTagOldChekisModal: () => {},
  selectBatchTagTarget: () => {},
  getDeskPlaceholderSvg: () => 'data:image/svg+xml;utf8,PLACEHOLDER',
  prompt: () => '新相簿',
  confirm: () => true,
  alert: () => {},
  document: { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null }
};
ctxObj.window = ctxObj;
ctxObj.globalThis = ctxObj;
// Avoid background timer spinning forever during test exit
const ctx = vm.createContext(ctxObj);
vm.runInContext([
  cloudSigFn,
  storageCoreSlice,
  thumbSlice,
  albumOpsSlice,
  batchAlbumSaveSlice,
  batchTagSlice,
  delTagSlice
].join('\n\n'), ctx);

// Prevent thumb generator from running infinite loop in unit harness
ctx.scheduleBackgroundThumbnailGeneration = () => {};

// --- Test 1: DB upgrade v1 -> v2 creates cardImages and cardThumbs ---
await ctx.ensureMainDBReady();
assert.equal(mockIdb.getVersion(), 2, 'DB must upgrade to version 2');
assert.ok(ctx.hasCardImagesStore(), 'cardImages store must exist');
assert.ok(ctx.hasCardThumbsStore(), 'cardThumbs store must exist');

// --- Test 2: splitCardForStorage signatures match legacy & Google Drive signatures ---
const bigCardSample = { id: 999, image: makeBigJpeg(77), baseImage: makeBigJpeg(88) };
const splitRes = ctx.splitCardForStorage(bigCardSample);
assert.equal(splitRes.externalized, true);
assert.equal(splitRes.slimCard.image, '');
assert.equal(splitRes.slimCard.hasExternalImage, true);
assert.equal(splitRes.slimCard.hasBaseImage, true);
assert.ok(splitRes.slimCard.redundantBytes > 20000);
assert.equal(splitRes.slimCard.imageSig, `${bigCardSample.image.length}_${bigCardSample.image.slice(-48)}`);
assert.equal(splitRes.slimCard.cloudImageSig, ctx.getCloudCardImageSig(bigCardSample.image), 'cloudImageSig must match getCloudCardImageSig exactly');
assert.equal(splitRes.imageRecord.image, bigCardSample.image);
assert.equal(splitRes.imageRecord.baseImage, bigCardSample.baseImage);

const smallSplit = ctx.splitCardForStorage({ id: 998, image: smallImg });
assert.equal(smallSplit.externalized, false, 'Small images < 32KB must remain inline');

// --- Test 3: loadDataFromDB loads v1 cards & migrates legacy chekiThumbsMap -> cardThumbs ---
const loaded = await ctx.loadDataFromDB();
assert.equal(loaded, true);
assert.equal(ctx.cards.length, 26);
await new Promise(r => setTimeout(r, 40)); // allow legacy thumbs migration tx to finish
assert.equal(mockIdb.stores.get('cardThumbs').size, 5, 'Legacy chekiThumbsMap should migrate 5 entries to cardThumbs');
assert.equal(mockIdb.stores.get('meta').has('chekiThumbsMap'), false, 'Legacy chekiThumbsMap should be removed after migration');
assert.equal(mockIdb.stores.get('meta').has('chekiThumbSigMap'), false, 'Legacy chekiThumbSigMap should be removed after migration');

// --- Test 4: Atomic migration aborts cleanly without losing inline images ---
mockIdb.setForceAbortStores(['cardImages']);
const abortedRes = await ctx.runLegacyV1CardMigrationNow();
assert.equal(abortedRes.aborted, true, 'Migration must report aborted when tx aborts');
assert.ok(ctx.cards.find(c => c.id === 1).image.length > 32000, 'In-memory card image must remain intact on abort');
assert.equal(mockIdb.stores.get('cards').get(1).image.length > 32000, true, 'DB card image must remain intact on rollback');
mockIdb.setForceAbortStores(null);

// --- Test 5: Successful atomic migration slims 25 large cards & keeps small card inline ---
const migRes = await ctx.runLegacyV1CardMigrationNow();
assert.equal(migRes.aborted, false);
assert.equal(migRes.migrated, 25, 'All 25 large cards should migrate');
assert.equal(mockIdb.stores.get('cardImages').size, 25, 'cardImages must hold 25 full-res records');
for (let i = 1; i <= 25; i++) {
  const memCard = ctx.cards.find(c => c.id === i);
  const dbCard = mockIdb.stores.get('cards').get(i);
  assert.equal(memCard.image, '', `Card ${i} in RAM must be slimmed`);
  assert.equal(memCard.hasExternalImage, true);
  assert.equal(dbCard.image, '', `Card ${i} in DB must be slimmed`);
  assert.ok(mockIdb.stores.get('cardImages').get(i).image.startsWith('data:image/jpeg;base64,'));
}
assert.equal(ctx.cards.find(c => c.id === 26).image, smallImg, 'Small card must stay inline');
assert.ok(mockIdb.stores.get('cardImages').get(1).baseImage, 'Card 1 baseImage must move into cardImages');
assert.equal(ctx.cards.find(c => c.id === 1).hasBaseImage, true);

// --- Test 6: getCardDisplaySrc returns blob: URL for migrated card with cached thumb ---
const card1 = ctx.cards.find(c => c.id === 1);
const display1 = ctx.getCardDisplaySrc(card1);
assert.ok(display1.startsWith('blob:mock/'), `Expected blob: URL for migrated card 1, got ${display1}`);
const card10 = ctx.cards.find(c => c.id === 10);
assert.equal(ctx.getCardDisplaySrc(card10), 'data:image/svg+xml;utf8,PLACEHOLDER', 'Missing thumb must return placeholder');

// --- Test 7: Metadata-only saveCardToDB & saveCardsBatchToDB must NOT touch cardImages ---
const beforeTxLen = mockIdb.txLog.length;
const origCard1Img = mockIdb.stores.get('cardImages').get(1).image;
card1.note = 'Updated note';
await ctx.saveCardToDB(card1);
const lastSaveTx = mockIdb.txLog[mockIdb.txLog.length - 1];
assert.deepEqual(lastSaveTx.stores, ['cards'], 'Metadata-only saveCardToDB must touch only cards store');
assert.equal(mockIdb.stores.get('cardImages').get(1).image, origCard1Img, 'cardImages must remain intact after metadata save');

ctx.saveCardsBatchToDB = ctx.saveCardsBatchSplitCore;
await ctx.saveCardsBatchToDB([card1, ctx.cards.find(c => c.id === 2)]);
assert.deepEqual(mockIdb.txLog[mockIdb.txLog.length - 1].stores, ['cards'], 'Metadata-only batch save must touch only cards store');
assert.ok(mockIdb.txLog.length > beforeTxLen);

// --- Test 8: Bounded LRU caps at <= 12 and bypassLru does not pollute LRU ---
ctx.evictFullImageLru();
assert.equal(ctx.getFullImageLruSize(), 0);
for (let i = 1; i <= 20; i++) {
  const full = await ctx.getCardFullImage(i);
  assert.ok(full.length > 32000);
}
assert.equal(ctx.getFullImageLruSize(), 12, 'LRU cache must be capped at 12');
ctx.evictFullImageLru();
await ctx.getCardFullImage(15, { bypassLru: true });
assert.equal(ctx.getFullImageLruSize(), 0, 'bypassLru must not populate LRU cache');

// --- Test 9: cleanExternalCardImageRedundancies strips baseImage while preserving main image ---
const cleanedCnt = await ctx.cleanExternalCardImageRedundancies([card1], { strict: true });
assert.equal(cleanedCnt, 1);
assert.equal(mockIdb.stores.get('cardImages').get(1).image, origCard1Img, 'Main image must be preserved after cleaning redundancy');
assert.equal(mockIdb.stores.get('cardImages').get(1).baseImage, undefined, 'baseImage must be stripped from cardImages');
assert.equal(card1.hasBaseImage, false);
assert.equal(card1.redundantBytes, 0);

// --- Test 10: deleteCardFromDB & deleteCardsBatchFromDB clean all 3 stores + revoke blob + evict LRU ---
await ctx.getCardFullImage(1);
assert.equal(ctx.getFullImageLruSize(), 1);
await ctx.deleteCardFromDB(1);
assert.equal(mockIdb.stores.get('cards').has(1), false);
assert.equal(mockIdb.stores.get('cardImages').has(1), false);
assert.equal(mockIdb.stores.get('cardThumbs').has(1), false);
assert.equal(ctx.getFullImageLruSize(), 0);
assert.ok(revokedBlobs.length >= 1, 'Blob URL must be revoked on delete');

await ctx.deleteCardsBatchFromDB([2, 3]);
assert.equal(mockIdb.stores.get('cards').has(2), false);
assert.equal(mockIdb.stores.get('cardImages').has(3), false);
assert.equal(mockIdb.stores.get('cardThumbs').has(3), false);

// --- Test 11: renameAlbum, deleteAlbum, saveBatchAlbumSelection, saveBatchTagOldChekis, deleteCustomChekiTag batch into 1 call each ---
let batchCalls = 0;
let singleCalls = 0;
ctx.saveCardsBatchToDB = async (list) => { batchCalls++; assert.ok(list.length > 0); return true; };
ctx.saveCardToDB = async () => { singleCalls++; return true; };

await ctx.renameAlbum('舊相簿');
assert.equal(batchCalls, 1, 'renameAlbum must perform 1 batch write');
assert.equal(singleCalls, 0, 'renameAlbum must not loop saveCardToDB');

batchCalls = 0;
await ctx.deleteAlbum('新相簿');
assert.equal(batchCalls, 1, 'deleteAlbum must perform 1 batch write');
assert.equal(singleCalls, 0);

batchCalls = 0;
ctx.batchTargetAlbum = '預設相簿';
ctx.batchSelectedCardIds = new Set([4]); // removes many cards from 預設相簿
await ctx.saveBatchAlbumSelection();
assert.equal(batchCalls, 1, 'saveBatchAlbumSelection must perform 1 batch write');
assert.equal(singleCalls, 0);

batchCalls = 0;
ctx.batchTagCurrentId = 't_custom';
ctx.batchTagSelectedCardIds = new Set([4, 5, 6]);
await ctx.saveBatchTagOldChekis();
assert.equal(batchCalls, 1, 'saveBatchTagOldChekis must perform 1 batch write');
assert.equal(singleCalls, 0);

batchCalls = 0;
ctx.deleteCustomChekiTag('t_custom');
assert.equal(batchCalls, 1, 'deleteCustomChekiTag must perform 1 batch write');
assert.equal(singleCalls, 0);

// --- Test 12: Per-card cardThumbs dirty flush writes ONLY dirty IDs (no monolithic meta rewrite) ---
const txBeforeThumb = mockIdb.txLog.length;
vm.runInContext(`
  chekiThumbMap[10] = 'data:image/jpeg;base64,NEW_THUMB_10';
  chekiThumbSigMap[10] = 'sig_10';
  dirtyThumbCardIds.add(10);
  saveThumbsToDBDebounced(10);
`, ctx);
await new Promise(r => setTimeout(r, 40));
const thumbTxs = mockIdb.txLog.slice(txBeforeThumb);
assert.equal(thumbTxs.length, 1, 'Expected exactly 1 cardThumbs tx');
assert.deepEqual(thumbTxs[0].stores, ['cardThumbs'], 'Thumb write must target cardThumbs, not meta');
assert.deepEqual(thumbTxs[0].ops, [{ op: 'put', store: 'cardThumbs', key: 10 }], 'Only dirty card ID 10 should be written');

console.log('ALL_STORAGE_V2_NODE_ASSERTIONS_PASSED');
process.exit(0);
