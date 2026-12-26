import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { repoDir as pcDir } from './_cheki_bundle.mjs';

const showcaseCode = fs.readFileSync(`${pcDir}/oshi-showcase.js`, 'utf8');

// Mini DOM + MutationObserver test harness (no external deps needed)
const byId = new Map();
const activeObservers = [];
const observeCalls = [];
let rafScheduleCount = 0;
let rafQueue = [];

function notifyObservers(target, type, attributeName = null) {
  for (const obs of activeObservers) {
    for (const reg of obs._regs) {
      let match = false;
      if (reg.target === target) {
        if (type === 'childList' && reg.opts.childList) match = true;
        if (type === 'attributes' && reg.opts.attributes && (!reg.opts.attributeFilter || reg.opts.attributeFilter.includes(attributeName))) {
          match = true;
        }
      } else if (reg.opts.subtree && reg.target.contains(target)) {
        match = true;
      }
      if (match) {
        obs._cb([{ type, target, attributeName }]);
      }
    }
  }
}

function makeClassList(el, initial = '') {
  const set = new Set(String(initial).split(/\s+/).filter(Boolean));
  const syncAttr = () => { el._attrs.class = [...set].join(' '); };
  syncAttr();
  return {
    add(...cls) { cls.forEach(c => c && set.add(c)); syncAttr(); notifyObservers(el, 'attributes', 'class'); },
    remove(...cls) { cls.forEach(c => set.delete(c)); syncAttr(); notifyObservers(el, 'attributes', 'class'); },
    toggle(c, force) {
      const next = force === undefined ? !set.has(c) : Boolean(force);
      if (next) set.add(c); else set.delete(c);
      syncAttr();
      notifyObservers(el, 'attributes', 'class');
      return next;
    },
    contains(c) { return set.has(c); }
  };
}

function makeDataset(el) {
  return new Proxy({}, {
    get(_, prop) {
      const attr = 'data-' + String(prop).replace(/[A-Z]/g, m => '-' + m.toLowerCase());
      return el._attrs[attr];
    },
    set(_, prop, val) {
      const attr = 'data-' + String(prop).replace(/[A-Z]/g, m => '-' + m.toLowerCase());
      el._attrs[attr] = String(val);
      return true;
    },
    deleteProperty(_, prop) {
      const attr = 'data-' + String(prop).replace(/[A-Z]/g, m => '-' + m.toLowerCase());
      delete el._attrs[attr];
      return true;
    }
  });
}

