import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

import { combinedChekiSource as indexHtml, photocardJs } from './_cheki_bundle.mjs';

function extractFunctionSource(source, marker) {
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `Marker not found: ${marker}`);
  const braceStart = source.indexOf('{', start);
  assert.notEqual(braceStart, -1, `Opening brace not found for: ${marker}`);

  let depth = 0;
  let i = braceStart;
  const tplExprDepths = [];
  let inSingle = false;
  let inDouble = false;
  let inRegex = false;
  let inRegexClass = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;
  let lastSigChar = '{';

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      i++;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 2;
        continue;
      }
      i++;
      continue;
    }
    if (inSingle) {
      if (!escaped && ch === '\\') escaped = true;
      else if (!escaped && ch === "'") { inSingle = false; lastSigChar = "'"; }
      else escaped = false;
      i++;
      continue;
    }
    if (inDouble) {
      if (!escaped && ch === '\\') escaped = true;
      else if (!escaped && ch === '"') { inDouble = false; lastSigChar = '"'; }
      else escaped = false;
      i++;
      continue;
    }
    if (inRegex) {
      if (!escaped && ch === '\\') { escaped = true; }
      else if (!escaped && ch === '[') { inRegexClass = true; escaped = false; }
      else if (!escaped && ch === ']') { inRegexClass = false; escaped = false; }
      else if (!escaped && !inRegexClass && ch === '/') { inRegex = false; lastSigChar = '/'; }
      else { escaped = false; }
      i++;
      continue;
    }

    const inTemplateText = tplExprDepths.length > 0 && tplExprDepths[tplExprDepths.length - 1] === -1;
    if (inTemplateText) {
      if (!escaped && ch === '\\') {
        escaped = true;
        i++;
        continue;
      }
      if (!escaped && ch === '`') {
        tplExprDepths.pop();
        lastSigChar = '`';
        i++;
        continue;
      }
      if (!escaped && ch === '$' && next === '{') {
        tplExprDepths.push(depth + 1);
        depth++;
        lastSigChar = '{';
        i += 2;
        continue;
      }
      escaped = false;
      i++;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 2;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 2;
      continue;
    }
    if (ch === '/' && '(=,[!:;?{}+-*&|~^%<>'.includes(lastSigChar)) {
      inRegex = true;
      inRegexClass = false;
      escaped = false;
      i++;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      escaped = false;
      i++;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      escaped = false;
      i++;
      continue;
    }
    if (ch === '`') {
      tplExprDepths.push(-1);
      i++;
      continue;
    }

    if (!/\s/.test(ch)) lastSigChar = ch;

    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      if (tplExprDepths.length > 0 && depth === tplExprDepths[tplExprDepths.length - 1]) {
        tplExprDepths.pop();
        depth--;
        i++;
        continue;
      }
      depth--;
      if (depth === 0) {
        let end = i + 1;
        while (end < source.length && (source[end] === ';' || source[end] === ' ')) end++;
        return source.slice(start, end);
      }
    }
    i++;
  }
  throw new Error(`Unclosed brace for marker: ${marker}`);
}