function decodeHtml(s) {
  return String(s || '')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function makeEl(tag, attrs = {}, parent = null) {
  const el = {
    tagName: tag.toUpperCase(),
    _attrs: { ...attrs },
    children: [],
    parentElement: parent,
    style: {},
    _text: '',
    onclick: null,
    value: '',
    files: [],
    get id() { return this._attrs.id || ''; },
    set id(v) { this._attrs.id = v; if (v) byId.set(v, this); },
    get className() { return this._attrs.class || ''; },
    set className(v) {
      this._attrs.class = String(v || '');
      this.classList = makeClassList(this, this._attrs.class);
      notifyObservers(this, 'attributes', 'class');
    },
    get src() { return this._attrs.src || ''; },
    set src(v) { this._attrs.src = String(v || ''); },
    get firstElementChild() { return this.children[0] || null; },
    getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
    setAttribute(k, v) { this._attrs[k] = String(v); if (k === 'id') byId.set(String(v), this); },
    removeAttribute(k) { delete this._attrs[k]; },
    appendChild(child) {
      child.parentElement = this;
      this.children.push(child);
      registerSubtree(child);
      notifyObservers(this, 'childList');
      return child;
    },
    contains(target) {
      if (target === this) return true;
      return this.children.some(c => c.contains(target));
    },
    closest(sel) {
      let cur = this;
      while (cur) {
        if (matchesSimpleSelector(cur, sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      const parts = sel.trim().split(/\s+/);
      const out = [];
      const walk = (node, root) => {
        for (const c of node.children) {
          if (parts.length === 1) {
            if (matchesSimpleSelector(c, parts[0])) out.push(c);
          } else {
            // 2-part ancestor descendant support (e.g. '#topOshiHighlightCard [data-oshi-hero-media="1"]')
            if (matchesSimpleSelector(c, parts[1]) && matchesAncestor(c, parts[0], root)) out.push(c);
          }
          walk(c, root);
        }
      };
      walk(this, this);
      return out;
    },
    get textContent() {
      if (this.children.length === 0) return this._text;
      return this._text + this.children.map(c => c.textContent).join('');
    },
    set textContent(v) {
      this.children = [];
      this._text = String(v ?? '');
      notifyObservers(this, 'childList');
    },
    get innerHTML() {
      const attrsStr = Object.entries(this._attrs).map(([k, v]) => `${k}="${v}"`).join(' ');
      const inner = this.children.length ? this.children.map(c => c.outerHTML).join('') : this._text;
      return inner;
    },
    get outerHTML() {
      const tagL = this.tagName.toLowerCase();
      const attrsStr = Object.entries(this._attrs).map(([k, v]) => `${k}="${v}"`).join(' ');
      const open = attrsStr ? `<${tagL} ${attrsStr}>` : `<${tagL}>`;
      if (tagL === 'img' || tagL === 'input') return open;
      const inner = this.children.length ? this.children.map(c => c.outerHTML).join('') : this._text;
      return `${open}${inner}</${tagL}>`;
    },
    set innerHTML(html) {
      // Remove previous children IDs
      const dropIds = (n) => {
        if (n.id && byId.get(n.id) === n) byId.delete(n.id);
        n.children.forEach(dropIds);
      };
      this.children.forEach(dropIds);
      this.children = [];
      this._text = '';
      const parsed = parseFragment(String(html || ''), this);
      this.children.push(...parsed);
      parsed.forEach(registerSubtree);
      notifyObservers(this, 'childList');
    },
    getContext: () => ({ drawImage: () => {} }),
    toDataURL: () => 'data:image/jpeg;base64,CUSTOM_PICKED'
  };
  el.classList = makeClassList(el, attrs.class || '');
  el.dataset = makeDataset(el);
  if (el.id) byId.set(el.id, el);
  return el;
}

function registerSubtree(node) {
  if (node.id) byId.set(node.id, node);
  node.children.forEach(registerSubtree);
}

function matchesSimpleSelector(el, sel) {
  if (sel.startsWith('#')) return el.id === sel.slice(1);
  if (sel.startsWith('.')) return el.classList.contains(sel.slice(1));
  if (sel.startsWith('[') && sel.endsWith(']')) {
    const m = sel.slice(1, -1).match(/^([^=]+)(?:="([^"]*)")?$/);
    if (!m) return false;
    return m[2] !== undefined ? el.getAttribute(m[1]) === m[2] : el.getAttribute(m[1]) !== null;
  }
  return el.tagName.toLowerCase() === sel.toLowerCase();
}

function matchesAncestor(el, ancestorSel, stopAt) {
  let cur = el.parentElement;
  while (cur) {
    if (matchesSimpleSelector(cur, ancestorSel)) return true;
    if (cur === stopAt) break;
    cur = cur.parentElement;
  }
  return false;
}

// Lightweight HTML fragment parser (supports nested tags, void img/input, text nodes captured into leaf text)
function parseFragment(html, parent) {
  const tokens = html.split(/(<[^>]+>)/g).filter(t => t.length > 0);
  const stack = [{ el: parent, children: [] }];
  const voidTags = new Set(['img', 'input', 'br', 'hr', 'circle', 'path']);

  for (const tok of tokens) {
    if (tok.startsWith('<!--')) continue;
    if (tok.startsWith('</')) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    if (tok.startsWith('<')) {
      const selfClose = tok.endsWith('/>');
      const m = tok.match(/^<([a-zA-Z0-9_-]+)([^>]*)\/?>$/);
      if (!m) continue;
      const tag = m[1].toLowerCase();
      const attrStr = m[2] || '';
      const attrs = {};
      const attrRe = /([a-zA-Z0-9_:-]+)(?:="([^"]*)")?/g;
      let am;
      while ((am = attrRe.exec(attrStr)) !== null) {
        attrs[am[1]] = am[2] !== undefined ? decodeHtml(am[2]) : '';
      }
      const curParent = stack[stack.length - 1].el;
      const child = makeEl(tag, attrs, curParent === parent ? parent : curParent);
      if (curParent === parent) stack[0].children.push(child);
      else curParent.children.push(child);
      if (!selfClose && !voidTags.has(tag)) {
        stack.push({ el: child });
      }
    } else {
      const cur = stack[stack.length - 1].el;
      if (cur !== parent && tok.trim()) {
        // Attach text cleanly
        if (cur.children.length === 0) cur._text += tok;
        else {
          const tSpan = makeEl('span', {}, cur);
          tSpan._text = tok;
          cur.children.push(tSpan);
        }
      }
    }
  }
  return stack[0].children;
}

const headEl = makeEl('head');
const bodyEl = makeEl('body');
const mainEl = makeEl('main', { class: 'flex-1 p-3' }, bodyEl);
bodyEl.appendChild(mainEl);

const tabDesk = makeEl('section', { id: 'tab-desk', class: '' }, mainEl);
const tabBinder = makeEl('section', { id: 'tab-binder', class: 'hidden' }, mainEl);
const tabStats = makeEl('section', { id: 'tab-stats', class: 'hidden' }, mainEl);
mainEl.appendChild(tabDesk);
mainEl.appendChild(tabBinder);
mainEl.appendChild(tabStats);

const topOshiHighlightCard = makeEl('div', { id: 'topOshiHighlightCard', class: 'hidden neo-box' }, tabStats);
const leaderboardBox = makeEl('div', { class: 'neo-box bg-white rounded-2xl p-3.5' }, tabStats);
const idolStatsLeaderboard = makeEl('div', { id: 'idolStatsLeaderboard' }, leaderboardBox);
leaderboardBox.appendChild(idolStatsLeaderboard);
tabStats.appendChild(topOshiHighlightCard);
tabStats.appendChild(leaderboardBox);

class MockMutationObserver {
  constructor(cb) {
    this._cb = cb;
    this._regs = [];
    activeObservers.push(this);
  }
  observe(target, opts) {
    observeCalls.push({ targetId: target.id || target.tagName, opts });
    this._regs.push({ target, opts });
  }
  disconnect() {
    this._regs = [];
  }
}

const storageMap = new Map();
const windowCalls = [];
const ctxObj = {
  readyState: 'complete',
  MutationObserver: MockMutationObserver,
  requestAnimationFrame: (cb) => {
    rafScheduleCount++;
    const id = rafScheduleCount;
    rafQueue.push({ id, cb });
    return id;
  },
  cancelAnimationFrame: () => {},
  performance: { now: () => 0 },
  localStorage: {
    getItem: (k) => storageMap.has(k) ? storageMap.get(k) : null,
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: (k) => storageMap.delete(k)
  },
  fireCheerConfetti: () => windowCalls.push(['confetti']),
  openIdolReportCardModal: (name) => windowCalls.push(['reportModal', name]),
  filterByMemberInBinder: (name) => windowCalls.push(['filterBinder', name]),
  console,
  document: {
    readyState: 'complete',
    head: headEl,
    body: bodyEl,
    createElement: (tag) => makeEl(tag),
    getElementById: (id) => byId.get(id) || null,
    querySelector: (sel) => bodyEl.querySelector(sel),
    querySelectorAll: (sel) => bodyEl.querySelectorAll(sel),
    addEventListener: () => {}
  },
  FileReader: class {
    readAsDataURL() { this.onload?.({ target: { result: 'data:image/jpeg;base64,SRC' } }); }
  },
  Image: class {
    constructor() { this.width = 600; this.height = 800; }
    set src(_) { this.onload?.(); }
  }
};
ctxObj.window = ctxObj;
ctxObj.globalThis = ctxObj;

const ctx = vm.createContext(ctxObj);
vm.runInContext(showcaseCode, ctx);
const OshiShowcase = ctx.window.OshiShowcase;

function flushRaf() {
  while (rafQueue.length > 0) {
    const job = rafQueue.shift();
    job.cb(500);
  }
}

function renderMockStatsDom(idols, opts = {}) {
  const top = idols[0];
  if (top && !opts.hideHero) {
    topOshiHighlightCard.className = 'neo-box bg-gradient-to-br from-blue-50 via-pink-50 to-amber-50 rounded-2xl p-3.5';
    topOshiHighlightCard.innerHTML = `
      <div onclick="openIdolReportCardModal('${top.member}')" class="flex items-center gap-3.5 cursor-pointer">
        <div class="w-20 h-24 rounded-2xl bg-white neo-btn flex items-center justify-center overflow-hidden shrink-0 p-1">
          ${top.cover ? `<img src="${top.cover}" draggable="false" class="max-h-full max-w-full object-contain rounded pointer-events-none">` : '👑'}
        </div>
        <div class="flex-1 min-w-0 space-y-1">
          <div class="inline-block px-2.5 py-0.5 rounded-full bg-blue-500 text-white text-[10px] font-black">💙 最愛主推 No.1</div>
          <h4 class="font-black text-lg truncate">${top.member}</h4>
          <p class="text-xs font-black text-cheki-accent">累積收藏：<span class="text-base">${top.count}</span> 張 Cheki（佔比 ${top.percent}%）</p>
          <p class="text-[11px] text-zinc-600 font-bold">⭐ 最愛：${top.favCount} 張 ｜ 📅 最新：${top.latestDate || '未標註'}</p>
        </div>
      </div>
    `;
  } else {
    topOshiHighlightCard.className = 'hidden neo-box';
    topOshiHighlightCard.innerHTML = '';
  }

  if (opts.listMode) {
    leaderboardBox.className = 'neo-box bg-white rounded-2xl p-3.5';
    idolStatsLeaderboard.innerHTML = `
      <div class="p-2.5 rounded-2xl bg-zinc-50"><div class="grid grid-cols-2">${idols.map(it => `<div><span>${it.member}</span></div>`).join('')}</div></div>
      <div class="space-y-2 pt-1">
        ${idols.map((it, idx) => `<div onclick="openIdolReportCardModal('${it.member}')" class="neo-btn"><span>${idx === 0 ? '🥇 No.1' : `#${idx + 1}`}</span><span>${it.member}</span><span>${it.count} 張 (${it.percent}%)</span></div>`).join('')}
      </div>
    `;
  } else if (opts.hideBoard) {
    leaderboardBox.className = 'hidden neo-box bg-white rounded-2xl p-3.5';
  } else {
    leaderboardBox.className = 'neo-box bg-white rounded-2xl p-3.5';
    const top3 = idols.slice(0, 3);
    idolStatsLeaderboard.innerHTML = `
      <div class="p-2.5 rounded-2xl bg-zinc-50"><div class="grid grid-cols-2">${idols.map(it => `<div><span>${it.member}</span></div>`).join('')}</div></div>
      <div class="grid grid-cols-3 gap-2 pt-1">
        ${top3.map((it, idx) => {
          const rankEmoji = idx === 0 ? '🥇 No.1' : idx === 1 ? '🥈 No.2' : '🥉 No.3';
          return `
            <div onclick="openIdolReportCardModal('${it.member}')" class="neo-btn rounded-2xl p-2 flex flex-col items-center text-center cursor-pointer relative">
              <span class="px-2 py-0.5 rounded-full bg-zinc-900 text-white text-[9px] font-black mb-1.5 shadow-sm">${rankEmoji}</span>
              <div class="w-16 h-20 rounded-xl bg-white"><img src="${it.cover || ''}" class="rounded"></div>
              <p class="font-black text-xs text-zinc-900 truncate w-full mt-1.5">${it.member}</p>
              <p class="font-black text-xs text-cheki-accent leading-tight">${it.count} 張 <span class="text-[9px] text-zinc-500">(${it.percent}%)</span></p>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }
}

// ---------------------------------------------------------------------------
// Assertion 1: Scoped MutationObserver targets ONLY #tab-stats, #topOshiHighlightCard, #idolStatsLeaderboard
// ---------------------------------------------------------------------------
assert.ok(observeCalls.length > 0, 'observeStats must register targets');
for (const c of observeCalls) {
  assert.ok(['tab-stats', 'topOshiHighlightCard', 'idolStatsLeaderboard'].includes(c.targetId),
    `Unexpected MutationObserver target: ${c.targetId}`);
  assert.notEqual(c.targetId, 'MAIN', 'Must NOT observe <main>');
  assert.notEqual(c.targetId, 'tab-desk', 'Must NOT observe #tab-desk');
  assert.notEqual(c.targetId, 'tab-binder', 'Must NOT observe #tab-binder');
  assert.ok(!c.opts.subtree, `Target ${c.targetId} must not use subtree: true`);
}

// ---------------------------------------------------------------------------
// Assertion 2: Mutations while #tab-stats is hidden trigger 0 rAF / 0 upgrades
// ---------------------------------------------------------------------------
rafScheduleCount = 0;
tabDesk.innerHTML = '<div>Desk Drag Item</div>';
tabBinder.innerHTML = '<div>Binder Scroll Item</div>';
// Also mutate topOshiHighlightCard while tabStats is still hidden:
topOshiHighlightCard.innerHTML = '<div>Updated while on binder</div>';
assert.equal(rafScheduleCount, 0, 'Must NOT schedule rAF when #tab-stats is hidden');

// ---------------------------------------------------------------------------
// Assertion 3: 3-idol Stats tab upgrade preserves hero onclick, modal btn sibling, podium No.1, zero duplicate badge on #2/#3
// ---------------------------------------------------------------------------
const threeIdols = [
  { member: 'Alice', count: 15, percent: 55.6, favCount: 4, latestDate: '2026-12-01', cover: 'data:image/jpeg;base64,ALICE' },
  { member: 'Bob', count: 8, percent: 29.6, favCount: 2, latestDate: '2026-11-28', cover: 'data:image/jpeg;base64,BOB' },
  { member: 'Carol', count: 4, percent: 14.8, favCount: 1, latestDate: '2026-11-10', cover: 'data:image/jpeg;base64,CAROL' }
];
renderMockStatsDom(threeIdols);
tabDesk.classList.add('hidden');
tabStats.classList.remove('hidden');
flushRaf();

const heroInner = topOshiHighlightCard.querySelector('[data-oshi-hero-inner="1"]');
assert.ok(heroInner, '#topOshiHighlightCard must be upgraded with [data-oshi-hero-inner="1"]');
assert.equal(topOshiHighlightCard.firstElementChild, heroInner, 'heroInner must remain firstElementChild');
assert.equal(heroInner.getAttribute('onclick'), "openIdolReportCardModal('Alice')", 'Must preserve hero report card onclick');
const showBtn = byId.get('oshiShowModalBtn');
assert.ok(showBtn, 'Should render separate #oshiShowModalBtn sibling');
assert.ok(showBtn.textContent.includes('15 枚'), 'Show modal button reflects 15 cards');

const podiumGrid = idolStatsLeaderboard.children.find(el => el.classList.contains('grid') && (el.firstElementChild?.textContent || '').includes('No.1'));
assert.ok(podiumGrid, 'Podium grid must exist');
assert.equal(podiumGrid.children[0].dataset.oshiPodium, '1');
assert.equal(podiumGrid.children[0].style.gridColumn, 'span 6 / span 6');
assert.equal(podiumGrid.children[0].getAttribute('onclick'), "openIdolReportCardModal('Alice')");
assert.equal(podiumGrid.children[1].style.gridColumn, 'span 3 / span 3');
assert.equal(podiumGrid.children[2].style.gridColumn, 'span 3 / span 3');
assert.equal(podiumGrid.children[1].dataset.oshiSubBadge, undefined, '#2 card must NOT get duplicate subBadge');
assert.equal(podiumGrid.children[2].dataset.oshiSubBadge, undefined, '#3 card must NOT get duplicate subBadge');
assert.equal((podiumGrid.children[1].textContent.match(/張/g) || []).length, 1, '#2 card text must contain 張 only once');
assert.equal((podiumGrid.children[2].textContent.match(/張/g) || []).length, 1, '#3 card text must contain 張 only once');

// ---------------------------------------------------------------------------
// Assertion 4: Re-rendering #topOshiHighlightCard & #idolStatsLeaderboard (filtered time range) upgrades to new No.1 & count!
// ---------------------------------------------------------------------------
const filteredIdols = [
  { member: 'Bob', count: 5, percent: 71.4, favCount: 1, latestDate: '2026-12-05', cover: '' },
  { member: 'Alice', count: 2, percent: 28.6, favCount: 0, latestDate: '2026-12-03', cover: 'data:image/jpeg;base64,ALICE' }
];
renderMockStatsDom(filteredIdols);
flushRaf();

const heroInner2 = topOshiHighlightCard.querySelector('[data-oshi-hero-inner="1"]');
assert.ok(heroInner2, 'Re-rendered hero card must re-upgrade cleanly');
assert.equal(OshiShowcase.heroData.name, 'Bob');
assert.equal(OshiShowcase.heroData.count, 5);
assert.equal(heroInner2.getAttribute('onclick'), "openIdolReportCardModal('Bob')");
assert.ok(byId.get('oshiShowModalBtn').textContent.includes('5 枚'));

// Also verify empty photo handling renders crown fallback cleanly without broken <img> in both hero & modal
assert.equal(topOshiHighlightCard.querySelector('[data-oshi-hero-img="1"]'), null, 'Empty cover renders crown fallback, not empty <img>');
OshiShowcase.openModal();
flushRaf();
assert.ok(byId.get('oshiModalImg').classList.contains('hidden'), 'Modal hides <img> when cover empty');
assert.ok(!byId.get('oshiModalImgFallback').classList.contains('hidden'), 'Modal shows crown fallback when cover empty');
OshiShowcase.closeModal();

// ---------------------------------------------------------------------------
// Assertion 5: 2-idol podium layout spans 6 cols cleanly
// ---------------------------------------------------------------------------
const twoGrid = idolStatsLeaderboard.children.find(el => el.classList.contains('grid') && (el.firstElementChild?.textContent || '').includes('No.1'));
assert.equal(twoGrid.children.length, 2);
assert.equal(twoGrid.children[0].style.gridColumn, 'span 6 / span 6');
assert.equal(twoGrid.children[1].style.gridColumn, 'span 6 / span 6', '2-idol podium #2 card should span full 6 cols cleanly');
assert.equal((twoGrid.children[1].textContent.match(/張/g) || []).length, 1);

// ---------------------------------------------------------------------------
// Assertion 6: Switching to tags sub-tab keeps #topOshiHighlightCard hidden!
// ---------------------------------------------------------------------------
topOshiHighlightCard.classList.add('hidden');
leaderboardBox.classList.add('hidden');
OshiShowcase.upgradeStatsView();
assert.ok(topOshiHighlightCard.classList.contains('hidden'), 'upgradeStatsView must NEVER strip hidden from #topOshiHighlightCard');

// Restore visible hero + 3 idols for tests 7 and 8
renderMockStatsDom(threeIdols);
flushRaf();

// ---------------------------------------------------------------------------
// Assertion 7: List view (space-y-2, no Top-3 podium .grid) is NOT mangled
// ---------------------------------------------------------------------------
renderMockStatsDom(threeIdols, { listMode: true });
flushRaf();
assert.equal(idolStatsLeaderboard.querySelector('[data-oshi-podium="1"]'), null, 'List view rows must NOT be converted into podium card');

// ---------------------------------------------------------------------------
// Assertion 8: onPickCustomPhoto updates hero & modal thumbnail WITHOUT zeroing count or stripping onclick
// ---------------------------------------------------------------------------
renderMockStatsDom(threeIdols);
flushRaf();
const countBeforePick = OshiShowcase.heroData.count;
const onclickBeforePick = topOshiHighlightCard.firstElementChild.getAttribute('onclick');
OshiShowcase.onPickCustomPhoto({ target: { files: [{ name: 'pic.jpg' }], value: 'x' } });
assert.equal(OshiShowcase.heroData.count, countBeforePick, 'heroData.count must NOT be zeroed after onPickCustomPhoto');
assert.equal(topOshiHighlightCard.firstElementChild.getAttribute('onclick'), onclickBeforePick, 'hero onclick must remain intact');
assert.equal(topOshiHighlightCard.querySelector('[data-oshi-hero-img="1"]')?.getAttribute('src'), 'data:image/jpeg;base64,CUSTOM_PICKED');
assert.equal(byId.get('oshiModalImg').src, 'data:image/jpeg;base64,CUSTOM_PICKED');
assert.ok(!byId.get('oshiModalImg').classList.contains('hidden'));

console.log('ALL_FIX8_NODE_ASSERTIONS_PASSED');