function decodeHtmlAttr(attr) {
  return attr
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function createMockElement(tag = 'DIV', id = '') {
  const classes = new Set();
  const children = [];
  const attrs = {};
  const el = {
    tagName: String(tag).toUpperCase(),
    id,
    _innerHTML: '',
    textContent: '',
    value: '',
    style: {},
    dataset: {},
    children,
    classList: {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle: (c, force) => {
        if (force === true) classes.add(c);
        else if (force === false) classes.delete(c);
        else if (classes.has(c)) classes.delete(c);
        else classes.add(c);
      },
      contains: (c) => classes.has(c),
    },
    set className(v) {
      classes.clear();
      String(v || '').split(/\s+/).filter(Boolean).forEach(x => classes.add(x));
    },
    get className() {
      return [...classes].join(' ');
    },
    set innerHTML(v) {
      this._innerHTML = String(v ?? '');
      if (this._innerHTML === '') children.length = 0;
    },
    get innerHTML() {
      return this._innerHTML;
    },
    getBoundingClientRect() {
      return { width: 360, height: 480, top: 0, left: 0 };
    },
    appendChild(child) {
      children.push(child);
      return child;
    },
    prepend(child) {
      children.unshift(child);
      return child;
    },
    insertAdjacentHTML(_pos, html) {
      this._innerHTML += String(html ?? '');
    },
    insertAdjacentElement(_pos, node) {
      children.push(node);
      return node;
    },
    get firstElementChild() {
      return children[0] || null;
    },
    setAttribute(name, val) {
      attrs[name] = String(val);
    },
    getAttribute(name) {
      return attrs[name] ?? null;
    },
    closest() {
      return createMockElement('DIV');
    },
    querySelectorAll() {
      return [];
    },
    querySelector(sel) {
      return sel === '.desk-card-img' ? {} : null;
    },
  };
  return el;
}

// ---------------------------------------------------------------------------
// 1. Test escHtml, escJsStr, escJsAttr round-trip + XSS prevention
// ---------------------------------------------------------------------------
const escHtmlSrc = extractFunctionSource(indexHtml, 'function escHtml(str)');
const escJsStrSrc = extractFunctionSource(indexHtml, 'function escJsStr(str)');
const escJsAttrSrc = extractFunctionSource(indexHtml, 'function escJsAttr(str)');
const escLedgerHtmlSrc = extractFunctionSource(indexHtml, 'function escLedgerHtml(str)');

const helperCtx = vm.createContext({});
vm.runInContext(`${escHtmlSrc}\n${escJsStrSrc}\n${escJsAttrSrc}`, helperCtx);

const payloads = [
  `O'Brien "愛妳" <3 <img src=x onerror=alert(1)> \n \\`,
  `a'b"c<d>e&f\\g\nh`,
];

for (const payload of payloads) {
  const htmlOut = helperCtx.escHtml(payload);
  assert(!htmlOut.includes('<') && !htmlOut.includes('>'), 'escHtml left raw angle brackets');
  assert(!htmlOut.includes('"') && !htmlOut.includes("'"), 'escHtml left raw quotes');

  const onclickHtmlAttr = `capture('${helperCtx.escJsAttr(payload)}')`;
  assert(!onclickHtmlAttr.includes('"'), 'escJsAttr left unescaped double quotes inside onclick="..."');
  const decodedJs = decodeHtmlAttr(onclickHtmlAttr);
  let captured = null;
  let alerted = false;
  vm.runInNewContext(decodedJs, {
    capture: (v) => { captured = v; },
    alert: () => { alerted = true; },
  });
  assert.equal(captured, payload, `escJsAttr round-trip failed for ${JSON.stringify(payload)}`);
  assert.equal(alerted, false, 'Arbitrary JS executed during escJsAttr round-trip');

  const setAttrJs = `capture('${helperCtx.escJsStr(payload)}')`;
  let capturedSetAttr = null;
  vm.runInNewContext(setAttrJs, {
    capture: (v) => { capturedSetAttr = v; },
    alert: () => { throw new Error('Should not execute'); },
  });
  assert.equal(capturedSetAttr, payload, 'escJsStr setAttribute round-trip failed');
}

// ---------------------------------------------------------------------------
// 2. Test extracted HTML renderers from index.html in VM
// ---------------------------------------------------------------------------
const renderSources = [
  escHtmlSrc,
  escJsStrSrc,
  escJsAttrSrc,
  escLedgerHtmlSrc,
  extractFunctionSource(indexHtml, 'function renderAlbums()'),
  extractFunctionSource(indexHtml, 'function renderTalkTopicsList()'),
  extractFunctionSource(indexHtml, 'function renderStatsFootprintMap()'),
  extractFunctionSource(indexHtml, 'function renderDesk()'),
  extractFunctionSource(indexHtml, 'function renderUpgradedIdolLeaderboard()'),
  extractFunctionSource(indexHtml, 'window.openIdolReportCardModal = function(memberName)'),
  extractFunctionSource(indexHtml, 'function renderInspectBackTalkTheatre(card)'),
  extractFunctionSource(indexHtml, 'function renderOshiLedgerModalBody()'),
].join('\n\n');

const xssPayload = `O'Brien "愛妳" <3 <img src=x onerror=alert(1)> \\n`;
const els = new Map();
const getEl = (id) => {
  if (!els.has(id)) els.set(id, createMockElement('DIV', id));
  return els.get(id);
};

// Pre-populate topOshiHighlightCard with firstElementChild for setAttribute test
const topOshiCard = getEl('topOshiHighlightCard');
const topOshiInner = createMockElement('DIV');
topOshiCard.appendChild(topOshiInner);

const boardBox = createMockElement('DIV');
boardBox.appendChild(createMockElement('DIV')); // hdrRow
const idolBoardEl = getEl('idolStatsLeaderboard');
idolBoardEl.closest = () => boardBox;

const boundPopups = [];
const fakeMarker = {
  bindPopup: (html) => { boundPopups.push(html); return fakeMarker; },
  addTo: () => fakeMarker,
};
const fakeLayerGroup = {
  addTo: () => fakeLayerGroup,
  clearLayers: () => {},
  addLayer: () => {},
};
const fakeMap = {
  setView: () => fakeMap,
  invalidateSize: () => {},
  fitBounds: () => {},
  removeLayer: () => {},
};
const fakeLeaflet = {
  map: () => fakeMap,
  tileLayer: () => ({ addTo: () => {} }),
  layerGroup: () => fakeLayerGroup,
  marker: () => fakeMarker,
};

const badCard = {
  id: 101,
  member: xssPayload,
  image: `x" onerror="alert(1)`,
  date: `2026-12-06<img src=x onerror=alert(1)>`,
  locationName: `Venue "A" <3 <img src=x onerror=alert(1)>`,
  note: `${xssPayload}: Hello <img src=x onerror=alert(1)>\nMe: Hi <3`,
  albums: [xssPayload],
  fav: true,
  lat: 22.3,
  lng: 114.1,
  chekiTags: ['signed', '2shot'],
  deskFlipped: true,
  backColor: '#FF5C8A',
  x: 10,
  y: 20,
  scale: 1,
  rotate: 0,
  z: 1,
};

const renderCtx = vm.createContext({
  window: {},
  document: {
    getElementById: (id) => getEl(id),
    createElement: (tag) => createMockElement(tag),
  },
  L: fakeLeaflet,
  cards: [badCard],
  albums: [xssPayload],
  cheerTopics: [{ id: 77, text: xssPayload, done: false }],
  statsIdolViewMode: 'grid',
  statsIdolSortMode: 'count',
  statsTimeFilter: 'ALL',
  currentLedgerTab: 'settings',
  currentLedgerScope: 'ALL',
  deskFreeLayout: false,
  selectedDeskCardId: null,
  deskBgConfig: { defaultCardScale: 100 },
  applyDeskBgVisuals: () => {},
  attachDeskCardInteractions: () => {},
  getDeskCardBaseWidth: () => 120,
  getDeskCardBaseHeight: () => 160,
  CHART_PALETTE: ['#FF5C8A', '#3B82F6', '#F59E0B', '#10B981', '#8B5CF6', '#EC4899'],
  ensureIdolReportModalExists: () => {},
  getLocalDateISO: () => '2026-12-06',
  statsMapInstance: null,
  statsMapMarkers: [],
  statsMapMarkersLayer: null,
  userOshiProfile: { defaultBackColor: '#FF5C8A' },
  EXPENSE_CATEGORIES: [{ id: 'ticket', label: '🎫 門票' }],
  oshiBudgetState: {
    privacyMasked: false,
    displayCurrency: 'HKD',
    jpyPer100ToHkd: 5.1,
    monthlyBudgetHkd: 3000,
    autoEstimateUnpriced: true,
    defaultSignedCurrency: 'JPY',
    defaultSignedPrice: 2000,
    defaultUnsignedCurrency: 'JPY',
    defaultUnsignedPrice: 1500,
    extraExpenses: [{ id: `ex'1"<3`, category: 'ticket', title: xssPayload, member: xssPayload, date: '2026-12-06', currency: 'HKD', amount: 100 }],
    memberRules: { [xssPayload]: { currency: 'JPY', signed: 3000, unsigned: 2000 } },
  },
  cardBelongsToAlbum: (c, alb) => (c.albums || []).includes(alb),
  cardMatchesSearchQuery: () => true,
  calculateTimeRemaining: () => ({ isToday: false, isPast: false, days: 5, hours: 10, mins: 0 }),
  getIdolCounts: () => [{
    member: xssPayload,
    count: 1,
    percent: 100,
    cover: badCard.image,
    favCount: 1,
    firstDate: badCard.date,
    latestDate: badCard.date,
  }],
  getContrastTextColor: () => '#FFFFFF',
  makeCardDraggable: () => {},
  renderStatsTimeFilterBar: () => {},
  getStatsTimeFilterLabel: () => '全部',
  getThumbOrFull: (c) => c.image,
  parseOshiTalkNote: (_note, member) => ({
    hasDialogue: true,
    lines: [
      { type: 'idol', speaker: member, content: xssPayload },
      { type: 'user', content: xssPayload },
      { type: 'narration', content: xssPayload },
    ],
  }),
  getAllChekiTagOptions: () => [{ id: 'signed', label: 'Signed' }],
  localStorage: { getItem: () => null },
  setTimeout: () => 0,
  Number,
  Math,
  Date,
  Set,
  Array,
  Object,
  String,
});
renderCtx.window = renderCtx;

vm.runInContext(renderSources, renderCtx);

function assertSafeHtmlAndOnclick(html, expectedArg) {
  assert(!/<img\b[^>]*src=x/i.test(html), `Raw injected <img src=x> found in HTML:\n${html}`);
  // Verify no actual HTML element has an unescaped onerror attribute (escaped text &lt;img src=x onerror=alert(1)&gt; is inert)
  const tags = [...html.matchAll(/<([a-zA-Z0-9-]+)([^>]*)>/g)];
  for (const [, tagName, attrs] of tags) {
    const outsideQuotes = attrs.replace(/"[^"]*"/g, '');
    assert(!/\bonerror\s*=/i.test(outsideQuotes), `Injected onerror attribute on <${tagName}> in HTML:\n${html}`);
  }
  const onclickMatches = [...html.matchAll(/onclick="([^"]*)"/g)];
  assert(onclickMatches.length > 0, 'Expected at least one onclick attribute to verify');
  let sawExpectedArg = false;
  for (const [, rawAttr] of onclickMatches) {
    const decoded = decodeHtmlAttr(rawAttr);
    let calls = [];
    const fnProxy = new Proxy({}, {
      get: (_t, prop) => (...args) => { calls.push({ fn: String(prop), args }); },
    });
    const fakeEl = { value: '', classList: { add() {} } };
    const sandbox = new Proxy({ document: { getElementById: () => fakeEl }, cards: [badCard], event: { stopPropagation() {} } }, {
      has: () => true,
      get: (target, prop) => (prop in target ? target[prop] : fnProxy[prop]),
    });
    vm.runInNewContext(decoded, sandbox);
    if (expectedArg !== undefined && calls.some(c => c.args.some(a => typeof a === 'string' && a.includes(expectedArg)))) {
      sawExpectedArg = true;
    }
  }
  if (expectedArg !== undefined) {
    assert(sawExpectedArg, `Expected round-trip arg ${JSON.stringify(expectedArg)} in at least one onclick in HTML:\n${html}`);
  }
}

// 2a. renderAlbums
renderCtx.renderAlbums();
const albumGrid = getEl('albumsGrid');
assert.equal(albumGrid.children.length, 1);
assertSafeHtmlAndOnclick(albumGrid.children[0].innerHTML, xssPayload);

// 2b. renderTalkTopicsList
renderCtx.renderTalkTopicsList();
assertSafeHtmlAndOnclick(getEl('talkTopicsList').innerHTML, xssPayload);

// 2c. renderStatsFootprintMap
renderCtx.renderStatsFootprintMap();
assert.equal(boundPopups.length, 1);
assertSafeHtmlAndOnclick(boundPopups[0]);

// 2d. renderDesk
renderCtx.renderDesk();
const deskCardsLayer = getEl('deskCardsLayer');
assert.equal(deskCardsLayer.children.length, 1);
assert(!/<img\b[^>]*src=x/i.test(deskCardsLayer.children[0].innerHTML), 'Raw injected img found in renderDesk');

// 2e. renderUpgradedIdolLeaderboard (grid + list + setAttribute)
renderCtx.statsIdolViewMode = 'grid';
renderCtx.renderUpgradedIdolLeaderboard();
assertSafeHtmlAndOnclick(idolBoardEl.innerHTML, xssPayload);
const setAttrOnclick = topOshiInner.getAttribute('onclick');
assert(setAttrOnclick, 'Expected topOshiInner onclick via setAttribute');
let capturedMemberFromSetAttr = null;
vm.runInNewContext(setAttrOnclick, {
  openIdolReportCardModal: (m) => { capturedMemberFromSetAttr = m; },
});
assert.equal(capturedMemberFromSetAttr, xssPayload, 'setAttribute onclick failed round-trip');

renderCtx.statsIdolViewMode = 'list';
renderCtx.renderUpgradedIdolLeaderboard();
assertSafeHtmlAndOnclick(idolBoardEl.innerHTML, xssPayload);

// 2f. openIdolReportCardModal
renderCtx.openIdolReportCardModal(xssPayload);
assertSafeHtmlAndOnclick(getEl('idolReportCardContent').innerHTML, xssPayload);

// 2g. Repo chat bubble renderer
renderCtx.renderInspectBackTalkTheatre(badCard);
const bubbleHtml = getEl('inspectBackNote').innerHTML;
assert(!/<img\b[^>]*src=x/i.test(bubbleHtml), 'Raw injected img in chat bubbles');
assert(bubbleHtml.includes('&lt;img src=x onerror=alert(1)&gt;'), 'Expected escaped img tag in chat bubble');

// 2h. Ledger removeMemberPriceRule + deleteExtraOshiExpense buttons
renderCtx.currentLedgerTab = 'settings';
renderCtx.renderOshiLedgerModalBody();
assertSafeHtmlAndOnclick(getEl('oshiLedgerModalInner').innerHTML, xssPayload);

renderCtx.currentLedgerTab = 'expenses';
renderCtx.renderOshiLedgerModalBody();
assertSafeHtmlAndOnclick(getEl('oshiLedgerModalInner').innerHTML, `ex'1"<3`);

// ---------------------------------------------------------------------------
// 3. Test photocard.js PCApp.safeFileName, downloadSingleSlotImage, downloadSeriesZip, renderDex
// ---------------------------------------------------------------------------
const pcEls = new Map();
const getPcEl = (id) => {
  if (!pcEls.has(id)) pcEls.set(id, createMockElement('DIV', id));
  return pcEls.get(id);
};

const nastyVariant = `../和服 / 親簽\\*?:<>|"`;
const pcCtx = vm.createContext({
  showChekiToast: () => {},
  addEventListener: () => {},
  document: {
    readyState: 'loading',
    addEventListener: () => {},
    getElementById: (id) => getPcEl(id),
    createElement: (tag) => createMockElement(tag),
    querySelectorAll: () => [],
  },
  localStorage: { getItem: () => null, setItem: () => {} },
  URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
  Blob,
  TextEncoder,
  DataView,
  Uint8Array,
  Uint32Array,
  ArrayBuffer,
  String,
  Number,
  Math,
  Date,
  Set,
  Array,
  Object,
  JSON,
  console,
  alert: (msg) => { throw new Error(`Unexpected alert in test: ${msg}`); },
});
pcCtx.window = pcCtx;
vm.runInContext(photocardJs, pcCtx);
const PCApp = pcCtx.PCApp;

const safeVar = PCApp.safeFileName(nastyVariant);
assert(!/[\\/:*?"<>|\s]/.test(safeVar) && !safeVar.includes('..'), `Unsafe safeFileName result: ${safeVar}`);
assert.equal(PCApp.safeFileName('...'), 'Photocard');
assert.equal(PCApp.safeFileName('///'), 'Photocard');
assert.equal(PCApp.safeFileName(''), 'Photocard');

const testSeriesId = `x"><img src=x onerror=alert(1)>`;
const testSeries = {
  id: testSeriesId,
  title: `Series / Test*1`,
  groupCols: 3,
  slots: [
    {
      idx: 1,
      member: `O'Brien <3`,
      variant: nastyVariant,
      realImg: 'data:image/png;base64,iVBORw0KGgo=',
      realBackImg: 'data:image/png;base64,iVBORw0KGgo=',
      rarity: 'N',
      owned: 1,
    },
  ],
};

PCApp.state.seriesList = [testSeries];
PCApp.state.activeSeriesId = testSeriesId;

// 3a. renderDex escaping it.id
PCApp.renderDex();
const dexSelectHtml = getPcEl('pcDexRoot').innerHTML;
assert(!/<img\b[^>]*src=x/i.test(dexSelectHtml), 'Raw injected img in renderDex option');
assert(dexSelectHtml.includes(`value="${PCApp.esc(testSeriesId)}"`), 'Expected escaped option value for it.id');

// 3b. downloadSingleSlotImage filename sanitization
const downloads = [];
PCApp.dataUrlToPngBlob = async () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
PCApp.triggerBlobDownload = (blob, filename) => { downloads.push({ blob, filename }); };

await PCApp.downloadSingleSlotImage(1, 'front');
assert.equal(downloads.length, 1);
const singleName = downloads[0].filename;
assert(!/[\\/:*?"<>|]/.test(singleName) && !singleName.includes('..'), `Unsafe downloadSingleSlotImage filename: ${singleName}`);
assert(singleName.includes(`_${safeVar}_real.png`), `Expected sanitized variant ${safeVar} in ${singleName}`);

// 3c. downloadSeriesZip entry filenames sanitization
await PCApp.downloadSeriesZip(false);
assert.equal(downloads.length, 2);
const zipName = downloads[1].filename;
assert(!/[\\/:*?"<>|]/.test(zipName) && !zipName.includes('..'), `Unsafe ZIP filename: ${zipName}`);
const zipUtf8 = Buffer.from(await downloads[1].blob.arrayBuffer()).toString('utf8');
const safeMember = PCApp.safeFileName(testSeries.slots[0].member);
assert(zipUtf8.includes(`001_${safeMember}_${safeVar}_real.png`), 'Expected sanitized front entry in ZIP bytes');
assert(zipUtf8.includes(`001_${safeMember}_${safeVar}_back.png`), 'Expected sanitized back entry in ZIP bytes');
assert(!zipUtf8.includes('../') && !zipUtf8.includes('..\\'), 'Path traversal found inside ZIP bytes');

console.log('ALL_FIX10_NODE_ASSERTIONS_PASSED');
