// =========================================================================
// ChekiPocket Core Engine & Deterministic Plugin Bootstrap Registry
// =========================================================================
(function initChekiBootstrapRegistry() {
  if (window.ChekiBootstrap) return;
  const _tasks = [];
  const _readyCallbacks = [];
  const _dbReadyCallbacks = [];
  let _ready = false;
  let _dbReady = false;
  let _started = false;

  window.ChekiBootstrap = {
    register(name, order, fn) {
      if (typeof fn !== 'function') return;
      _tasks.push({ name: String(name || 'plugin'), order: Number(order) || 0, seq: _tasks.length, fn, ran: false });
      if (_ready) {
        try {
          fn();
          _tasks[_tasks.length - 1].ran = true;
        } catch (err) {
          console.error('[ChekiBootstrap] late plugin error:', name, err);
        }
      }
    },
    onReady(fn) {
      if (typeof fn !== 'function') return;
      if (_ready) {
        try { fn(); } catch (err) { console.error('[ChekiBootstrap] onReady callback error:', err); }
      } else {
        _readyCallbacks.push(fn);
      }
    },
    onDbReady(fn) {
      if (typeof fn !== 'function') return;
      if (_dbReady) {
        try { fn(); } catch (err) { console.error('[ChekiBootstrap] onDbReady callback error:', err); }
      } else {
        _dbReadyCallbacks.push(fn);
      }
    },
    runAll() {
      const sorted = [..._tasks].sort((a, b) => (a.order - b.order) || (a.seq - b.seq));
      sorted.forEach(task => {
        if (task.ran) return;
        try {
          task.fn();
          task.ran = true;
        } catch (err) {
          console.error('[ChekiBootstrap] plugin init failed:', task.name, err);
        }
      });
      _ready = true;
      window.__chekiPluginsReady = true;
      while (_readyCallbacks.length > 0) {
        const cb = _readyCallbacks.shift();
        try { cb(); } catch (err) { console.error('[ChekiBootstrap] onReady error:', err); }
      }
      return this.list();
    },
    markDbReady() {
      _dbReady = true;
      window.__chekiDbReady = true;
      while (_dbReadyCallbacks.length > 0) {
        const cb = _dbReadyCallbacks.shift();
        try { cb(); } catch (err) { console.error('[ChekiBootstrap] onDbReady error:', err); }
      }
    },
    start() {
      if (_started) return;
      _started = true;
      this.runAll();
      if (typeof window.registerChekiServiceWorker === 'function') {
        window.registerChekiServiceWorker();
      }
      if (typeof initDB === 'function') {
        initDB()
          .then(() => this.markDbReady())
          .catch((err) => {
            if (typeof window.reportIndexedDBError === 'function') {
              window.reportIndexedDBError(err, '初始化本機資料庫');
            }
            this.markDbReady();
          });
      } else {
        this.markDbReady();
      }
    },
    isReady() { return _ready; },
    isDbReady() { return _dbReady; },
    list() {
      return [..._tasks]
        .sort((a, b) => (a.order - b.order) || (a.seq - b.seq))
        .map(t => ({ name: t.name, order: t.order, ran: Boolean(t.ran) }));
    }
  };

  window.onChekiPluginsReady = function(fn) {
    window.ChekiBootstrap.onReady(fn);
  };

  window.ChekiBootstrap.onDbReady(() => {
    if (typeof window.restorePendingCameraDraftIfAny === 'function') {
      window.restorePendingCameraDraftIfAny();
    }
  });

  window.registerChekiServiceWorker = function() {
    try {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
      const proto = typeof location !== 'undefined' ? location.protocol : '';
      const host = typeof location !== 'undefined' ? location.hostname : '';
      const isSecureOrigin = proto === 'https:' || host === 'localhost' || host === '127.0.0.1';
      if (!isSecureOrigin) return;
      const doRegister = () => {
        navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => {
          console.warn('[ChekiPocket SW] 離線快取註冊略過：', err);
        });
      };
      if (typeof document !== 'undefined' && document.readyState === 'complete') {
        doRegister();
      } else if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('load', doRegister, { once: true });
      }
    } catch (_) {}
  };
})();

    // --- 全局攔截圖片長按彈出系統選單 ---
    window.addEventListener('contextmenu', (e) => {
      if (e.target.tagName === 'IMG' || e.target.closest('#cropperModal') || e.target.closest('#deskCanvas') || e.target.closest('#inspectModal')) {
        e.preventDefault();
        return false;
      }
    }, { passive: false });

    // --- IndexedDB Storage Engine ---
    const DB_NAME = 'ChekiPocketDB';
    const DB_VERSION = 2;
    let db;
    let cards = [];
    let albums = ['預設相簿', '本命精選', '現場活動'];
    let currentTab = 'desk';

    function getLocalDateISO(d = new Date()) {
      const dt = d instanceof Date ? d : new Date(d);
      if (Number.isNaN(dt.getTime())) return '';
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    }
    window.getLocalDateISO = getLocalDateISO;

    function escHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }
    function escJsStr(str) {
      return String(str ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '\\"')
        .replace(/\r/g, '\\r')
        .replace(/\n/g, '\\n')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
    }
    function escJsAttr(str) {
      return escHtml(escJsStr(str));
    }
    window.escHtml = escHtml;
    window.escJsStr = escJsStr;
    window.escJsAttr = escJsAttr;
    let selectedAlbumFilter = 'ALL';
    let selectedMemberFilter = 'ALL';
    let favOnlyFilter = false;
    let editingCardId = null;
    let editingSelectedAlbums = new Set();
    let uncroppedOriginalDataUrl = '';
    let rawUploadDataUrl = '';
    let currentUploadDataUrl = '';
    let selectedBackColor = '#60A5FA';
    let inspectingCardId = null;
    let selectedDeskCardId = null;
    let deskThemes = ['desk-dots-brown', 'desk-blue-pastel', 'desk-pink-grid', 'desk-wood-light'];
    let currentDeskThemeIdx = 0;
    let calYear = new Date().getFullYear();
    let calMonth = new Date().getMonth();

    // 🎨 16 款偶像應援色名稱對照表 & 智慧深淺文字對比計算器
    const BACK_COLOR_NAMES = {
      '#38BDF8': '水色 (淺藍)',
      '#60A5FA': '天空藍',
      '#2563EB': '皇家深藍',
      '#2DD4BF': '薄荷綠 (ミント)',
      '#34D399': '翠綠色',
      '#A3E635': '青檸蘋果綠',
      '#F9A8D4': '櫻花粉',
      '#F472B6': '蜜桃粉紅',
      '#EC4899': '濃桃紅',
      '#EF4444': '熱情紅',
      '#FB923C': '活力橙',
      '#FDE047': '檸檬黃',
      '#C084FC': '薰衣草紫',
      '#7C3AED': '皇家深紫',
      '#FFFDF9': '經典純白',
      '#272228': '曜石酷黑'
    };

    function getContrastTextColor(hexColor) {
      if (!hexColor || typeof hexColor !== 'string') return '#FFFFFF';
      const clean = hexColor.replace('#', '').trim();
      if (clean.length !== 6) return '#FFFFFF';
      const r = parseInt(clean.substring(0, 2), 16) || 0;
      const g = parseInt(clean.substring(2, 4), 16) || 0;
      const b = parseInt(clean.substring(4, 6), 16) || 0;
      // YIQ 視覺亮度公式：淺色背景自動配深色墨水字，深色背景自動配白字
      const yiq = (r * 299 + g * 587 + b * 114) / 1000;
      return yiq >= 175 ? '#272228' : '#FFFFFF';
    }

    // 🎛️ 畫質調整歷史紀錄堆疊
    let filterHistoryStack = [];

    // 📐 拍立得直向與橫向標準實體比例常數
    const CHEKI_SHORT_SIDE_PX = 145;
    const CHEKI_LONG_SIDE_PX = 215;

    function getDeskCardBaseWidth(card) {
      return card && card.isLandscape ? CHEKI_LONG_SIDE_PX : CHEKI_SHORT_SIDE_PX;
    }

    function getDeskCardBaseHeight(card) {
      return card && card.isLandscape ? CHEKI_SHORT_SIDE_PX : CHEKI_LONG_SIDE_PX;
    }

    // 🖼️ 桌布背景自訂與全體 Cheki 預設縮放狀態
    let deskBgConfig = {
      mode: 'preset',
      themeIdx: 0,
      customImage: '',
      zoom: 100,
      panX: 0,
      panY: 0,
      dim: 0,
      defaultCardScale: 100,
      deskLimit: 'auto',
      deskAlbumFilter: 'ALL',
      deskFavOnly: false
    };

    // 📍 地圖標示狀態與預設熱門應援場地座標庫
    let editingLat = null;
    let editingLng = null;
    let editMapInstance = null;
    let editMapMarker = null;
    let statsMapInstance = null;
    let statsMapMarkersLayer = null;

    const PRESET_VENUES = [
      { name: 'KANDA SQUARE HALL (東京)', lat: 35.6925, lng: 139.7623 },
      { name: 'ららぽーと豊洲 (東京)', lat: 35.6554, lng: 139.7924 },
      { name: 'お台場・TIF会場 (東京)', lat: 35.6247, lng: 139.7755 },
      { name: '日本武道館 (東京)', lat: 35.6933, lng: 139.7499 },
      { name: '原宿 AF GALLERY (東京)', lat: 35.6702, lng: 139.7065 },
      { name: '所沢さくらタウン (埼玉)', lat: 35.7975, lng: 139.5074 },
      { name: 'ららぽーと横浜 (神奈川)', lat: 35.5162, lng: 139.5663 },
      { name: '福岡 (Fukuoka)', lat: 33.5902, lng: 130.4017 },
      { name: '門司港レトロ (北九州)', lat: 33.9467, lng: 130.9631 },
      { name: 'あなぶきアリーナ香川', lat: 34.3519, lng: 134.0485 },
      { name: '香港 (Hong Kong)', lat: 22.3193, lng: 114.1694 }
    ];

    // Batch Album Picker state
    let batchTargetAlbum = '';
    let batchSelectedCardIds = new Set();

    // Live Camera, Hardware Zoom, Glare & Dual-Shot Anti-Glare state
    let cameraStream = null;
    let _cameraStreamReqSeq = 0;
    let useFrontCamera = false;
    let liveGlareInterval = null;
    let currentCameraZoom = 1;
    let hardwareZoomSupported = false;
    let dualShotEnabled = false;
    let dualShotFirstCanvas = null;

    // 📐 4-Point Perspective Cropper & Fine Rotation state
    let cropCorners = {
      nw: { x: 14, y: 10 },
      ne: { x: 86, y: 10 },
      se: { x: 86, y: 90 },
      sw: { x: 14, y: 90 }
    };
    let cropFineRotDeg = 0;
    let cropBaseUnrotatedImg = null;

    // --- 多相簿兼容輔助函數 ---
    function getCardAlbums(card) {
      if (Array.isArray(card.albums) && card.albums.length > 0) return card.albums;
      if (card.album && typeof card.album === 'string') return [card.album];
      return [albums[0] || '預設相簿'];
    }

    function cardBelongsToAlbum(card, albumName) {
      if (albumName === 'ALL') return true;
      return getCardAlbums(card).includes(albumName);
    }

    function setCardAlbums(card, albumArray) {
      const clean = [...new Set((albumArray || []).filter(Boolean))];
      card.albums = clean.length > 0 ? clean : [albums[0] || '預設相簿'];
      card.album = card.albums[0];
    }

    // =========================================================================
    // 🎛️ 無損記憶修圖控制引擎
    // =========================================================================
    function getCurrentFilterConfig() {
      return {
        sharpen: Number(document.getElementById('sharpenSlider')?.value || 0),
        deglare: Number(document.getElementById('deglareSlider')?.value || 0),
        brightness: Number(document.getElementById('brightnessSlider')?.value || 100),
        contrast: Number(document.getElementById('contrastSlider')?.value || 100)
      };
    }

    function setFilterSlidersUI(cfg) {
      const s = cfg?.sharpen ?? 0;
      const d = cfg?.deglare ?? 0;
      const b = cfg?.brightness ?? 100;
      const c = cfg?.contrast ?? 100;

      const sEl = document.getElementById('sharpenSlider');
      const dEl = document.getElementById('deglareSlider');
      const bEl = document.getElementById('brightnessSlider');
      const cEl = document.getElementById('contrastSlider');
      if (sEl) sEl.value = s;
      if (dEl) dEl.value = d;
      if (bEl) bEl.value = b;
      if (cEl) cEl.value = c;

      updateFilterValueLabels();
    }

    function updateFilterValueLabels() {
      const cfg = getCurrentFilterConfig();
      const sLbl = document.getElementById('sharpenValLabel');
      const dLbl = document.getElementById('deglareValLabel');
      const bLbl = document.getElementById('brightnessValLabel');
      const cLbl = document.getElementById('contrastValLabel');
      if (sLbl) sLbl.textContent = `${cfg.sharpen}%`;
      if (dLbl) dLbl.textContent = `${cfg.deglare}%`;
      if (bLbl) bLbl.textContent = `${cfg.brightness}%`;
      if (cLbl) cLbl.textContent = `${cfg.contrast}%`;
    }

    function initFilterHistory(initialCfg) {
      const startCfg = initialCfg || { sharpen: 0, deglare: 0, brightness: 100, contrast: 100 };
      setFilterSlidersUI(startCfg);
      filterHistoryStack = [{ ...startCfg }];
      updateUndoButtonUI();
    }

    function commitFilterHistory() {
      const cur = getCurrentFilterConfig();
      const last = filterHistoryStack[filterHistoryStack.length - 1];
      if (!last || last.sharpen !== cur.sharpen || last.deglare !== cur.deglare || last.brightness !== cur.brightness || last.contrast !== cur.contrast) {
        filterHistoryStack.push({ ...cur });
        if (filterHistoryStack.length > 25) filterHistoryStack.shift();
      }
      updateUndoButtonUI();
    }

    function updateUndoButtonUI() {
      const btn = document.getElementById('undoFilterBtn');
      if (!btn) return;
      if (filterHistoryStack.length > 1) {
        btn.disabled = false;
        btn.className = 'px-2 py-0.5 rounded-lg bg-amber-300 text-zinc-950 border border-amber-200 text-[10px] font-black transition active:scale-95';
      } else {
        btn.disabled = true;
        btn.className = 'px-2 py-0.5 rounded-lg bg-zinc-700 text-zinc-400 border border-zinc-600 text-[10px] font-black transition opacity-60';
      }
    }

    function undoFilterStep() {
      if (filterHistoryStack.length <= 1) return;
      filterHistoryStack.pop();
      const prev = filterHistoryStack[filterHistoryStack.length - 1];
      setFilterSlidersUI(prev);
      updateUndoButtonUI();
      applyImageFilterPreview();
    }

    function resetAllFiltersToZero() {
      const zeroCfg = { sharpen: 0, deglare: 0, brightness: 100, contrast: 100 };
      setFilterSlidersUI(zeroCfg);
      commitFilterHistory();
      applyImageFilterPreview();
    }

    function stepFilterValue(sliderId, delta) {
      const el = document.getElementById(sliderId);
      if (!el) return;
      const min = Number(el.min);
      const max = Number(el.max);
      const next = Math.min(max, Math.max(min, Number(el.value) + delta));
      el.value = next;
      updateFilterValueLabels();
      commitFilterHistory();
      applyImageFilterPreview();
    }

    function onFilterSliderInput() {
      updateFilterValueLabels();
      applyImageFilterPreview();
    }

    // =========================================================================
    // 🔍 全域智慧搜尋引擎
    // =========================================================================
    function normalizeSearchStr(str) {
      return (str || '').toString().toLowerCase().replace(/\s+/g, '');
    }

    function cardMatchesSearchQuery(card, rawQuery) {
      if (!rawQuery || !rawQuery.trim()) return true;
      const q = normalizeSearchStr(rawQuery);
      if (!q) return true;

      const member = normalizeSearchStr(card.member);
      const note = normalizeSearchStr(card.note);
      const loc = normalizeSearchStr(card.locationName);
      const date = normalizeSearchStr(card.date);
      const albs = getCardAlbums(card).map(a => normalizeSearchStr(a));

      if (
        member.includes(q) ||
        note.includes(q) ||
        loc.includes(q) ||
        date.includes(q) ||
        albs.some(a => a.includes(q))
      ) {
        return true;
      }

      if (member.length >= 2 && q.includes(member)) {
        return true;
      }

      const tokens = rawQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
      if (tokens.length > 1) {
        const combined = `${member} ${note} ${loc} ${date} ${albs.join(' ')}`;
        return tokens.every(t => combined.includes(t));
      }

      return false;
    }

    function toggleSearchBar() {
      const sb = document.getElementById('searchBar');
      const compactBar = document.getElementById('activeSearchCompactBar');
      const btn = document.getElementById('topSearchBtn');
      const isCurrentlyOpen = !sb.classList.contains('hidden');

      if (isCurrentlyOpen) {
        collapseSearchPanelOnly();
      } else {
        sb.classList.remove('hidden');
        if (compactBar) compactBar.classList.add('hidden');
        if (btn) {
          btn.classList.add('bg-pink-200');
          btn.classList.remove('bg-white');
        }
        renderSearchQuickTags();
        document.getElementById('searchInput').focus();
        executeSearch(false);
      }
    }

    function expandSearchPanel() {
      const sb = document.getElementById('searchBar');
      const compactBar = document.getElementById('activeSearchCompactBar');
      if (compactBar) compactBar.classList.add('hidden');
      if (sb) {
        sb.classList.remove('hidden');
        renderSearchQuickTags();
        executeSearch(false);
      }
    }

    function collapseSearchPanelOnly() {
      const sb = document.getElementById('searchBar');
      const compactBar = document.getElementById('activeSearchCompactBar');
      const compactText = document.getElementById('compactSearchText');
      const q = (document.getElementById('searchInput')?.value || '').trim();

      if (sb) sb.classList.add('hidden');
      try { document.getElementById('searchInput')?.blur(); } catch (_) {}

      if (q) {
        const matchedCount = cards.filter(c => cardMatchesSearchQuery(c, q)).length;
        if (compactText) compactText.textContent = `篩選中：「${q}」（共 ${matchedCount} 張 Cheki）`;
        if (compactBar) compactBar.classList.remove('hidden');
      } else {
        if (compactBar) compactBar.classList.add('hidden');
        const btn = document.getElementById('topSearchBtn');
        if (btn) {
          btn.classList.remove('bg-pink-200');
          btn.classList.add('bg-white');
        }
      }
    }

    function confirmAndCollapseSearch() {
      executeSearch(true);
      if (currentTab === 'desk') {
        neatArrangeDeskCards();
      }
    }

    function autoCollapseSearchOnDeskTouch() {
      const sb = document.getElementById('searchBar');
      if (sb && !sb.classList.contains('hidden')) {
        collapseSearchPanelOnly();
      }
    }

    function renderSearchQuickTags() {
      const box = document.getElementById('searchQuickTags');
      if (!box) return;
      const idolList = getIdolCounts().map(i => i.member);
      const locList = [...new Set(cards.map(c => (c.locationName || '').trim()).filter(Boolean))].slice(0, 4);
      const tags = [...new Set([...idolList, ...locList])];

      if (tags.length === 0) {
        box.innerHTML = '';
        return;
      }
      box.innerHTML = `<span class="text-[10px] font-black text-zinc-500 shrink-0">快速點選:</span>` + tags.map(t => `
        <button type="button" onclick="setQuickSearchQuery('${escJsAttr(t)}')" class="px-2.5 py-0.5 rounded-full bg-white border border-cheki-dark text-[10px] font-black text-zinc-700 shrink-0 active:scale-95">
          🔍 ${escHtml(t)}
        </button>
      `).join('');
    }

    function setQuickSearchQuery(q) {
      const input = document.getElementById('searchInput');
      if (!input) return;
      input.value = q;
      executeSearch(currentTab === 'desk');
      if (currentTab === 'desk') {
        neatArrangeDeskCards();
      }
    }

    function executeSearch(autoCollapse = false) {
      const q = (document.getElementById('searchInput')?.value || '').trim();
      const feedbackBox = document.getElementById('searchResultFeedback');
      const countText = document.getElementById('searchResultCountText');
      const strip = document.getElementById('searchResultQuickStrip');

      if (q) {
        const matchedAll = cards.filter(c => cardMatchesSearchQuery(c, q));
        if (feedbackBox) {
          feedbackBox.classList.remove('hidden');
          countText.textContent = `🎯 搜尋「${q}」：共 ${matchedAll.length} 張`;
          if (matchedAll.length === 0) {
            strip.innerHTML = `<p class="text-[11px] text-zinc-400 font-bold py-1 px-1">沒有找到符合「${escHtml(q)}」的拍立得</p>`;
          } else {
            strip.innerHTML = matchedAll.slice(0, 60).map(c => {
              const thumbSrc = (typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c?.image || ''));
              return `
              <div onclick="openInspectModal(${Number(c.id) || 0})" class="shrink-0 w-12 flex flex-col items-center cursor-pointer group">
                <div class="w-12 h-14 rounded-lg bg-pink-50 border border-pink-200 flex items-center justify-center overflow-hidden p-0.5">
                  <img src="${escHtml(thumbSrc)}" data-thumb-card-id="${escHtml(c.id)}" loading="lazy" decoding="async" draggable="false" class="max-h-full max-w-full object-contain rounded pointer-events-none">
                </div>
                <span class="text-[9px] font-black truncate w-full text-center mt-0.5">${escHtml(c.member || '')}</span>
              </div>
            `;
            }).join('');
          }
        }
      } else if (feedbackBox) {
        feedbackBox.classList.add('hidden');
      }

      if (autoCollapse && q) {
        collapseSearchPanelOnly();
      }

      renderCurrentTab();
    }

    function clearSearch() {
      const input = document.getElementById('searchInput');
      if (input) input.value = '';
      const feedbackBox = document.getElementById('searchResultFeedback');
      if (feedbackBox) feedbackBox.classList.add('hidden');
      const compactBar = document.getElementById('activeSearchCompactBar');
      if (compactBar) compactBar.classList.add('hidden');
      const sb = document.getElementById('searchBar');
      if (sb) sb.classList.add('hidden');
      const btn = document.getElementById('topSearchBtn');
      if (btn) {
        btn.classList.remove('bg-pink-200');
        btn.classList.add('bg-white');
      }
      renderCurrentTab();
    }

    // =========================================================================
    // 🎴 全體與單張 Cheki 超微縮比例控制 (支援 12% ~ 250%)
    // =========================================================================
    let saveAllCardsTimeout = null;

    function onAllDeskCardsScaleChange(pctVal) {
      const pct = Math.min(200, Math.max(12, Number(pctVal) || 100));
      deskBgConfig.defaultCardScale = pct;
      const scaleNum = Math.round((pct / 100) * 100) / 100;

      const slider = document.getElementById('deskAllCardsScaleSlider');
      const text = document.getElementById('deskAllCardsScaleText');
      if (slider) slider.value = pct;
      if (text) text.textContent = `${pct}%`;

      const cardById = new Map();
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        c.deskScale = scaleNum;
        cardById.set(c.id, c);
      }

      const cardsLayer = document.getElementById('deskCardsLayer');
      if (cardsLayer && cardsLayer.children) {
        const nodes = cardsLayer.children;
        for (let i = 0; i < nodes.length; i++) {
          const node = nodes[i];
          const c = node._deskCard || cardById.get(Number(node.dataset?.id));
          if (c) {
            node.style.transform = `rotate(${c.deskRot || 0}deg) scale(${scaleNum})`;
          }
        }
      }

      const selBadge = document.getElementById('deskSelectedScaleBadge');
      if (selBadge) selBadge.textContent = `${pct}%`;

      saveDeskBgConfigToDBDebounced(280);
      if (typeof window.scheduleDeskViewportSync === 'function') window.scheduleDeskViewportSync();
      if (saveAllCardsTimeout) clearTimeout(saveAllCardsTimeout);
      saveAllCardsTimeout = setTimeout(async () => {
        if (typeof window.saveCardsBatchToDB === 'function') {
          await window.saveCardsBatchToDB(cards);
        } else {
          for (const c of cards) await saveCardToDB(c);
        }
      }, 350);
    }

    function stepAllDeskCardsScale(deltaPct) {
      const cur = deskBgConfig.defaultCardScale || 100;
      onAllDeskCardsScaleChange(cur + deltaPct);
    }

    function stepSelectedDeskCardScale(deltaScale) {
      if (!selectedDeskCardId && cards.length > 0) {
        selectedDeskCardId = cards[0].id;
      }
      const card = cards.find(c => c.id === selectedDeskCardId);
      if (!card) return;
      const nextScale = Math.min(2.5, Math.max(0.12, Math.round(((card.deskScale || 1) + deltaScale) * 100) / 100));
      card.deskScale = nextScale;

      const node = _deskNodeMap.get(card.id) || document.querySelector(`#deskCardsLayer > div[data-id="${card.id}"]`);
      if (node) {
        node.style.transform = `rotate(${card.deskRot || 0}deg) scale(${nextScale})`;
      }
      const selBadge = document.getElementById('deskSelectedScaleBadge');
      if (selBadge) selBadge.textContent = `${Math.round(nextScale * 100)}%`;
      saveCardToDB(card);
    }

    // =========================================================================
    // 🖼️ 桌布自訂相片背景 & 背景縮放平移系統
    // =========================================================================
    let isDeskGlobalPinching = false;
    let _saveDeskBgTimer = null;
    let _lastZoomDisplayVal = null;
    let _deskGestureRafId = null;

    function saveDeskBgConfigToDBDebounced(delay = 280) {
      if (_saveDeskBgTimer) clearTimeout(_saveDeskBgTimer);
      _saveDeskBgTimer = setTimeout(() => {
        _saveDeskBgTimer = null;
        saveDeskBgConfigToDB();
      }, delay);
    }

    function applyDeskCardsTransformFast() {
      const cardsLayer = document.getElementById('deskCardsLayer');
      const chekiZoomVal = Math.round(deskBgConfig.zoom || 100);
      const chekiZoomRatio = (deskBgConfig.zoom || 100) / 100;
      const chekiPanX = deskBgConfig.panX || 0;
      const chekiPanY = deskBgConfig.panY || 0;
      if (cardsLayer) {
        if (chekiZoomRatio === 1 && chekiPanX === 0 && chekiPanY === 0) {
          cardsLayer.style.transformOrigin = '';
          cardsLayer.style.transform = '';
        } else {
          cardsLayer.style.transformOrigin = '0 0';
          cardsLayer.style.transform = `translate3d(${chekiPanX}px, ${chekiPanY}px, 0) scale(${chekiZoomRatio})`;
        }
      }
      if (chekiZoomVal !== _lastZoomDisplayVal) {
        _lastZoomDisplayVal = chekiZoomVal;
        const quickSlider = document.getElementById('deskBgQuickSlider');
        const zoomText = document.getElementById('deskBgZoomValueText');
        if (quickSlider) quickSlider.value = chekiZoomVal;
        if (zoomText) zoomText.textContent = `${chekiZoomVal}%`;
      }
    }

  function applyDeskBgVisuals() {
    const canvas = document.getElementById('deskCanvas');
    const customLayer = document.getElementById('deskCustomBgLayer');
    const customImg = document.getElementById('deskCustomBgImg');
    const dimmer = document.getElementById('deskCustomBgDimmer');
    const cardsLayer = document.getElementById('deskCardsLayer');
    if (!canvas) return;

    // 鎖定桌布外框不出現原生捲軸
    canvas.classList.remove('overflow-y-auto', 'touch-pan-y');
    canvas.classList.add('overflow-hidden', 'touch-none');
    canvas.scrollTop = 0;

    deskThemes.forEach(t => canvas.classList.remove(t));
    currentDeskThemeIdx = deskBgConfig.themeIdx || 0;

    // 1. 只讓 Cheki 卡片圖層跟隨雙指縮放與平移（純 GPU transform）
    applyDeskCardsTransformFast();

    // 2. 自訂背景圖片：獨立鎖定於桌布框內，絕對唔會跟隨 Cheki 放大縮小！
    const bgPhotoZoom = Math.max(100, deskBgConfig.bgPhotoZoom || 100);
    const bgPhotoPanX = deskBgConfig.bgPhotoPanX || 0;
    const bgPhotoPanY = deskBgConfig.bgPhotoPanY || 0;

    if (deskBgConfig.mode === 'custom' && deskBgConfig.customImage) {
      canvas.style.backgroundImage = 'none';
      if (customLayer) {
        customLayer.classList.remove('hidden', 'sticky');
        customLayer.classList.add('absolute', 'inset-0', 'w-full', 'h-full');
      }
      if (customImg) {
        if (customImg._appliedCustomBgSrc !== deskBgConfig.customImage) {
          customImg.src = deskBgConfig.customImage;
          customImg._appliedCustomBgSrc = deskBgConfig.customImage;
        }
        customImg.classList.remove('object-contain');
        customImg.classList.add('w-full', 'h-full', 'object-cover');

        // 支援在「自訂背景」內微調構圖，並強制鎖定四邊永遠 100% 貼合桌布不露白邊
        const bgScale = Math.max(1, bgPhotoZoom / 100);
        const cw = canvas.clientWidth || 360;
        const ch = canvas.clientHeight || 480;
        const maxPanX = (cw * (bgScale - 1)) / 2;
        const maxPanY = (ch * (bgScale - 1)) / 2;
        const lockedBgX = Math.min(maxPanX, Math.max(-maxPanX, bgPhotoPanX));
        const lockedBgY = Math.min(maxPanY, Math.max(-maxPanY, bgPhotoPanY));

        const objPosX = Math.min(100, Math.max(0, 50 - bgPhotoPanX * 0.2));
        const objPosY = Math.min(100, Math.max(0, 50 - bgPhotoPanY * 0.2));
        customImg.style.objectPosition = `${objPosX}% ${objPosY}%`;
        customImg.style.transformOrigin = 'center center';
        customImg.style.transform = `translate3d(${lockedBgX}px, ${lockedBgY}px, 0) scale(${bgScale})`;
      }
      if (dimmer) dimmer.style.backgroundColor = `rgba(0, 0, 0, ${(deskBgConfig.dim || 0) / 100})`;
      canvas.style.backgroundSize = '';
      canvas.style.backgroundPosition = '';
    } else {
      canvas.style.backgroundImage = '';
      canvas.classList.add(deskThemes[currentDeskThemeIdx]);
      if (customLayer) customLayer.classList.add('hidden');
      canvas.style.backgroundSize = '';
      canvas.style.backgroundPosition = '';
    }

    // 3. 更新工具列與自訂背景視窗的滑桿數值顯示
    const cardScalePct = Math.round(deskBgConfig.defaultCardScale || 100);
    if (document.getElementById('deskAllCardsScaleSlider')) document.getElementById('deskAllCardsScaleSlider').value = cardScalePct;
    if (document.getElementById('deskAllCardsScaleText')) document.getElementById('deskAllCardsScaleText').textContent = `${cardScalePct}%`;

    const modalZoomSlider = document.getElementById('modalBgZoomSlider');
    if (modalZoomSlider) {
      modalZoomSlider.min = '100';
      modalZoomSlider.max = '300';
      modalZoomSlider.value = Math.round(bgPhotoZoom);
    }
    if (document.getElementById('modalBgZoomLabel')) document.getElementById('modalBgZoomLabel').textContent = `${Math.round(bgPhotoZoom)}%`;
    if (document.getElementById('modalBgPanXSlider')) document.getElementById('modalBgPanXSlider').value = bgPhotoPanX;
    if (document.getElementById('modalBgPanYSlider')) document.getElementById('modalBgPanYSlider').value = bgPhotoPanY;
    if (document.getElementById('modalBgDimSlider')) document.getElementById('modalBgDimSlider').value = deskBgConfig.dim || 0;
    if (document.getElementById('modalBgDimLabel')) document.getElementById('modalBgDimLabel').textContent = `${deskBgConfig.dim || 0}%`;

    // 4. 綁定桌布雙指捏合與單指平移手勢（RAF 節流 + 純 GPU transform，不重繪背景！）
    if (!canvas._pinchBound) {
      canvas._pinchBound = true;
      let startDist = 0, initZoom = 100, initPanX = 0, initPanY = 0, worldMidX = 0, worldMidY = 0;
      let isBgPanning = false, bgStartX = 0, bgStartY = 0;
      let cachedCanvasRect = null;
      let didMarkInteracting = false;

      const beginInteracting = () => {
        if (didMarkInteracting) return;
        didMarkInteracting = true;
        canvas.classList.add('desk-interacting');
        const layer = document.getElementById('deskCardsLayer');
        if (layer) layer.style.willChange = 'transform';
      };

      const endInteracting = () => {
        if (!didMarkInteracting) return;
        didMarkInteracting = false;
        canvas.classList.remove('desk-interacting');
        const layer = document.getElementById('deskCardsLayer');
        if (layer) layer.style.willChange = 'auto';
      };

      const scheduleTransformFrame = () => {
        if (_deskGestureRafId != null) return;
        const run = () => {
          _deskGestureRafId = null;
          applyDeskCardsTransformFast();
        };
        if (typeof requestAnimationFrame === 'function') {
          _deskGestureRafId = requestAnimationFrame(run);
        } else {
          run();
        }
      };

      canvas.addEventListener('touchstart', (e) => {
        cachedCanvasRect = canvas.getBoundingClientRect();
        if (e.touches.length === 2) {
          isDeskGlobalPinching = true;
          isBgPanning = false;
          beginInteracting();
          e.preventDefault();
          e.stopPropagation();
          const t1 = e.touches[0], t2 = e.touches[1];
          startDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || 1;
          initZoom = deskBgConfig.zoom || 100;
          initPanX = deskBgConfig.panX || 0;
          initPanY = deskBgConfig.panY || 0;
          const midX = ((t1.clientX + t2.clientX) / 2) - cachedCanvasRect.left;
          const midY = ((t1.clientY + t2.clientY) / 2) - cachedCanvasRect.top;
          const initScale = initZoom / 100;
          worldMidX = (midX - initPanX) / initScale;
          worldMidY = (midY - initPanY) / initScale;
        } else if (e.touches.length === 1 && !e.target.closest('.desk-card-node')) {
          isBgPanning = true;
          bgStartX = e.touches[0].clientX;
          bgStartY = e.touches[0].clientY;
          initPanX = deskBgConfig.panX || 0;
          initPanY = deskBgConfig.panY || 0;
        }
      }, { passive: false, capture: true });

      canvas.addEventListener('touchmove', (e) => {
        if (isDeskGlobalPinching && e.touches.length === 2) {
          e.preventDefault();
          e.stopPropagation();
          const rect = cachedCanvasRect || canvas.getBoundingClientRect();
          const t1 = e.touches[0], t2 = e.touches[1];
          const curDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || 1;
          const newZoom = Math.min(300, Math.max(20, Math.round(initZoom * (curDist / startDist))));
          const newScale = newZoom / 100;
          const curMidX = ((t1.clientX + t2.clientX) / 2) - rect.left;
          const curMidY = ((t1.clientY + t2.clientY) / 2) - rect.top;

          deskBgConfig.zoom = newZoom;
          deskBgConfig.panX = Math.round(curMidX - worldMidX * newScale);
          deskBgConfig.panY = Math.round(curMidY - worldMidY * newScale);
          scheduleTransformFrame();
        } else if (isBgPanning && e.touches.length === 1 && !isDeskGlobalPinching) {
          const dx = e.touches[0].clientX - bgStartX;
          const dy = e.touches[0].clientY - bgStartY;
          if (Math.hypot(dx, dy) > 4) {
            beginInteracting();
            e.preventDefault();
            deskBgConfig.panX = Math.round(initPanX + dx);
            deskBgConfig.panY = Math.round(initPanY + dy);
            scheduleTransformFrame();
          }
        }
      }, { passive: false, capture: true });

      const endTouch = (e) => {
        let shouldSync = false;
        if (!e.touches || e.touches.length < 2) {
          if (isDeskGlobalPinching) {
            setTimeout(() => { isDeskGlobalPinching = false; }, 120);
            shouldSync = true;
          }
        }
        if (!e.touches || e.touches.length === 0) {
          if (isBgPanning) {
            isBgPanning = false;
            shouldSync = true;
          }
          cachedCanvasRect = null;
        }
        if (shouldSync) {
          if (_deskGestureRafId != null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(_deskGestureRafId);
            _deskGestureRafId = null;
          }
          applyDeskCardsTransformFast();
          endInteracting();
          if (typeof window.syncDeskViewportNow === 'function') window.syncDeskViewportNow();
          saveDeskBgConfigToDBDebounced(150);
        }
      };
      canvas.addEventListener('touchend', endTouch, { capture: true });
      canvas.addEventListener('touchcancel', endTouch, { capture: true });
    }

    }

  function onDeskBgZoomChange(val) {
      const modal = document.getElementById('deskBgModal');
      const isModalOpen = modal && !modal.classList.contains('hidden');
      if (isModalOpen) {
        // 在「🖼️ 自訂背景」視窗內拉動滑桿：只調整背景圖片本身的放大比例（最小鎖定 100% 填滿桌布）
        deskBgConfig.bgPhotoZoom = Math.min(300, Math.max(100, Number(val) || 100));
        applyDeskBgVisuals();
      } else {
        // 在主畫面工具列拉動：調整桌布上的 Cheki 視野縮放
        deskBgConfig.zoom = Math.min(300, Math.max(20, Number(val) || 100));
        applyDeskCardsTransformFast();
        if (typeof window.scheduleDeskViewportSync === 'function') window.scheduleDeskViewportSync();
      }
      saveDeskBgConfigToDBDebounced(280);
    }

    function stepDeskBgZoom(delta) {
      const next = Math.min(300, Math.max(20, (deskBgConfig.zoom || 100) + delta));
      deskBgConfig.zoom = next;
      applyDeskCardsTransformFast();
      if (typeof window.scheduleDeskViewportSync === 'function') window.scheduleDeskViewportSync();
      saveDeskBgConfigToDBDebounced(280);
    }

    function onDeskBgPanChange() {
      const px = Number(document.getElementById('modalBgPanXSlider')?.value || 0);
      const py = Number(document.getElementById('modalBgPanYSlider')?.value || 0);
      deskBgConfig.bgPhotoPanX = px;
      deskBgConfig.bgPhotoPanY = py;
      applyDeskBgVisuals();
      saveDeskBgConfigToDBDebounced(280);
    }

    function onDeskBgDimChange(val) {
      deskBgConfig.dim = Number(val) || 0;
      applyDeskBgVisuals();
      saveDeskBgConfigToDBDebounced(280);
    }

    function resetDeskBgTransform() {
      const modal = document.getElementById('deskBgModal');
      const isModalOpen = modal && !modal.classList.contains('hidden');
      if (isModalOpen) {
        deskBgConfig.bgPhotoZoom = 100;
        deskBgConfig.bgPhotoPanX = 0;
        deskBgConfig.bgPhotoPanY = 0;
        applyDeskBgVisuals();
      } else {
        deskBgConfig.zoom = 100;
        deskBgConfig.panX = 0;
        deskBgConfig.panY = 0;
        applyDeskCardsTransformFast();
        if (typeof window.scheduleDeskViewportSync === 'function') window.scheduleDeskViewportSync();
      }
      saveDeskBgConfigToDBDebounced(200);
    }

    function handleDeskCustomBgUpload(e) {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const maxSide = 2000;
          let w = img.width, h = img.height;
          if (w > maxSide || h > maxSide) {
            if (w > h) { h = Math.round(h * (maxSide / w)); w = maxSide; }
            else { w = Math.round(w * (maxSide / h)); h = maxSide; }
          }
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);
          deskBgConfig.customImage = c.toDataURL('image/jpeg', 0.92);
          deskBgConfig.mode = 'custom';
          deskBgConfig.bgPhotoZoom = 100;
          deskBgConfig.bgPhotoPanX = 0;
          deskBgConfig.bgPhotoPanY = 0;
          applyDeskBgVisuals();
          saveDeskBgConfigToDB();
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    }

    let _prevToolbarCollapsedBeforeBgModal = null;

    function openDeskBgModal() {
      const modal = document.getElementById('deskBgModal');
      const card = modal?.firstElementChild;
      if (!modal || !card) return;

      // 1. 暫時自動收起桌布上方工具列，讓桌布升到畫面頂部方便即時預覽
      if (typeof window.deskToolsCollapsed === 'boolean' && typeof window.applyDeskToolbarCollapseUI === 'function') {
        _prevToolbarCollapsedBeforeBgModal = window.deskToolsCollapsed;
        if (!window.deskToolsCollapsed) {
          window.deskToolsCollapsed = true;
          window.applyDeskToolbarCollapseUI();
        }
      }

      // 2. 改為「無黑幕遮罩 + 貼底緊湊抽屜」
      modal.className = 'fixed inset-0 z-[75] bg-transparent flex items-end justify-center p-2 pb-3 pointer-events-none';
      card.className = 'bg-white/95 backdrop-blur-md w-full max-w-md rounded-3xl neo-box p-3 space-y-2 max-h-[48vh] overflow-y-auto pointer-events-auto transition-opacity duration-150 shadow-2xl';

      // 3. 手指按住滑桿調整參數時，面板自動變透明 (15%)，100% 睇清背後桌布！
      if (!card._livePreviewBound) {
        card._livePreviewBound = true;
        const setGhostMode = (isGhost) => {
          card.style.opacity = isGhost ? '0.15' : '1';
        };
        card.querySelectorAll('input[type="range"]').forEach(slider => {
          slider.addEventListener('pointerdown', () => setGhostMode(true));
          slider.addEventListener('touchstart', () => setGhostMode(true), { passive: true });
          slider.addEventListener('pointerup', () => setGhostMode(false));
          slider.addEventListener('pointercancel', () => setGhostMode(false));
          slider.addEventListener('touchend', () => setGhostMode(false));
          slider.addEventListener('change', () => setGhostMode(false));
        });
      }

      applyDeskBgVisuals();
      document.getElementById('pickChekiAsBgBox')?.classList.add('hidden');
      modal.classList.remove('hidden');
    }

    function closeDeskBgModal() {
      const modal = document.getElementById('deskBgModal');
      if (modal) {
        modal.classList.add('hidden');
        if (modal.firstElementChild) modal.firstElementChild.style.opacity = '1';
      }
      if (_prevToolbarCollapsedBeforeBgModal !== null && typeof window.applyDeskToolbarCollapseUI === 'function') {
        window.deskToolsCollapsed = _prevToolbarCollapsedBeforeBgModal;
        _prevToolbarCollapsedBeforeBgModal = null;
        window.applyDeskToolbarCollapseUI();
      }
    }

    function togglePickChekiAsBgList() {
      const box = document.getElementById('pickChekiAsBgBox');
      box.classList.toggle('hidden');
      if (!box.classList.contains('hidden')) {
        if (cards.length === 0) {
          box.innerHTML = `<div class="col-span-4 text-center py-4 text-xs text-zinc-400 font-bold">目前尚無已儲存的 Cheki</div>`;
        } else {
          box.innerHTML = cards.map(c => {
            const thumbSrc = (typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c?.image || ''));
            return `
            <div onclick="setExistingChekiAsDeskBg(${Number(c.id) || 0})" class="cursor-pointer rounded-lg border-2 border-transparent hover:border-cheki-accent bg-white p-1 flex items-center justify-center aspect-[3/4]">
              <img src="${escHtml(thumbSrc)}" data-thumb-card-id="${escHtml(c.id)}" loading="lazy" decoding="async" draggable="false" class="max-h-full max-w-full object-contain pointer-events-none">
            </div>
          `;
          }).join('');
        }
      }
    }

    function setExistingChekiAsDeskBg(cardId) {
      const card = cards.find(c => c.id === cardId);
      if (!card) return;
      const applyBg = (fullImg) => {
        if (!fullImg) return;
        deskBgConfig.customImage = fullImg;
        deskBgConfig.mode = 'custom';
        deskBgConfig.bgPhotoZoom = 115;
        deskBgConfig.bgPhotoPanX = 0;
        deskBgConfig.bgPhotoPanY = 0;
        applyDeskBgVisuals();
        saveDeskBgConfigToDB();
      };
      if (card.image) {
        applyBg(card.image);
      } else if (card.hasExternalImage && typeof window.getCardFullImage === 'function') {
        window.getCardFullImage(card).then(applyBg);
      }
    }

    function selectPresetDeskTheme(idx) {
      deskBgConfig.mode = 'preset';
      deskBgConfig.themeIdx = idx;
      currentDeskThemeIdx = idx;
      applyDeskBgVisuals();
      saveDeskBgConfigToDB();
    }

    function cycleDeskTheme() {
      deskBgConfig.mode = 'preset';
      currentDeskThemeIdx = ((deskBgConfig.themeIdx || 0) + 1) % deskThemes.length;
      deskBgConfig.themeIdx = currentDeskThemeIdx;
      applyDeskBgVisuals();
      saveDeskBgConfigToDB();
    }

    // =========================================================================
    // 📍 互動地圖選點與場地搜尋功能
    // =========================================================================
    function renderQuickVenuePills() {
      const box = document.getElementById('quickVenuePills');
      if (!box) return;
      const customVenues = [];
      cards.forEach(c => {
        if (c.locationName && typeof c.lat === 'number' && typeof c.lng === 'number') {
          if (!PRESET_VENUES.some(p => p.name === c.locationName) && !customVenues.some(v => v.name === c.locationName)) {
            customVenues.push({ name: c.locationName, lat: c.lat, lng: c.lng });
          }
        }
      });
      const allVenues = [...customVenues, ...PRESET_VENUES];
      box.innerHTML = allVenues.map((v, idx) => `
        <button type="button" onclick="selectPresetVenue(${idx})" data-lat="${v.lat}" data-lng="${v.lng}" data-name="${escHtml(v.name)}" class="venue-pill-btn px-2.5 py-0.5 rounded-full bg-white border border-blue-300 text-[10px] font-black text-blue-900 shrink-0 hover:bg-blue-100">
          📍 ${escHtml(v.name)}
        </button>
      `).join('');
    }

    function selectPresetVenue(idx) {
      const btns = document.querySelectorAll('.venue-pill-btn');
      const btn = btns[idx];
      if (!btn) return;
      const name = btn.dataset.name;
      const lat = parseFloat(btn.dataset.lat);
      const lng = parseFloat(btn.dataset.lng);
      document.getElementById('cardLocationInput').value = name;
      setEditLocationPin(lat, lng, true);
    }

    function toggleEditMapPicker(forceShow) {
      const wrapper = document.getElementById('editMapWrapper');
      const btn = document.getElementById('toggleMapBtn');
      const willShow = typeof forceShow === 'boolean' ? forceShow : wrapper.classList.contains('hidden');
      wrapper.classList.toggle('hidden', !willShow);
      btn.textContent = willShow ? '🗺️ 收起地圖' : '🗺️ 開啟地圖選點';

      if (willShow) {
        setTimeout(() => {
          initOrUpdateEditMap();
        }, 80);
      }
    }

    function initOrUpdateEditMap() {
      const defaultLat = typeof editingLat === 'number' ? editingLat : 35.6812;
      const defaultLng = typeof editingLng === 'number' ? editingLng : 139.7671;

      if (!editMapInstance) {
        editMapInstance = L.map('editPickerMap').setView([defaultLat, defaultLng], 12);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '© OpenStreetMap'
        }).addTo(editMapInstance);

        editMapInstance.on('click', (e) => {
          setEditLocationPin(e.latlng.lat, e.latlng.lng, false);
        });
      } else {
        editMapInstance.invalidateSize();
        editMapInstance.setView([defaultLat, defaultLng], typeof editingLat === 'number' ? 15 : 11);
      }

      if (typeof editingLat === 'number' && typeof editingLng === 'number') {
        setEditLocationPin(editingLat, editingLng, false);
      }
    }

    function setEditLocationPin(lat, lng, openMapIfNeeded = true) {
      editingLat = Math.round(lat * 100000) / 100000;
      editingLng = Math.round(lng * 100000) / 100000;

      if (openMapIfNeeded) {
        toggleEditMapPicker(true);
      }

      setTimeout(() => {
        if (editMapInstance) {
          editMapInstance.invalidateSize();
          if (editMapMarker) {
            editMapMarker.setLatLng([editingLat, editingLng]);
          } else {
            editMapMarker = L.marker([editingLat, editingLng]).addTo(editMapInstance);
          }
          editMapInstance.setView([editingLat, editingLng], 15);
        }
        const coordText = document.getElementById('editCoordsText');
        if (coordText) {
          coordText.textContent = `✅ 已標示座標：${editingLat}, ${editingLng}`;
        }
      }, 100);
    }

    function clearEditLocationPin() {
      editingLat = null;
      editingLng = null;
      if (editMapInstance && editMapMarker) {
        editMapInstance.removeLayer(editMapMarker);
        editMapMarker = null;
      }
      const coordText = document.getElementById('editCoordsText');
      if (coordText) coordText.textContent = '👆 直接點擊地圖任意位置即可放置標記大頭針';
    }

    async function searchPlaceOnMap() {
      const q = (document.getElementById('cardLocationInput').value || '').trim();
      if (!q) {
        alert('請先輸入場地或城市名稱（例如：福岡、KANDA SQUARE HALL）！');
        return;
      }
      const preset = PRESET_VENUES.find(v => v.name.toLowerCase().includes(q.toLowerCase()) || q.toLowerCase().includes(v.name.split(' ')[0].toLowerCase()));
      if (preset) {
        setEditLocationPin(preset.lat, preset.lng, true);
        return;
      }
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=1`);
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          const lat = parseFloat(data[0].lat);
          const lon = parseFloat(data[0].lon);
          setEditLocationPin(lat, lon, true);
        } else {
          toggleEditMapPicker(true);
          alert('找不到完全符合的地名，已為你開啟地圖，你可以直接在地圖上點一下標示位置！');
        }
      } catch (err) {
        toggleEditMapPicker(true);
      }
    }

    function locateCurrentGPS() {
      if (!navigator.geolocation) {
        alert('你的瀏覽器不支援 GPS 定位');
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setEditLocationPin(pos.coords.latitude, pos.coords.longitude, true);
          if (!document.getElementById('cardLocationInput').value.trim()) {
            document.getElementById('cardLocationInput').value = '目前位置';
          }
        },
        () => {
          alert('無法取得目前 GPS 位置，請確認已允許位置權限，或直接使用地圖點選。');
        }
      );
    }

    function classifyChekiDimension(widthPx, heightPx) {
      if (!widthPx || !heightPx) return '自訂尺寸';
      const ratio = widthPx / heightPx;
      if (ratio >= 0.52 && ratio <= 0.75) return `標準直向 Cheki (${Math.round(widthPx)}×${Math.round(heightPx)}px)`;
      if (ratio >= 1.32 && ratio <= 1.85) return `標準橫向 Cheki (${Math.round(widthPx)}×${Math.round(heightPx)}px)`;
      if (ratio > 0.75 && ratio < 1.32) return `方形 Square Cheki (${Math.round(widthPx)}×${Math.round(heightPx)}px)`;
      return `超清自訂尺寸 (${Math.round(widthPx)}×${Math.round(heightPx)}px)`;
    }

    window._lastChekiDbError = null;
    let _mainDbOpenPromise = null;
    let _lastDbErrorAlertKey = '';
    let _lastDbErrorAlertAt = 0;

    window.reportIndexedDBError = function(err, actionLabel = '寫入資料', opts = {}) {
      const errObj = err || new Error('IndexedDB 發生未知錯誤');
      window._lastChekiDbError = errObj;
      console.error('[ChekiPocket DB]', actionLabel, errObj);

      if (opts && opts.silent) return;
      const errName = errObj.name || 'DBError';
      const errMsg = String(errObj.message || '');
      const isQuota = errName === 'QuotaExceededError' || /quota/i.test(errMsg);
      const isBlocked = errName === 'BlockedError' || /blocked/i.test(errMsg);

      const now = Date.now();
      const throttleKey = `${errName}|${actionLabel}`;
      if (!opts?.force && throttleKey === _lastDbErrorAlertKey && (now - _lastDbErrorAlertAt) < 3000) {
        return;
      }
      _lastDbErrorAlertKey = throttleKey;
      _lastDbErrorAlertAt = now;

      let msg = '';
      if (isQuota) {
        msg = `⚠️ 裝置儲存空間不足，「${actionLabel}」未能寫入本機資料庫！請先備份並清理修圖暫存或刪除舊相。`;
      } else if (isBlocked) {
        msg = `⚠️ 偵測到另一個分頁正在鎖定本機資料庫，「${actionLabel}」暫時受阻，請關閉其他重複分頁後再試。`;
      } else {
        msg = `⚠️ 本機資料庫「${actionLabel}」失敗（${errName}），請重新整理或檢查瀏覽器儲存權限。`;
      }

      if (typeof document !== 'undefined' && document.body) {
        let banner = document.getElementById('chekiDbErrorBanner');
        if (!banner) {
          banner = document.createElement('div');
          banner.id = 'chekiDbErrorBanner';
          banner.className = 'fixed top-2 left-1/2 -translate-x-1/2 z-[150] w-[94vw] max-w-md rounded-2xl border-2 border-zinc-900 bg-rose-50 text-zinc-900 shadow-2xl p-3 flex items-start gap-2';
          banner.innerHTML = `
            <div class="flex-1 text-xs font-black leading-snug" id="chekiDbErrorBannerText"></div>
            <button type="button" onclick="document.getElementById('chekiDbErrorBanner')?.remove(); if(typeof openBackupModal==='function') openBackupModal();" class="px-2 py-1 rounded-xl bg-amber-200 border border-zinc-900 text-[10px] font-black shrink-0">📦 備份／清理空間</button>
            <button type="button" onclick="document.getElementById('chekiDbErrorBanner')?.remove();" class="w-6 h-6 rounded-full bg-white border border-zinc-900 text-[11px] font-black shrink-0 flex items-center justify-center">✕</button>
          `;
          document.body.appendChild(banner);
        }
        const txtEl = document.getElementById('chekiDbErrorBannerText');
        if (txtEl) txtEl.textContent = msg;
      }

      if (typeof window.showChekiToast === 'function') {
        window.showChekiToast(msg, 4500);
      }
    };

    // --- IndexedDB v2 分離儲存引擎（主資料表瘦身 + 原圖獨立 cardImages + 逐張縮圖 cardThumbs + 有界 LRU 快取） ---
    const EXTERNAL_IMAGE_MIN_CHARS = 32000;
    const FULL_IMG_LRU_MAX = 12;
    const V1_MIGRATION_CHUNK = 20;
    const _fullImageLruMap = new Map();
    let _v1MigrationRunning = false;
    let _v1MigrationScheduled = false;

    window.computeCardImageSig = function(imgStr) {
      if (!imgStr || typeof imgStr !== 'string') return '';
      return `${imgStr.length}_${imgStr.slice(-48)}`;
    };

    window.computeCloudImageSig = function(imgStr) {
      if (!imgStr || typeof imgStr !== 'string') return '';
      const len = imgStr.length;
      let h = 2166136261;
      const step = Math.max(1, Math.floor(len / 512));
      for (let i = 0; i < len; i += step) {
        h ^= imgStr.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return `${len}_${(h >>> 0).toString(16)}`;
    };

    window.shouldExternalizeCardImage = function(imgStr) {
      return typeof imgStr === 'string' && imgStr.startsWith('data:') && imgStr.length >= EXTERNAL_IMAGE_MIN_CHARS;
    };

    window.hasCardImagesStore = function() {
      return Boolean(db && db.objectStoreNames && db.objectStoreNames.contains('cardImages'));
    };

    window.hasCardThumbsStore = function() {
      return Boolean(db && db.objectStoreNames && db.objectStoreNames.contains('cardThumbs'));
    };

    window.cacheFullImageRecordInLru = function(id, record) {
      if (id == null || !record) return;
      _fullImageLruMap.delete(id);
      _fullImageLruMap.set(id, record);
      while (_fullImageLruMap.size > FULL_IMG_LRU_MAX) {
        const oldestKey = _fullImageLruMap.keys().next().value;
        _fullImageLruMap.delete(oldestKey);
      }
    };

    window.evictFullImageLru = function(id) {
      if (id == null) {
        _fullImageLruMap.clear();
        return;
      }
      _fullImageLruMap.delete(id);
    };

    window.getFullImageLruSize = function() {
      return _fullImageLruMap.size;
    };

    window.splitCardForStorage = function(card) {
      if (!card || !window.shouldExternalizeCardImage(card.image)) {
        return { externalized: false, slimCard: card, imageRecord: null };
      }
      const imageSig = window.computeCardImageSig(card.image);
      const cloudImageSig = window.computeCloudImageSig(card.image);
      const imageBytes = Math.round(card.image.length * 0.75);
      const distinctBase = (card.baseImage && typeof card.baseImage === 'string' && card.baseImage !== card.image) ? card.baseImage : '';
      const uncropped = (card.uncroppedImage && typeof card.uncroppedImage === 'string') ? card.uncroppedImage : '';
      const preRem = (card.preRemasterOriginal && typeof card.preRemasterOriginal === 'string') ? card.preRemasterOriginal : '';
      const redundantBytes = Math.round(((distinctBase ? distinctBase.length : 0) + (uncropped ? uncropped.length : 0) + (preRem ? preRem.length : 0)) * 0.75);

      const slimCard = {
        ...card,
        image: '',
        hasExternalImage: true,
        imageSig,
        cloudImageSig,
        imageBytes,
        hasBaseImage: Boolean(distinctBase),
        redundantBytes
      };
      delete slimCard.baseImage;
      delete slimCard.uncroppedImage;
      delete slimCard.preRemasterOriginal;

      const imageRecord = {
        id: card.id,
        image: card.image,
        imageSig,
        cloudImageSig
      };
      if (distinctBase) imageRecord.baseImage = distinctBase;
      if (uncropped) imageRecord.uncroppedImage = uncropped;
      if (preRem) imageRecord.preRemasterOriginal = preRem;

      return { externalized: true, slimCard, imageRecord };
    };

    window.applySlimFieldsToCardInMemory = function(card, slimCard) {
      if (!card || !slimCard) return;
      card.image = '';
      card.hasExternalImage = true;
      card.imageSig = slimCard.imageSig;
      card.cloudImageSig = slimCard.cloudImageSig;
      card.imageBytes = slimCard.imageBytes;
      card.hasBaseImage = Boolean(slimCard.hasBaseImage);
      card.redundantBytes = Number(slimCard.redundantBytes) || 0;
      delete card.baseImage;
      delete card.uncroppedImage;
      delete card.preRemasterOriginal;
    };

    window.getCardImageRecord = async function(cardOrId, opts = {}, _retried = false) {
      const isObj = Boolean(cardOrId && typeof cardOrId === 'object');
      const card = isObj ? cardOrId : cards.find(c => c && c.id === cardOrId);
      const id = isObj ? cardOrId.id : cardOrId;
      if (id == null) return null;

      if (card && typeof card.image === 'string' && card.image && !card.image.startsWith('blob:')) {
        return {
          id,
          image: card.image,
          baseImage: card.baseImage || '',
          uncroppedImage: card.uncroppedImage || '',
          preRemasterOriginal: card.preRemasterOriginal || '',
          imageSig: card.imageSig || window.computeCardImageSig(card.image),
          cloudImageSig: card.cloudImageSig || window.computeCloudImageSig(card.image)
        };
      }

      if (_fullImageLruMap.has(id)) {
        const cached = _fullImageLruMap.get(id);
        if (!opts || !opts.bypassLru) {
          _fullImageLruMap.delete(id);
          _fullImageLruMap.set(id, cached);
        }
        return cached;
      }

      try {
        await window.ensureMainDBReady();
      } catch (_) {
        return null;
      }
      if (!window.hasCardImagesStore()) return null;

      const res = await new Promise((resolve) => {
        let settled = false;
        const done = (val) => {
          if (settled) return;
          settled = true;
          resolve(val);
        };
        try {
          const tx = db.transaction('cardImages', 'readonly');
          const req = tx.objectStore('cardImages').get(id);
          req.onsuccess = () => done(req.result || null);
          req.onerror = () => done(null);
          tx.onerror = () => done(null);
          tx.onabort = () => done(null);
        } catch (err) {
          if (err && err.name === 'InvalidStateError' && !_retried) {
            db = null;
            return done('RETRY');
          }
          done(null);
        }
      });

      if (res === 'RETRY') {
        return window.getCardImageRecord(cardOrId, opts, true);
      }
      if (res && (!opts || !opts.bypassLru)) {
        window.cacheFullImageRecordInLru(id, res);
      }
      return res;
    };

    window.getCardFullImage = async function(cardOrId, opts = {}) {
      if (cardOrId && typeof cardOrId === 'object' && typeof cardOrId.image === 'string' && cardOrId.image && !cardOrId.image.startsWith('blob:')) {
        return cardOrId.image;
      }
      const rec = await window.getCardImageRecord(cardOrId, opts);
      return (rec && rec.image) || '';
    };

    window.cleanExternalCardImageRedundancies = async function(externalCards, opts = {}) {
      if (!Array.isArray(externalCards) || externalCards.length === 0) return 0;
      await window.ensureMainDBReady();
      if (!window.hasCardImagesStore()) return 0;

      const updatedMetaList = [];
      const cleanedIds = [];
      const ok = await window.runMainDbTx(['cards', 'cardImages'], 'readwrite', (tx) => {
        const cardsStore = tx.objectStore('cards');
        const imgStore = tx.objectStore('cardImages');
        externalCards.forEach(c => {
          if (!c || c.id == null) return;
          const getReq = imgStore.get(c.id);
          getReq.onsuccess = () => {
            const rec = getReq.result;
            if (rec && rec.image) {
              const cleanedRec = {
                id: rec.id,
                image: rec.image,
                imageSig: rec.imageSig || c.imageSig || window.computeCardImageSig(rec.image),
                cloudImageSig: rec.cloudImageSig || c.cloudImageSig || window.computeCloudImageSig(rec.image)
              };
              imgStore.put(cleanedRec);
            }
            const slimCopy = {
              ...c,
              image: '',
              hasExternalImage: true,
              hasBaseImage: false,
              redundantBytes: 0,
              filterConfig: createNeutralFilterConfig()
            };
            delete slimCopy.baseImage;
            delete slimCopy.uncroppedImage;
            delete slimCopy.preRemasterOriginal;
            cardsStore.put(slimCopy);
            updatedMetaList.push({ orig: c, slim: slimCopy });
            cleanedIds.push(c.id);
          };
        });
      }, { actionLabel: '清理外部修圖暫存', strict: Boolean(opts && opts.strict) });

      if (ok) {
        cleanedIds.forEach(id => window.evictFullImageLru(id));
        updatedMetaList.forEach(({ orig, slim }) => {
          orig.hasBaseImage = false;
          orig.redundantBytes = 0;
          orig.filterConfig = slim.filterConfig;
        });
      }
      return ok ? cleanedIds.length : 0;
    };

    window.runLegacyV1CardMigrationNow = async function() {
      if (_v1MigrationRunning) return { migrated: 0, aborted: false, skipped: true };
      const pending = cards.filter(c => c && c.id != null && window.shouldExternalizeCardImage(c.image));
      if (pending.length === 0) return { migrated: 0, aborted: false };
      try {
        await window.ensureMainDBReady();
      } catch (_) {
        return { migrated: 0, aborted: true };
      }
      if (!window.hasCardImagesStore()) return { migrated: 0, aborted: true };

      _v1MigrationRunning = true;
      let migrated = 0;
      let aborted = false;
      try {
        while (true) {
          const batch = [];
          for (let i = 0; i < cards.length && batch.length < V1_MIGRATION_CHUNK; i++) {
            const c = cards[i];
            if (!c || c.id == null || !window.shouldExternalizeCardImage(c.image)) continue;
            const split = window.splitCardForStorage(c);
            if (split.externalized) {
              batch.push({ origCard: c, origSig: split.slimCard.imageSig, split });
            }
          }
          if (batch.length === 0) break;

          const ok = await window.runMainDbTx(['cards', 'cardImages'], 'readwrite', (tx) => {
            const imgStore = tx.objectStore('cardImages');
            const cardsStore = tx.objectStore('cards');
            batch.forEach(({ split }) => {
              imgStore.put(split.imageRecord);
              cardsStore.put(split.slimCard);
            });
          }, { actionLabel: '背景升級相片儲存架構', silent: true });

          if (!ok) {
            aborted = true;
            break;
          }

          batch.forEach(({ origCard, origSig, split }) => {
            const curIdx = cards.indexOf(origCard);
            if (curIdx > -1 && cards[curIdx].image && window.computeCardImageSig(cards[curIdx].image) === origSig) {
              window.applySlimFieldsToCardInMemory(cards[curIdx], split.slimCard);
              migrated++;
            }
          });

          await new Promise(r => setTimeout(r, 40));
        }
      } finally {
        _v1MigrationRunning = false;
      }
      return { migrated, aborted };
    };

    window.scheduleLegacyV1CardMigration = function(delayMs = 600) {
      if (_v1MigrationScheduled || _v1MigrationRunning) return;
      if (!Array.isArray(cards) || !cards.some(c => c && window.shouldExternalizeCardImage(c.image))) return;
      _v1MigrationScheduled = true;
      setTimeout(() => {
        _v1MigrationScheduled = false;
        window.runLegacyV1CardMigrationNow();
      }, delayMs);
    };

    window.ensureMainDBReady = function() {
      if (db) return Promise.resolve(db);
      if (_mainDbOpenPromise) return _mainDbOpenPromise;

      _mainDbOpenPromise = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
          _mainDbOpenPromise = null;
          const err = new Error('此瀏覽器環境不支援 IndexedDB 本機儲存');
          window.reportIndexedDBError(err, '開啟本機資料庫');
          return reject(err);
        }
        try {
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = (e) => {
            const d = e.target.result;
            if (!d.objectStoreNames.contains('cards')) d.createObjectStore('cards', { keyPath: 'id' });
            if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'key' });
            if (!d.objectStoreNames.contains('cardImages')) d.createObjectStore('cardImages', { keyPath: 'id' });
            if (!d.objectStoreNames.contains('cardThumbs')) d.createObjectStore('cardThumbs', { keyPath: 'id' });
          };
          req.onblocked = () => {
            window.reportIndexedDBError(
              Object.assign(new Error('IndexedDB upgrade blocked by another tab'), { name: 'BlockedError' }),
              '開啟本機資料庫'
            );
          };
          req.onsuccess = (e) => {
            db = e.target.result;
            db.onversionchange = () => {
              try { db.close(); } catch (_) {}
              db = null;
            };
            db.onclose = () => { db = null; };
            _mainDbOpenPromise = null;
            resolve(db);
          };
          req.onerror = () => {
            _mainDbOpenPromise = null;
            const err = req.error || new Error('無法開啟本機資料庫');
            window.reportIndexedDBError(err, '開啟本機資料庫');
            reject(err);
          };
        } catch (err) {
          _mainDbOpenPromise = null;
          window.reportIndexedDBError(err, '開啟本機資料庫');
          reject(err);
        }
      });

      return _mainDbOpenPromise;
    };

    window.runMainDbTx = async function(storeNames, mode, executor, opts = {}, _retried = false) {
      const { actionLabel = '資料庫讀寫', strict = false, silent = false } = opts || {};
      try {
        await window.ensureMainDBReady();
      } catch (err) {
        if (!silent) window.reportIndexedDBError(err, actionLabel);
        if (strict) throw err;
        return false;
      }

      const res = await new Promise((resolve, reject) => {
        let settled = false;
        const fail = (err, canRetry = false) => {
          if (settled) return;
          settled = true;
          if (canRetry) return resolve('RETRY');
          const finalErr = err || new Error('IndexedDB 交易已中止（可能儲存空間不足）');
          if (!silent) window.reportIndexedDBError(finalErr, actionLabel);
          if (strict) reject(finalErr);
          else resolve(false);
        };
        try {
          const tx = db.transaction(storeNames, mode);
          tx.oncomplete = () => {
            if (!settled) {
              settled = true;
              resolve(true);
            }
          };
          tx.onerror = () => fail(tx.error || new Error('IndexedDB 交易失敗'));
          tx.onabort = () => fail(tx.error || new Error('IndexedDB 交易已中止（可能儲存空間不足）'));
          executor(tx, (err) => fail(err));
        } catch (err) {
          if (err && err.name === 'InvalidStateError' && !_retried) {
            db = null;
            return fail(err, true);
          }
          fail(err);
        }
      });

      if (res === 'RETRY') {
        return window.runMainDbTx(storeNames, mode, executor, opts, true);
      }
      return res;
    };

    async function initDB() {
      await window.ensureMainDBReady();
      await window.loadDataFromDB();
      return db;
    }

    async function loadDataFromDB(_retried = false) {
      if (!db) {
        try {
          await window.ensureMainDBReady();
        } catch (_) {
          return false;
        }
      }
      const res = await new Promise((resolve) => {
        let settled = false;
        const fail = (err, canRetry = false) => {
          if (settled) return;
          settled = true;
          if (canRetry) return resolve('RETRY');
          window.reportIndexedDBError(err || new Error('讀取本機資料庫失敗'), '讀取拍立得資料庫');
          resolve(false);
        };
        try {
          const hasThumbsStore = window.hasCardThumbsStore();
          const txStores = hasThumbsStore ? ['cards', 'meta', 'cardThumbs'] : ['cards', 'meta'];
          const tx = db.transaction(txStores, 'readonly');
          const cardReq = tx.objectStore('cards').getAll();
          const albumReq = tx.objectStore('meta').get('albums');
          const deskBgReq = tx.objectStore('meta').get('deskBgConfig');
          const thumbsReq = tx.objectStore('meta').get('chekiThumbsMap');
          const thumbSigReq = tx.objectStore('meta').get('chekiThumbSigMap');
          const cardThumbsReq = hasThumbsStore ? tx.objectStore('cardThumbs').getAll() : null;
          cardReq.onerror = () => fail(cardReq.error || tx.error);
          albumReq.onerror = () => fail(albumReq.error || tx.error);
          deskBgReq.onerror = () => fail(deskBgReq.error || tx.error);
          thumbsReq.onerror = () => {};
          thumbSigReq.onerror = () => {};
          if (cardThumbsReq) cardThumbsReq.onerror = () => {};
          tx.onerror = () => fail(tx.error || new Error('讀取本機資料庫失敗'));
          tx.onabort = () => fail(tx.error || new Error('讀取本機資料庫已中止'));
          tx.oncomplete = () => {
            if (settled) return;
            settled = true;
            cards = (cardReq.result || []).sort((a, b) => b.createdAt - a.createdAt);
            _deskMaxZ = 0;
            if (albumReq.result && Array.isArray(albumReq.result.value) && albumReq.result.value.length > 0) {
              albums = albumReq.result.value;
            }
            if (deskBgReq.result && deskBgReq.result.value) {
              deskBgConfig = { ...deskBgConfig, ...deskBgReq.result.value };
            }
            cards.forEach(c => {
              getCardAlbums(c).forEach(a => {
                if (a && !albums.includes(a)) albums.push(a);
              });
            });
            if (typeof window.hydrateChekiThumbsFromDB === 'function') {
              window.hydrateChekiThumbsFromDB(
                thumbsReq.result?.value,
                thumbSigReq.result?.value,
                cardThumbsReq ? cardThumbsReq.result : null
              );
            }
            applyDeskBgVisuals();
            updateHeaderStats();
            renderCurrentTab();
            window.scheduleLegacyV1CardMigration();
            resolve(true);
          };
        } catch (err) {
          if (err && err.name === 'InvalidStateError' && !_retried) {
            db = null;
            return fail(err, true);
          }
          fail(err);
        }
      });
      if (res === 'RETRY') return loadDataFromDB(true);
      return res;
    }

    async function saveCardToDB(card, opts = {}) {
      if (!card) return false;
      try {
        await window.ensureMainDBReady();
      } catch (_) {}
      const canSplit = window.hasCardImagesStore();
      const split = canSplit ? window.splitCardForStorage(card) : { externalized: false, slimCard: card, imageRecord: null };
      if (split.externalized) {
        const ok = await window.runMainDbTx(['cards', 'cardImages'], 'readwrite', (tx) => {
          tx.objectStore('cardImages').put(split.imageRecord);
          tx.objectStore('cards').put(split.slimCard);
        }, { actionLabel: '儲存拍立得', strict: Boolean(opts && opts.strict) });
        if (ok) {
          window.cacheFullImageRecordInLru(card.id, split.imageRecord);
          window.applySlimFieldsToCardInMemory(card, split.slimCard);
        }
        return ok;
      }
      return window.runMainDbTx('cards', 'readwrite', (tx) => {
        tx.objectStore('cards').put(split.slimCard);
      }, { actionLabel: '儲存拍立得', strict: Boolean(opts && opts.strict) });
    }

    window.saveCardsBatchSplitCore = async function(cardList, opts = {}) {
      if (!Array.isArray(cardList) || cardList.length === 0) return true;
      try {
        await window.ensureMainDBReady();
      } catch (_) {}
      const canSplit = window.hasCardImagesStore();
      const prepared = [];
      let hasExternalWrites = false;
      for (let i = 0; i < cardList.length; i++) {
        const c = cardList[i];
        if (!c || c.id == null) continue;
        const split = canSplit ? window.splitCardForStorage(c) : { externalized: false, slimCard: c, imageRecord: null };
        if (split.externalized) hasExternalWrites = true;
        prepared.push({ origCard: c, split });
      }
      if (prepared.length === 0) return true;

      if (hasExternalWrites) {
        const ok = await window.runMainDbTx(['cards', 'cardImages'], 'readwrite', (tx) => {
          const cardsStore = tx.objectStore('cards');
          const imgStore = tx.objectStore('cardImages');
          for (let i = 0; i < prepared.length; i++) {
            const { split } = prepared[i];
            if (split.externalized && split.imageRecord) {
              imgStore.put(split.imageRecord);
            }
            cardsStore.put(split.slimCard);
          }
        }, { actionLabel: '批次儲存拍立得', strict: Boolean(opts && opts.strict) });
        if (ok) {
          const extItems = prepared.filter(p => p.split.externalized);
          if (!opts || !opts.skipLru) {
            extItems.slice(-FULL_IMG_LRU_MAX).forEach(({ origCard, split }) => {
              window.cacheFullImageRecordInLru(origCard.id, split.imageRecord);
            });
          }
          extItems.forEach(({ origCard, split }) => {
            window.applySlimFieldsToCardInMemory(origCard, split.slimCard);
          });
        }
        return ok;
      }

      return window.runMainDbTx('cards', 'readwrite', (tx) => {
        const store = tx.objectStore('cards');
        for (let i = 0; i < prepared.length; i++) {
          store.put(prepared[i].split.slimCard);
        }
      }, { actionLabel: '批次儲存拍立得', strict: Boolean(opts && opts.strict) });
    };

    window.deleteCardsBatchFromDB = async function(ids, opts = {}) {
      const validIds = Array.isArray(ids) ? ids.filter(id => id != null) : [];
      if (validIds.length === 0) return true;
      validIds.forEach(id => {
        if (typeof window.revokeChekiThumbBlob === 'function') window.revokeChekiThumbBlob(id);
        window.evictFullImageLru(id);
      });
      try {
        await window.ensureMainDBReady();
      } catch (_) {}
      const stores = ['cards'];
      if (window.hasCardImagesStore()) stores.push('cardImages');
      if (window.hasCardThumbsStore()) stores.push('cardThumbs');
      return window.runMainDbTx(stores, 'readwrite', (tx) => {
        stores.forEach(sName => {
          const st = tx.objectStore(sName);
          validIds.forEach(id => st.delete(id));
        });
      }, { actionLabel: validIds.length > 1 ? '批次刪除拍立得' : '刪除拍立得', strict: Boolean(opts && opts.strict) });
    };

    function deleteCardFromDB(id, opts = {}) {
      return window.deleteCardsBatchFromDB([id], opts);
    }

    function saveAlbumsToDB(opts = {}) {
      return window.runMainDbTx('meta', 'readwrite', (tx) => {
        tx.objectStore('meta').put({ key: 'albums', value: albums });
      }, { actionLabel: '儲存相簿清單', strict: Boolean(opts && opts.strict) });
    }

    function saveDeskBgConfigToDB(opts = {}) {
      return window.runMainDbTx('meta', 'readwrite', (tx) => {
        tx.objectStore('meta').put({ key: 'deskBgConfig', value: deskBgConfig });
      }, { actionLabel: '儲存桌布設定', strict: Boolean(opts && opts.strict) });
    }

    // --- 計算偶像 Cheki 統計數據核心函數 ---
    function getIdolCounts() {
      const map = {};
      cards.forEach(c => {
        const name = (c.member || '未命名').trim() || '未命名';
        if (!map[name]) {
          map[name] = {
            member: name,
            count: 0,
            favCount: 0,
            cover: (typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c?.image || '')),
            coverCardId: c.id,
            firstDate: c.date || '',
            latestDate: c.date || ''
          };
        }
        map[name].count += 1;
        if (c.fav) map[name].favCount += 1;
        if (!map[name].cover && (c.image || c.hasExternalImage)) {
          map[name].cover = (typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c?.image || ''));
          map[name].coverCardId = c.id;
        }
        if (c.date) {
          if (!map[name].firstDate || c.date < map[name].firstDate) map[name].firstDate = c.date;
          if (!map[name].latestDate || c.date > map[name].latestDate) map[name].latestDate = c.date;
        }
      });

      return Object.values(map)
        .map(item => ({
          ...item,
          percent: cards.length ? Math.round((item.count / cards.length) * 100) : 0
        }))
        .sort((a, b) => b.count - a.count);
    }

    function getMonthlyCounts() {
      const monthMap = {};
      cards.forEach(c => {
        const m = (c.date || '').slice(0, 7) || '未知月份';
        monthMap[m] = (monthMap[m] || 0) + 1;
      });
      return Object.entries(monthMap)
        .map(([month, count]) => ({ month, count }))
        .sort((a, b) => b.month.localeCompare(a.month));
    }

    function updateHeaderStats() {
      const favCount = cards.filter(c => c.fav).length;
      const idolList = getIdolCounts();
      const lang = typeof window.ChekiI18n?.getLang === 'function' ? window.ChekiI18n.getLang() : 'zh-Hant';
      const unit = lang === 'en' ? '' : (lang === 'ja' ? '枚' : '張');
      const topIdolText = idolList.length > 0 ? ` · 👑 ${idolList[0].member} (${idolList[0].count}${unit})` : '';
      const baseText = typeof window.t === 'function'
        ? window.t('header.stats', { count: cards.length, fav: favCount })
        : `總計 ${cards.length} 張 · ★ ${favCount} 最愛`;
      document.getElementById('headerStats').textContent = `${baseText}${topIdolText}`;
      const backupCountEl = document.getElementById('backupCountText');
      if (backupCountEl) backupCountEl.textContent = cards.length;
    }

    // --- Tab Switching ---
    function switchTab(tab) {
      if (tab !== 'desk' && typeof cancelDeskProgressiveRender === 'function') {
        cancelDeskProgressiveRender();
      }
      currentTab = tab;
      ['albums', 'binder', 'calendar', 'stats', 'desk'].forEach(t => {
        document.getElementById(`tab-${t}`).classList.toggle('hidden', t !== tab);
        const navBtn = document.getElementById(`nav-${t}`);
        if (t === tab) {
          navBtn.classList.remove('text-zinc-400');
          navBtn.classList.add('text-cheki-accent', 'font-black');
        } else {
          navBtn.classList.add('text-zinc-400');
          navBtn.classList.remove('text-cheki-accent', 'font-black');
        }
      });
      renderCurrentTab();
    }

    function renderCurrentTab() {
      if (currentTab === 'albums') renderAlbums();
      else if (currentTab === 'binder') renderBinder();
      else if (currentTab === 'calendar') renderCalendar();
      else if (currentTab === 'stats') renderStats();
      else if (currentTab === 'desk') renderDesk();
    }

    function getFilteredCards() {
      const q = (document.getElementById('searchInput')?.value || '').trim();
      return cards.filter(c => {
        if (!cardBelongsToAlbum(c, selectedAlbumFilter)) return false;
        if (selectedMemberFilter !== 'ALL' && (c.member || '未命名').trim() !== selectedMemberFilter) return false;
        if (favOnlyFilter && !c.fav) return false;
        if (q && !cardMatchesSearchQuery(c, q)) return false;
        return true;
      });
    }

    // --- TAB 1: ALBUMS + 隨意加入/管理相片 ---
    function renderAlbums() {

      const grid = document.getElementById('albumsGrid');
      grid.innerHTML = '';
      const q = (document.getElementById('searchInput')?.value || '').trim();

      albums.forEach(alb => {
        const albCards = cards.filter(c => cardBelongsToAlbum(c, alb) && (!q || cardMatchesSearchQuery(c, q)));
        const coverCard = albCards[0] || null;
        const cover = coverCard ? (typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(coverCard) : (coverCard?.image || '')) : '';
        const safeAlb = escJsAttr(alb);
        const div = document.createElement('div');
        div.className = 'neo-box bg-white rounded-2xl p-2.5 flex flex-col justify-between space-y-2';
        div.innerHTML = `
          <div onclick="openAlbumInBinder('${safeAlb}')" class="cursor-pointer">
            <div class="h-32 rounded-xl bg-pink-50 flex items-center justify-center overflow-hidden mb-2 relative">
              ${cover ? `<img src="${escHtml(cover)}" data-thumb-card-id="${escHtml(coverCard.id)}" loading="lazy" decoding="async" draggable="false" class="max-h-full max-w-full object-contain pointer-events-none">` : `<span class="text-3xl">📁</span>`}
              <span class="absolute bottom-1.5 right-1.5 text-[10px] font-black px-2 py-0.5 rounded-full bg-white/90 border border-cheki-dark">${albCards.length} 張</span>
            </div>
            <div class="flex justify-between items-center gap-1 px-0.5">
              <span class="font-black text-sm truncate">${escHtml(alb)}</span>
              <div class="flex items-center gap-1 shrink-0" onclick="event.stopPropagation()">
                <button onclick="renameAlbum('${safeAlb}')" class="text-xs px-1.5 py-0.5 rounded bg-zinc-100 hover:bg-zinc-200" title="改名">✏️</button>
                ${albums.length > 1 ? `<button onclick="deleteAlbum('${safeAlb}')" class="text-xs px-1.5 py-0.5 rounded bg-rose-50 hover:bg-rose-100" title="刪除相簿">🗑️</button>` : ''}
              </div>
            </div>
          </div>
          <button onclick="openBatchAlbumPicker('${safeAlb}')" class="w-full py-1.5 rounded-xl bg-pink-100 hover:bg-pink-200 neo-btn text-[11px] font-black text-cheki-dark flex items-center justify-center gap-1">
            ➕ 加入 / 調動 Cheki
          </button>
        `;
        grid.appendChild(div);
      });
    }

    function openAlbumInBinder(alb) {
      selectedAlbumFilter = alb;
      selectedMemberFilter = 'ALL';
      switchTab('binder');
    }

    function filterByMemberInBinder(memberName) {
      selectedAlbumFilter = 'ALL';
      selectedMemberFilter = memberName;
      switchTab('binder');
    }

    function createNewAlbum() {
      const name = prompt('請輸入新相簿名稱：');
      if (name && name.trim()) {
        const clean = name.trim();
        if (!albums.includes(clean)) {
          albums.push(clean);
          saveAlbumsToDB();
          updateHeaderStats();
          renderCurrentTab();
        }
      }
    }

    async function renameAlbum(oldName) {
      const newName = prompt(`將相簿「${oldName}」重新命名為：`, oldName);
      if (!newName || !newName.trim() || newName.trim() === oldName) return;
      const clean = newName.trim();
      const idx = albums.indexOf(oldName);
      if (idx > -1) albums[idx] = clean;

      const dirtyCards = [];
      for (const c of cards) {
        const cur = getCardAlbums(c);
        if (cur.includes(oldName)) {
          const updated = cur.map(a => a === oldName ? clean : a);
          setCardAlbums(c, updated);
          dirtyCards.push(c);
        }
      }
      if (dirtyCards.length > 0) {
        if (typeof window.saveCardsBatchToDB === 'function') {
          await window.saveCardsBatchToDB(dirtyCards);
        } else {
          for (const c of dirtyCards) await saveCardToDB(c);
        }
      }
      if (selectedAlbumFilter === oldName) selectedAlbumFilter = clean;
      await saveAlbumsToDB();
      renderCurrentTab();
    }

    async function deleteAlbum(albName) {
      if (albums.length <= 1) {
        alert('至少需保留一個相簿！');
        return;
      }
      if (!confirm(`確定要刪除相簿「${albName}」嗎？\n（請放心，相簿內的 Cheki 相片不會被刪除，會自動保留在其他相簿或預設相簿中）`)) return;
      albums = albums.filter(a => a !== albName);
      const dirtyCards = [];
      for (const c of cards) {
        const cur = getCardAlbums(c);
        if (cur.includes(albName)) {
          const updated = cur.filter(a => a !== albName);
          setCardAlbums(c, updated);
          dirtyCards.push(c);
        }
      }
      if (dirtyCards.length > 0) {
        if (typeof window.saveCardsBatchToDB === 'function') {
          await window.saveCardsBatchToDB(dirtyCards);
        } else {
          for (const c of dirtyCards) await saveCardToDB(c);
        }
      }
      if (selectedAlbumFilter === albName) selectedAlbumFilter = 'ALL';
      await saveAlbumsToDB();
      updateHeaderStats();
      renderCurrentTab();
    }

    // --- 批次勾選現有 Cheki 加入/移出相簿 ---
    function openBatchAlbumPicker(albumName) {
      if (!albumName || albumName === 'ALL') return;
      batchTargetAlbum = albumName;
      batchSelectedCardIds = new Set(
        cards.filter(c => cardBelongsToAlbum(c, albumName)).map(c => c.id)
      );
      document.getElementById('batchAlbumModalTitle').textContent = `📁 管理「${albumName}」的相片`;
      document.getElementById('batchPickerSearch').value = '';
      renderBatchPickerGrid();
      document.getElementById('batchAlbumPickerModal').classList.remove('hidden');
    }

    function closeBatchAlbumPicker() {
      document.getElementById('batchAlbumPickerModal').classList.add('hidden');
      batchTargetAlbum = '';
    }

    function renderBatchPickerGrid() {
      const grid = document.getElementById('batchPickerGrid');
      const q = (document.getElementById('batchPickerSearch').value || '').trim();
      grid.innerHTML = '';

      const filtered = cards.filter(c => cardMatchesSearchQuery(c, q));

      if (filtered.length === 0) {
        grid.innerHTML = `<div class="col-span-3 text-center py-10 text-xs font-bold text-zinc-400">沒有找到相片</div>`;
      } else {
        filtered.forEach(c => {
          const isSelected = batchSelectedCardIds.has(c.id);
          const item = document.createElement('div');
          item.className = `relative rounded-2xl p-1.5 border-2 cursor-pointer transition flex flex-col items-center ${isSelected ? 'border-cheki-accent bg-pink-100/90 shadow-md' : 'border-zinc-200 bg-white opacity-75'}`;
          item.onclick = () => {
            if (batchSelectedCardIds.has(c.id)) batchSelectedCardIds.delete(c.id);
            else batchSelectedCardIds.add(c.id);
            renderBatchPickerGrid();
          };
          item.innerHTML = `
            <div class="w-full aspect-[3/4] flex items-center justify-center overflow-hidden rounded-lg bg-zinc-50">
              <img src="${escHtml((typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c?.image || '')))}" data-thumb-card-id="${escHtml(c.id)}" loading="lazy" decoding="async" draggable="false" class="max-h-full max-w-full object-contain pointer-events-none">
            </div>
            <p class="font-black text-[11px] truncate w-full text-center mt-1">${escHtml(c.member || '未命名')}</p>
            <div class="absolute top-2 right-2 w-6 h-6 rounded-full border-2 border-cheki-dark flex items-center justify-center text-xs font-black ${isSelected ? 'bg-cheki-accent text-white' : 'bg-white text-transparent'}">
              ✓
            </div>
          `;
          grid.appendChild(item);
        });
      }

      document.getElementById('batchSelectedCountText').textContent = `此相簿已勾選 ${batchSelectedCardIds.size} 張 Cheki`;
    }

    function batchSelectAllVisible(selectAll) {
      const q = (document.getElementById('batchPickerSearch').value || '').trim();
      cards.forEach(c => {
        if (cardMatchesSearchQuery(c, q)) {
          if (selectAll) batchSelectedCardIds.add(c.id);
        }
      });
      renderBatchPickerGrid();
    }

    async function saveBatchAlbumSelection() {
      if (!batchTargetAlbum) return;
      const dirtyCards = [];
      for (const c of cards) {
        const curAlbums = new Set(getCardAlbums(c));
        const shouldBeIn = batchSelectedCardIds.has(c.id);
        const currentlyIn = curAlbums.has(batchTargetAlbum);

        if (shouldBeIn && !currentlyIn) {
          curAlbums.add(batchTargetAlbum);
          setCardAlbums(c, [...curAlbums]);
          dirtyCards.push(c);
        } else if (!shouldBeIn && currentlyIn) {
          curAlbums.delete(batchTargetAlbum);
          setCardAlbums(c, [...curAlbums]);
          dirtyCards.push(c);
        }
      }
      if (dirtyCards.length > 0) {
        if (typeof window.saveCardsBatchToDB === 'function') {
          await window.saveCardsBatchToDB(dirtyCards);
        } else {
          for (const c of dirtyCards) await saveCardToDB(c);
        }
      }
      closeBatchAlbumPicker();
      updateHeaderStats();
      renderCurrentTab();
    }

    // --- 單張卡片快速調動相簿 ---
    function openQuickMoveAlbumsModal() {
      const card = cards.find(c => c.id === inspectingCardId);
      if (!card) return;
      renderQuickMoveCheckboxes(getCardAlbums(card));
      document.getElementById('quickMoveAlbumsModal').classList.remove('hidden');
    }

    function closeQuickMoveAlbumsModal() {
      document.getElementById('quickMoveAlbumsModal').classList.add('hidden');
    }

    function renderQuickMoveCheckboxes(selectedList) {
      const box = document.getElementById('quickMoveAlbumCheckboxes');
      const selSet = new Set(selectedList);
      box.innerHTML = albums.map(alb => {
        const checked = selSet.has(alb) ? 'checked' : '';
        return `
          <label class="flex items-center justify-between p-2.5 rounded-xl border-2 border-cheki-dark bg-pink-50/50 cursor-pointer">
            <span class="font-black text-xs">📁 ${escHtml(alb)}</span>
            <input type="checkbox" value="${escHtml(alb)}" ${checked} class="quick-album-cb w-5 h-5 accent-pink-500">
          </label>
        `;
      }).join('');
    }

    async function saveQuickMoveAlbums() {
      const card = cards.find(c => c.id === inspectingCardId);
      if (!card) return;
      const checkedAlbums = [...document.querySelectorAll('.quick-album-cb:checked')].map(el => el.value);
      if (checkedAlbums.length === 0) {
        alert('請至少勾選一個相簿！');
        return;
      }
      setCardAlbums(card, checkedAlbums);
      await saveCardToDB(card);
      closeQuickMoveAlbumsModal();
      renderInspectAlbumBadges(card);
      updateHeaderStats();
      renderCurrentTab();
    }

    function promptAddNewAlbumInModal(mode) {
      const name = prompt('請輸入新相簿名稱：');
      if (!name || !name.trim()) return;
      const clean = name.trim();
      if (!albums.includes(clean)) {
        albums.push(clean);
        saveAlbumsToDB();
      }
      if (mode === 'quick') {
        const currentChecked = [...document.querySelectorAll('.quick-album-cb:checked')].map(el => el.value);
        currentChecked.push(clean);
        renderQuickMoveCheckboxes(currentChecked);
      } else if (mode === 'edit') {
        editingSelectedAlbums.add(clean);
        renderEditAlbumPills();
      }
      updateHeaderStats();
    }

    // --- TAB 2: BINDER ---
    function renderBinder() {
      const pills = document.getElementById('albumFilterPills');
      pills.innerHTML = '';
      ['ALL', ...albums].forEach(alb => {
        const btn = document.createElement('button');
        const active = selectedAlbumFilter === alb;
        const count = alb === 'ALL' ? cards.length : cards.filter(c => cardBelongsToAlbum(c, alb)).length;
        btn.className = `px-3 py-1.5 rounded-full text-xs font-black neo-btn shrink-0 ${active ? 'bg-cheki-accent text-white' : 'bg-white'}`;
        btn.textContent = alb === 'ALL' ? `全部相簿 (${count})` : `${alb} (${count})`;
        btn.onclick = () => { selectedAlbumFilter = alb; renderBinder(); };
        pills.appendChild(btn);
      });

      const actionBar = document.getElementById('currentAlbumActionBar');
      if (selectedAlbumFilter !== 'ALL') {
        actionBar.classList.remove('hidden');
        document.getElementById('currentAlbumTitleText').textContent = `📁 當前相簿：${selectedAlbumFilter}`;
      } else {
        actionBar.classList.add('hidden');
      }

      const memberPills = document.getElementById('memberFilterPills');
      memberPills.innerHTML = '';
      const idolCounts = getIdolCounts();
      if (idolCounts.length > 0) {
        const allMemberBtn = document.createElement('button');
        const isAllMember = selectedMemberFilter === 'ALL';
        allMemberBtn.className = `px-2.5 py-1 rounded-full text-[11px] font-black border-2 border-cheki-dark shrink-0 ${isAllMember ? 'bg-blue-500 text-white' : 'bg-blue-50 text-zinc-700'}`;
        allMemberBtn.textContent = `👥 全部偶像 (${cards.length}張)`;
        allMemberBtn.onclick = () => { selectedMemberFilter = 'ALL'; renderBinder(); };
        memberPills.appendChild(allMemberBtn);

        idolCounts.forEach(item => {
          const btn = document.createElement('button');
          const active = selectedMemberFilter === item.member;
          btn.className = `px-2.5 py-1 rounded-full text-[11px] font-black border-2 border-cheki-dark shrink-0 ${active ? 'bg-blue-500 text-white' : 'bg-white text-zinc-700'}`;
          btn.textContent = `${item.member} (${item.count}張)`;
          btn.onclick = () => { selectedMemberFilter = item.member; renderBinder(); };
          memberPills.appendChild(btn);
        });
      }

      const favBtn = document.getElementById('favFilterBtn');
      favBtn.className = `px-3 py-1.5 rounded-full text-xs font-black neo-btn shrink-0 ${favOnlyFilter ? 'bg-amber-300' : 'bg-white'}`;

      const grid = document.getElementById('binderGrid');
      grid.innerHTML = '';
      const list = getFilteredCards();

      if (list.length === 0) {
        grid.innerHTML = `
          <div class="col-span-2 text-center py-10 space-y-3">
            <p class="text-zinc-400 font-bold text-sm">${escHtml(typeof window.t === 'function' ? window.t('binder.emptyFiltered') : '此分類或搜尋條件下尚無拍立得')}</p>
            ${(selectedAlbumFilter !== 'ALL' || selectedMemberFilter !== 'ALL' || favOnlyFilter) ? `<button onclick="selectedAlbumFilter='ALL';selectedMemberFilter='ALL';favOnlyFilter=false;renderBinder();" class="px-4 py-2 rounded-xl bg-blue-100 neo-btn text-xs font-black">🔄 顯示全部相簿與偶像</button>` : ''}
            ${selectedAlbumFilter !== 'ALL' ? `<button onclick="openBatchAlbumPicker('${escJsAttr(selectedAlbumFilter)}')" class="px-4 py-2 rounded-xl bg-cheki-accent text-white neo-btn text-xs font-black">➕ 從現有 Cheki 勾選加入此相簿</button>` : ''}
          </div>
        `;
        return;
      }

      list.forEach(card => {
        const item = document.createElement('div');
        item.className = 'cursor-pointer group flex flex-col items-center';
        item.onclick = () => openInspectModal(card.id);
        item.innerHTML = `
          <div class="w-full aspect-[3/4] flex items-center justify-center p-1 relative">
            <img src="${escHtml((typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(card) : (card?.image || '')))}" data-thumb-card-id="${escHtml(card.id)}" loading="lazy" decoding="async" draggable="false" class="max-h-full max-w-full object-contain rounded-lg shadow-md group-active:scale-95 transition pointer-events-none">
            ${card.fav ? '<span class="absolute top-2 right-2 text-base drop-shadow">⭐</span>' : ''}
          </div>
          <div class="mt-1 text-center">
            <p class="font-black text-xs truncate max-w-[140px]">${escHtml(card.member || '未命名')}</p>
            <p class="text-[10px] text-zinc-500 font-bold">${escHtml(card.date || '')}</p>
            ${card.locationName ? `<p class="text-[10px] text-blue-600 font-black truncate max-w-[140px]">📍 ${escHtml(card.locationName)}</p>` : ''}
          </div>
        `;
        grid.appendChild(item);
      });
    }

    function toggleFavFilter() {
      favOnlyFilter = !favOnlyFilter;
      renderBinder();
    }

    // --- TAB 3: CALENDAR ---
    function changeMonth(delta) {
      calMonth += delta;
      if (calMonth < 0) { calMonth = 11; calYear--; }
      if (calMonth > 11) { calMonth = 0; calYear++; }
      renderCalendar();
    }

    function renderCalendar() {
      document.getElementById('calendarTitle').textContent = `${calYear} 年 ${calMonth + 1} 月`;
      const daysContainer = document.getElementById('calendarDays');
      daysContainer.innerHTML = '';
      const q = (document.getElementById('searchInput')?.value || '').trim();

      const firstDay = new Date(calYear, calMonth, 1).getDay();
      const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();

      for (let i = 0; i < firstDay; i++) {
        daysContainer.appendChild(document.createElement('div'));
      }

      const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${monthPrefix}-${String(d).padStart(2, '0')}`;
        const dayCards = cards.filter(c => c.date === dateStr && (!q || cardMatchesSearchQuery(c, q)));
        const cell = document.createElement('div');
        cell.className = `cal-day-cell h-12 rounded-xl border border-zinc-200 flex flex-col items-center justify-between p-1 cursor-pointer ${dayCards.length ? 'cal-day-active bg-pink-100 border-cheki-accent font-black' : 'bg-zinc-50'}`;
        cell.innerHTML = `
          <span class="text-[10px]">${d}</span>
          ${dayCards.length ? `<span class="text-[9px] px-1.5 rounded-full bg-cheki-accent text-white">${dayCards.length}</span>` : ''}
        `;
        cell.onclick = () => renderCalendarDayCards(dateStr, dayCards);
        daysContainer.appendChild(cell);
      }

      const monthCards = cards.filter(c => (c.date || '').startsWith(monthPrefix) && (!q || cardMatchesSearchQuery(c, q)));
      renderCalendarDayCards(`${calYear}年${calMonth + 1}月 全部活動紀錄`, monthCards);
    }

    function renderCalendarDayCards(title, list) {
      const box = document.getElementById('calendarDayList');
      box.innerHTML = `<h4 class="font-black text-xs text-zinc-600 px-1">${escHtml(title)} (${list.length} 張)</h4>`;
      list.forEach(c => {
        const row = document.createElement('div');
        row.className = 'neo-box bg-white rounded-2xl p-2 flex items-center gap-3 cursor-pointer';
        row.onclick = () => openInspectModal(c.id);
        row.innerHTML = `
          <img src="${escHtml((typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c?.image || '')))}" data-thumb-card-id="${escHtml(c.id)}" loading="lazy" decoding="async" draggable="false" class="w-12 h-16 object-contain rounded pointer-events-none">
          <div class="flex-1 min-w-0">
            <p class="font-black text-sm truncate">${escHtml(c.member)}</p>
            <p class="text-xs text-zinc-500 font-bold">${escHtml(c.date || '')} ${c.locationName ? `· 📍 ${escHtml(c.locationName)}` : ''}</p>
            <p class="text-xs text-zinc-600 truncate mt-0.5">${escHtml(c.note || '')}</p>
          </div>
        `;
        box.appendChild(row);
      });
    }

    // --- TAB 4: STATS ---
    function renderStats() {
      const idolCounts = getIdolCounts();
      const favCount = cards.filter(c => c.fav).length;
      const geoCards = cards.filter(c => typeof c.lat === 'number' && typeof c.lng === 'number');
      const uniqueLocs = new Set(cards.map(c => (c.locationName || '').trim()).filter(Boolean));

      document.getElementById('statTotalCards').textContent = cards.length;
      document.getElementById('statTotalIdols').textContent = idolCounts.length;
      document.getElementById('statTotalFavs').textContent = favCount;
      document.getElementById('statTotalLocations').textContent = uniqueLocs.size || geoCards.length;

      const topOshiCard = document.getElementById('topOshiHighlightCard');
      if (idolCounts.length > 0) {
        const top = idolCounts[0];
        topOshiCard.classList.remove('hidden');
        topOshiCard.innerHTML = `
          <div onclick="filterByMemberInBinder('${escJsAttr(top.member)}')" class="flex items-center gap-3.5 cursor-pointer">
            <div class="w-20 h-24 rounded-2xl bg-white neo-btn flex items-center justify-center overflow-hidden shrink-0 p-1">
              ${top.cover ? `<img src="${escHtml(top.cover)}"${top.coverCardId != null ? ` data-thumb-card-id="${escHtml(top.coverCardId)}"` : ''} loading="lazy" decoding="async" draggable="false" class="max-h-full max-w-full object-contain rounded pointer-events-none">` : '👑'}
            </div>
            <div class="flex-1 min-w-0 space-y-1">
              <div class="inline-block px-2.5 py-0.5 rounded-full bg-blue-500 text-white text-[10px] font-black">💙 最愛主推 No.1</div>
              <h4 class="font-black text-lg truncate">${escHtml(top.member)}</h4>
              <p class="text-xs font-black text-cheki-accent">累積收藏：<span class="text-base">${top.count}</span> 張 Cheki（佔比 ${top.percent}%）</p>
              <p class="text-[11px] text-zinc-600 font-bold">⭐ 最愛：${top.favCount} 張 ｜ 📅 最新：${escHtml(top.latestDate || '未標註')}</p>
            </div>
          </div>
        `;
      } else {
        topOshiCard.classList.add('hidden');
      }

      setTimeout(() => {
        renderStatsFootprintMap();
      }, 80);

      const locMap = {};
      cards.forEach(c => {
        const loc = (c.locationName || '').trim();
        if (loc) locMap[loc] = (locMap[loc] || 0) + 1;
      });
      const locList = Object.entries(locMap).sort((a, b) => b[1] - a[1]);
      const locBox = document.getElementById('locationStatsList');
      if (locList.length === 0) {
        locBox.innerHTML = `<p class="text-center text-xs text-zinc-400 font-bold py-1">新增或編輯 Cheki 時可加入「📍 拍攝地點 / 地圖標示」！</p>`;
      } else {
        locBox.innerHTML = locList.map(([place, cnt]) => `
          <div onclick="searchByLocationInBinder('${escJsAttr(place)}')" class="flex justify-between items-center px-3 py-1.5 rounded-xl bg-blue-50/70 border border-blue-200 cursor-pointer text-xs font-black">
            <span class="truncate">📍 ${escHtml(place)}</span>
            <span class="text-blue-600 shrink-0">${cnt} 張 Cheki</span>
          </div>
        `).join('');
      }

      const board = document.getElementById('idolStatsLeaderboard');
      if (idolCounts.length === 0) {
        board.innerHTML = `<p class="text-center py-6 text-zinc-400 font-bold text-xs">尚無拍立得資料，快去新增第一張 Cheki 吧！</p>`;
      } else {
        board.innerHTML = idolCounts.map((item, idx) => {
          const rankBadge = idx === 0 ? '🥇 No.1' : idx === 1 ? '🥈 No.2' : idx === 2 ? '🥉 No.3' : `#${idx + 1}`;
          const barColor = idx === 0 ? 'bg-cheki-accent' : idx === 1 ? 'bg-blue-400' : 'bg-amber-400';
          return `
            <div onclick="filterByMemberInBinder('${escJsAttr(item.member)}')" class="neo-btn bg-pink-50/60 rounded-2xl p-2.5 flex items-center gap-3 cursor-pointer">
              <div class="w-12 h-14 rounded-xl bg-white border border-pink-200 flex items-center justify-center overflow-hidden shrink-0">
                ${item.cover ? `<img src="${escHtml(item.cover)}"${item.coverCardId != null ? ` data-thumb-card-id="${escHtml(item.coverCardId)}"` : ''} loading="lazy" decoding="async" draggable="false" class="max-h-full max-w-full object-contain pointer-events-none">` : '📸'}
              </div>
              <div class="flex-1 min-w-0 space-y-1">
                <div class="flex justify-between items-center gap-1">
                  <div class="flex items-center gap-1.5 truncate">
                    <span class="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-200 border border-cheki-dark shrink-0">${rankBadge}</span>
                    <span class="font-black text-sm truncate">${escHtml(item.member)}</span>
                  </div>
                  <span class="font-black text-sm text-cheki-accent shrink-0">${item.count} 張</span>
                </div>
                <div class="w-full h-2.5 rounded-full bg-white border border-cheki-dark overflow-hidden">
                  <div class="h-full ${barColor}" style="width: ${item.percent}%"></div>
                </div>
                <div class="flex justify-between text-[10px] text-zinc-500 font-bold">
                  <span>⭐ 最愛 ${item.favCount} 張 · 最新 ${escHtml(item.latestDate || '-')}</span>
                  <span>佔總數 ${item.percent}%</span>
                </div>
              </div>
            </div>
          `;
        }).join('');
      }

      const monthlyBox = document.getElementById('monthlyStatsList');
      const monthlyCounts = getMonthlyCounts();
      if (monthlyCounts.length === 0) {
        monthlyBox.innerHTML = `<p class="text-center py-4 text-zinc-400 font-bold text-xs">尚無月份紀錄</p>`;
      } else {
        const maxM = Math.max(...monthlyCounts.map(m => m.count), 1);
        monthlyBox.innerHTML = monthlyCounts.slice(0, 6).map(m => {
          const w = Math.max(8, Math.round((m.count / maxM) * 100));
          return `
            <div class="space-y-1">
              <div class="flex justify-between text-xs font-black">
                <span>🗓️ ${m.month}</span>
                <span class="text-blue-600">${m.count} 張</span>
              </div>
              <div class="w-full h-2 rounded-full bg-blue-50 border border-blue-200 overflow-hidden">
                <div class="h-full bg-blue-400 rounded-full" style="width: ${w}%"></div>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    function renderStatsFootprintMap() {
      const container = document.getElementById('statsFootprintMap');
      if (!container || typeof L === 'undefined') return;

      if (!statsMapInstance) {
        statsMapInstance = L.map('statsFootprintMap').setView([35.6812, 139.7671], 5);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '© OpenStreetMap'
        }).addTo(statsMapInstance);
        statsMapMarkersLayer = L.layerGroup().addTo(statsMapInstance);
      } else {
        statsMapInstance.invalidateSize();
        statsMapMarkersLayer.clearLayers();
      }

      const bounds = [];
      const scopedCards = typeof getStatsTimeFilteredCards === 'function' ? getStatsTimeFilteredCards() : cards;
      scopedCards.forEach(c => {
        if (typeof c.lat === 'number' && typeof c.lng === 'number') {
          bounds.push([c.lat, c.lng]);
          const marker = L.marker([c.lat, c.lng]);
          const popupHtml = `
            <div style="text-align:center; min-width:110px; cursor:pointer;" onclick="openInspectModal(${Number(c.id) || 0})">
              <img src="${escHtml((typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(c) : (c?.image || '')))}" data-thumb-card-id="${escHtml(c.id)}" loading="lazy" decoding="async" style="height:75px; width:auto; margin:0 auto 4px; border-radius:6px; object-fit:contain;" />
              <div style="font-weight:900; font-size:12px;">${escHtml(c.member || '')}</div>
              <div style="font-size:10px; color:#2563eb; font-weight:700;">📍 ${escHtml(c.locationName || '標記地點')}</div>
              <div style="font-size:10px; color:#666;">${escHtml(c.date || '')}</div>
            </div>
          `;
          marker.bindPopup(popupHtml);
          statsMapMarkersLayer.addLayer(marker);
        }
      });

      if (bounds.length > 0) {
        statsMapInstance.fitBounds(bounds, { padding: [25, 25], maxZoom: 14 });
      }
    }

    function fitAllMarkersOnStatsMap() {
      renderStatsFootprintMap();
    }

    function searchByLocationInBinder(locName) {
      document.getElementById('searchInput').value = locName;
      selectedAlbumFilter = 'ALL';
      selectedMemberFilter = 'ALL';
      executeSearch(true);
      switchTab('binder');
    }

    // --- TAB 5: DESK (High-Performance Virtualized & Progressive Desk Engine) ---
    const DESK_AUTO_LIMIT = 50;
    const DESK_SYNC_BATCH = 24;
    const DESK_CHUNK_SIZE = 20;
    const DESK_FRAME_BUDGET_MS = 6;
    const _deskNodeMap = new Map();
    let _deskRenderToken = 0;
    let _deskRenderRafId = null;
    let _deskViewportSyncTimer = null;
    let _deskActiveDisplayCards = [];
    let _deskActiveMatchedCount = 0;
    let _deskMaxZ = 0;
    const _pendingLandscapeSaveSet = new Set();
    let _pendingLandscapeSaveTimer = null;

    function cancelDeskProgressiveRender() {
      _deskRenderToken++;
      if (_deskRenderRafId != null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(_deskRenderRafId);
      }
      _deskRenderRafId = null;
    }

    function getDeskPlaceholderSvg(isLandscape) {
      return isLandscape
        ? 'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2086%2054%22%3E%3Crect%20width%3D%2286%22%20height%3D%2254%22%20rx%3D%224%22%20fill%3D%22%23FFF5F7%22%20stroke%3D%22%23FBCFE8%22%20stroke-width%3D%222%22%2F%3E%3C%2Fsvg%3E'
        : 'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2054%2086%22%3E%3Crect%20width%3D%2254%22%20height%3D%2286%22%20rx%3D%224%22%20fill%3D%22%23FFF5F7%22%20stroke%3D%22%23FBCFE8%22%20stroke-width%3D%222%22%2F%3E%3C%2Fsvg%3E';
    }

    function getDeskImgSig(card) {
      if (card && card.imageSig) return card.imageSig;
      const s = card && typeof card.image === 'string' ? card.image : '';
      return s ? `${s.length}_${s.slice(-24)}` : '';
    }

    function getDeskBackSig(card) {
      if (!card) return '';
      return `${card.member || ''}\u0001${card.date || ''}\u0001${card.locationName || ''}\u0001${card.note || ''}\u0001${card.backColor || '#60A5FA'}`;
    }

    function buildDeskBackFaceHtml(card) {
      const backText = (card.note && card.note.trim()) ? card.note : `${card.member || 'Cheki'}`;
      return `
        <div class="text-[9px] font-bold opacity-85 w-full flex justify-between gap-1">
          <span>${escHtml(card.date || '')}</span>
          <span class="truncate">${card.locationName ? `📍${escHtml(card.locationName)}` : ''}</span>
        </div>
        <div class="font-marker font-bold text-sm leading-snug line-clamp-4 break-words my-auto px-1">${escHtml(backText)}</div>
        <div class="text-[10px] font-black opacity-90 w-full text-right">${escHtml(card.member || '')}</div>
      `;
    }

    window.ensureDeskCardBackFace = function(el, card) {
      if (!el || !card) return;
      const backEl = el.querySelector('.desk-card-back');
      if (!backEl) return;
      if (backEl.dataset && backEl.dataset.backBuilt === '1') return;
      const backColor = card.backColor || '#60A5FA';
      const textColor = getContrastTextColor(backColor);
      backEl.style.backgroundColor = backColor;
      backEl.style.color = textColor;
      backEl.innerHTML = buildDeskBackFaceHtml(card);
      if (backEl.dataset) backEl.dataset.backBuilt = '1';
    };

    function scheduleLandscapeBatchSave(card) {
      if (!card || card.id == null) return;
      if (typeof window.saveCardsBatchToDB !== 'function') {
        saveCardToDB(card);
        return;
      }
      _pendingLandscapeSaveSet.add(card);
      if (_pendingLandscapeSaveTimer) clearTimeout(_pendingLandscapeSaveTimer);
      _pendingLandscapeSaveTimer = setTimeout(() => {
        _pendingLandscapeSaveTimer = null;
        if (_pendingLandscapeSaveSet.size === 0) return;
        const batch = [..._pendingLandscapeSaveSet];
        _pendingLandscapeSaveSet.clear();
        window.saveCardsBatchToDB(batch);
      }, 400);
    }

    function getDeskFilteredAndLimitedCards() {
      const q = (document.getElementById('searchInput')?.value || '').trim();
      const albFilter = deskBgConfig.deskAlbumFilter || 'ALL';
      const favOnly = Boolean(deskBgConfig.deskFavOnly);

      const pool = cards.filter(c => {
        if (q && !cardMatchesSearchQuery(c, q)) return false;
        if (albFilter !== 'ALL' && !cardBelongsToAlbum(c, albFilter)) return false;
        if (favOnly && !c.fav) return false;
        return true;
      });
      const matchedCount = pool.length;

      let effectiveLimit = 'all';
      let displayCards = pool;
      if (!q && deskBgConfig.deskLimit !== 'all') {
        const rawLimit = (!deskBgConfig.deskLimit || deskBgConfig.deskLimit === 'auto')
          ? DESK_AUTO_LIMIT
          : (Number(deskBgConfig.deskLimit) || DESK_AUTO_LIMIT);
        effectiveLimit = rawLimit;
        if (pool.length > rawLimit) {
          const prioritized = [...pool].sort((a, b) =>
            ((b.deskZ || 0) - (a.deskZ || 0)) || ((b.createdAt || 0) - (a.createdAt || 0))
          );
          displayCards = prioritized.slice(0, rawLimit);
          if (selectedDeskCardId != null && !displayCards.some(c => c.id === selectedDeskCardId)) {
            const selCard = pool.find(c => c.id === selectedDeskCardId);
            if (selCard && displayCards.length > 0) {
              displayCards[displayCards.length - 1] = selCard;
            }
          }
        }
      }

      return { displayCards, matchedCount, effectiveLimit };
    }

    window.updateDeskPerfFilterBarVisibility = function() {
      const bar = document.getElementById('deskPerfFilterBar');
      if (!bar) return false;
      const albFilter = deskBgConfig.deskAlbumFilter || 'ALL';
      const favOnly = Boolean(deskBgConfig.deskFavOnly);
      const shouldShow = cards.length > 0 && (
        _deskActiveMatchedCount > DESK_AUTO_LIMIT ||
        albFilter !== 'ALL' ||
        favOnly ||
        !window.deskToolsCollapsed
      );
      bar.classList.toggle('hidden', !shouldShow);
      return shouldShow;
    };

    function updateDeskPerfFilterBar(shownCount, matchedCount) {
      const bar = document.getElementById('deskPerfFilterBar');
      if (!bar) return;
      _deskActiveMatchedCount = matchedCount;
      const shouldShow = window.updateDeskPerfFilterBarVisibility();
      if (window.deskToolsCollapsed) {
        const cv = document.getElementById('deskCanvas');
        if (cv) cv.style.height = shouldShow ? '70vh' : '76vh';
      }
      if (!shouldShow) return;

      const curLimit = (!deskBgConfig.deskLimit || deskBgConfig.deskLimit === 'auto') ? DESK_AUTO_LIMIT : deskBgConfig.deskLimit;
      const albFilter = deskBgConfig.deskAlbumFilter || 'ALL';
      const favOnly = Boolean(deskBgConfig.deskFavOnly);
      const langKey = typeof window.ChekiI18n?.getLang === 'function' ? window.ChekiI18n.getLang() : 'zh-Hant';
      const albumList = Array.isArray(albums) ? albums : [];
      const sig = `${langKey}|${shownCount}|${matchedCount}|${curLimit}|${albFilter}|${favOnly ? 1 : 0}|${albumList.join('\u0001')}`;
      if (bar._lastSig === sig) return;
      const selEl = document.getElementById('deskAlbumFilterSelect');
      if (selEl && typeof document !== 'undefined' && document.activeElement === selEl) return;
      bar._lastSig = sig;

      const tr = (k, fb, vars) => (typeof window.t === 'function' ? window.t(k, vars) : fb);
      const is50 = String(curLimit) === '50';
      const is100 = String(curLimit) === '100';
      const isAll = String(curLimit) === 'all';

      const statusLabel = tr('desk.perfShowing', `⚡ 顯示 ${shownCount}/${matchedCount} 張`, { shown: shownCount, total: matchedCount });
      const btnCls = (active, offCls = 'bg-white text-zinc-700') =>
        `px-2 py-0.5 rounded-full text-[10px] font-black border border-cheki-dark shrink-0 active:scale-95 transition ${active ? 'bg-cheki-accent text-white' : offCls}`;

      bar.innerHTML = `
        <span class="px-2 py-0.5 rounded-full bg-zinc-100 border border-zinc-300 text-[10px] font-black text-zinc-700 shrink-0 whitespace-nowrap">${escHtml(statusLabel)}</span>
        <button type="button" onclick="setDeskDisplayLimit(50)" class="${btnCls(is50)}">${escHtml(tr('desk.limit50', '⚡ 50張'))}</button>
        <button type="button" onclick="setDeskDisplayLimit(100)" class="${btnCls(is100)}">${escHtml(tr('desk.limit100', '100張'))}</button>
        <button type="button" onclick="setDeskDisplayLimit('all')" class="${btnCls(isAll)}">${escHtml(tr('desk.limitAll', '全部'))}</button>
        <button type="button" onclick="toggleDeskFavOnly()" class="px-2 py-0.5 rounded-full text-[10px] font-black border border-cheki-dark shrink-0 active:scale-95 transition ${favOnly ? 'bg-amber-400 text-zinc-900' : 'bg-amber-200/70 text-zinc-800'}">${escHtml(tr('desk.favOnly', '⭐ 最愛'))}</button>
        <select id="deskAlbumFilterSelect" onchange="setDeskAlbumFilter(this.value)" class="px-2 py-0.5 rounded-full bg-sky-100 border border-cheki-dark text-[10px] font-black text-zinc-800 shrink-0 max-w-[130px] outline-none">
          <option value="ALL"${albFilter === 'ALL' ? ' selected' : ''}>${escHtml(tr('desk.allAlbums', '📁 全部相簿'))}</option>
          ${albumList.map(a => `<option value="${escHtml(a)}"${albFilter === a ? ' selected' : ''}>${escHtml(a)}</option>`).join('')}
        </select>
      `;
    }

    window.setDeskDisplayLimit = function(limitVal) {
      deskBgConfig.deskLimit = (limitVal === 'all' || limitVal === 'auto') ? limitVal : (Number(limitVal) || DESK_AUTO_LIMIT);
      if (typeof saveDeskBgConfigToDBDebounced === 'function') saveDeskBgConfigToDBDebounced(200);
      else saveDeskBgConfigToDB();
      renderDesk();
    };

    window.setDeskAlbumFilter = function(alb) {
      deskBgConfig.deskAlbumFilter = alb || 'ALL';
      if (typeof saveDeskBgConfigToDBDebounced === 'function') saveDeskBgConfigToDBDebounced(200);
      else saveDeskBgConfigToDB();
      renderDesk();
    };

    window.toggleDeskFavOnly = function() {
      deskBgConfig.deskFavOnly = !deskBgConfig.deskFavOnly;
      if (typeof saveDeskBgConfigToDBDebounced === 'function') saveDeskBgConfigToDBDebounced(200);
      else saveDeskBgConfigToDB();
      renderDesk();
    };

    function computeDeskVisibleCards(displayCards, cw, ch) {
      if (displayCards.length <= DESK_SYNC_BATCH) return displayCards;
      const defaultScale = (deskBgConfig.defaultCardScale || 100) / 100;
      const zoomRatio = Math.max(0.12, (deskBgConfig.zoom || 100) / 100);
      const overscan = 160 / zoomRatio;
      const viewLeft = -(deskBgConfig.panX || 0) / zoomRatio - overscan;
      const viewTop = -(deskBgConfig.panY || 0) / zoomRatio - overscan;
      const viewRight = viewLeft + (cw / zoomRatio) + (overscan * 2);
      const viewBottom = viewTop + (ch / zoomRatio) + (overscan * 2);
      const dragId = typeof window !== 'undefined' ? window._deskDraggingCardId : null;

      return displayCards.filter(card => {
        if (card.id === selectedDeskCardId || card.id === dragId) return true;
        const sc = card.deskScale || defaultScale;
        const w = getDeskCardBaseWidth(card) * sc;
        const h = getDeskCardBaseHeight(card) * sc;
        const pad = Math.max(w, h) * 0.28;
        const x = card.deskX || 0;
        const y = card.deskY || 0;
        return (x + w + pad >= viewLeft) && (x - pad <= viewRight) && (y + h + pad >= viewTop) && (y - pad <= viewBottom);
      });
    }

    function createDeskCardNode(card, defaultScale, pendingThumbIds) {
      const curScale = card.deskScale || defaultScale;
      const baseW = getDeskCardBaseWidth(card);
      const el = document.createElement('div');
      el.dataset.id = card.id;
      el.dataset.landscape = card.isLandscape ? '1' : '0';
      el._deskCard = card;
      el.className = `desk-card-node absolute perspective-1000 select-none touch-none cursor-grab origin-top-left ${selectedDeskCardId === card.id ? 'desk-card-selected' : ''}`;
      el.style.width = `${baseW}px`;
      el.style.left = `${card.deskX}px`;
      el.style.top = `${card.deskY}px`;
      el.style.zIndex = card.deskZ || 1;
      el.style.transform = `rotate(${card.deskRot || 0}deg) scale(${curScale})`;

      const displayUrl = typeof window.getChekiThumbDisplayUrl === 'function'
        ? window.getChekiThumbDisplayUrl(card)
        : (card.image || '');
      const isPending = displayUrl === null;
      const initialSrc = isPending ? getDeskPlaceholderSvg(card.isLandscape) : displayUrl;
      if (isPending && pendingThumbIds) pendingThumbIds.push(card.id);

      const backColor = card.backColor || '#60A5FA';
      const textColor = getContrastTextColor(backColor);
      const isFlipped = Boolean(card.deskFlipped);

      el.innerHTML = `
        <div class="desk-flip-inner transform-style-3d relative w-full ${isFlipped ? 'rotate-y-180' : ''}">
          <div class="backface-hidden w-full">
            <img src="${escHtml(initialSrc)}"${isPending ? ' data-thumb-pending="1"' : ''} loading="lazy" decoding="async" draggable="false" class="desk-card-img w-full h-auto block rounded-lg shadow-xl pointer-events-none">
          </div>
          <div class="desk-card-back backface-hidden rotate-y-180 absolute inset-0 rounded-xl shadow-xl p-3 flex flex-col justify-between items-center text-center pointer-events-none border border-white/40" data-back-built="${isFlipped ? '1' : '0'}"${isFlipped ? ` style="background-color: ${escHtml(backColor)}; color: ${escHtml(textColor)};"` : ''}>${isFlipped ? buildDeskBackFaceHtml(card) : ''}</div>
        </div>
      `;

      el._deskImgSig = getDeskImgSig(card);
      el._deskBackSig = getDeskBackSig(card);

      const imgEl = el.querySelector('.desk-card-img');
      if (imgEl) {
        const syncDeskCardAspect = () => {
          const activeCard = el._deskCard || card;
          if (!activeCard || !imgEl.naturalWidth || !imgEl.naturalHeight) return;
          if (imgEl.dataset && imgEl.dataset.thumbPending === '1') return;
          if (typeof imgEl.getAttribute === 'function' && imgEl.getAttribute('data-thumb-pending') === '1') return;
          const rawRatio = imgEl.naturalWidth / imgEl.naturalHeight;
          const clampedRatio = Math.min(1.85, Math.max(0.55, rawRatio));
          el.style.setProperty('--desk-card-ratio', clampedRatio.toFixed(4));
          const isLand = imgEl.naturalWidth > imgEl.naturalHeight * 1.05;
          el.dataset.landscape = isLand ? '1' : '0';
          if (activeCard.isLandscape !== isLand) {
            activeCard.isLandscape = isLand;
            el.style.width = `${getDeskCardBaseWidth(activeCard)}px`;
            scheduleLandscapeBatchSave(activeCard);
          }
        };
        imgEl.onload = syncDeskCardAspect;
        if (imgEl.complete && imgEl.naturalWidth > 0 && !isPending) syncDeskCardAspect();
      }

      attachDeskCardInteractions(el, card);
      return el;
    }

    function updateDeskNodeInPlace(el, card, defaultScale, pendingThumbIds) {
      const curScale = card.deskScale || defaultScale;
      el._deskCard = card;
      el.dataset.landscape = card.isLandscape ? '1' : '0';
      el.style.width = `${getDeskCardBaseWidth(card)}px`;
      el.style.left = `${card.deskX}px`;
      el.style.top = `${card.deskY}px`;
      el.style.zIndex = card.deskZ || 1;
      el.style.transform = `rotate(${card.deskRot || 0}deg) scale(${curScale})`;
      el.classList.toggle('desk-card-selected', selectedDeskCardId === card.id);

      const inner = el.querySelector('.desk-flip-inner');
      if (inner) inner.classList.toggle('rotate-y-180', Boolean(card.deskFlipped));

      const imgSig = getDeskImgSig(card);
      const imgEl = el.querySelector('.desk-card-img');
      if (imgEl && (el._deskImgSig !== imgSig || (imgEl.dataset && imgEl.dataset.thumbPending === '1'))) {
        const displayUrl = typeof window.getChekiThumbDisplayUrl === 'function'
          ? window.getChekiThumbDisplayUrl(card)
          : (card.image || '');
        if (displayUrl !== null) {
          if (imgEl.src !== displayUrl) imgEl.src = displayUrl;
          if (imgEl.dataset) delete imgEl.dataset.thumbPending;
          if (typeof imgEl.removeAttribute === 'function') imgEl.removeAttribute('data-thumb-pending');
        } else {
          if (imgEl.dataset) imgEl.dataset.thumbPending = '1';
          if (typeof imgEl.setAttribute === 'function') imgEl.setAttribute('data-thumb-pending', '1');
          imgEl.src = getDeskPlaceholderSvg(card.isLandscape);
          if (pendingThumbIds) pendingThumbIds.push(card.id);
        }
        el._deskImgSig = imgSig;
      }

      const backSig = getDeskBackSig(card);
      if (el._deskBackSig !== backSig) {
        const backEl = el.querySelector('.desk-card-back');
        if (backEl) {
          if (backEl.dataset) backEl.dataset.backBuilt = '0';
          backEl.innerHTML = '';
        }
        el._deskBackSig = backSig;
      }
      if (card.deskFlipped) {
        window.ensureDeskCardBackFace(el, card);
      }
    }

    function mountOrUpdateDeskCards(visibleCards, displayCardsCount, defaultScale) {
      const cardsLayer = document.getElementById('deskCardsLayer');
      if (!cardsLayer) return;

      cardsLayer.classList.toggle('desk-dense-mode', displayCardsCount > 30);
      cancelDeskProgressiveRender();
      const token = _deskRenderToken;

      if (cardsLayer.children.length === 0 && _deskNodeMap.size > 0) {
        _deskNodeMap.clear();
      }

      const visibleIdSet = new Set();
      for (let i = 0; i < visibleCards.length; i++) {
        visibleIdSet.add(visibleCards[i].id);
      }
      const dragId = typeof window !== 'undefined' ? window._deskDraggingCardId : null;
      for (const [id, node] of _deskNodeMap.entries()) {
        if (!visibleIdSet.has(id) && id !== dragId) {
          if (typeof node.remove === 'function') node.remove();
          _deskNodeMap.delete(id);
        }
      }

      const toMount = [];
      const pendingThumbIds = [];
      for (let i = 0; i < visibleCards.length; i++) {
        const card = visibleCards[i];
        const existing = _deskNodeMap.get(card.id);
        if (existing) {
          updateDeskNodeInPlace(existing, card, defaultScale, pendingThumbIds);
        } else {
          toMount.push(card);
        }
      }

      toMount.sort((a, b) => (b.deskZ || 0) - (a.deskZ || 0));

      const appendBatch = (batch) => {
        if (batch.length === 0) return;
        const frag = (typeof document.createDocumentFragment === 'function') ? document.createDocumentFragment() : null;
        for (let i = 0; i < batch.length; i++) {
          const card = batch[i];
          const el = createDeskCardNode(card, defaultScale, pendingThumbIds);
          _deskNodeMap.set(card.id, el);
          if (frag) frag.appendChild(el);
          else cardsLayer.appendChild(el);
        }
        if (frag) cardsLayer.appendChild(frag);
      };

      const syncSlice = toMount.slice(0, DESK_SYNC_BATCH);
      appendBatch(syncSlice);
      if (pendingThumbIds.length > 0 && typeof window.prioritizeChekiThumbGeneration === 'function') {
        window.prioritizeChekiThumbGeneration(pendingThumbIds);
      }

      let cursor = syncSlice.length;
      if (cursor < toMount.length && typeof requestAnimationFrame === 'function') {
        const streamChunk = () => {
          if (token !== _deskRenderToken || currentTab !== 'desk') return;
          const startMs = (typeof performance !== 'undefined' && typeof performance.now === 'function')
            ? performance.now()
            : Date.now();
          const chunk = [];
          const chunkPending = [];
          const frag = (typeof document.createDocumentFragment === 'function') ? document.createDocumentFragment() : null;
          while (cursor < toMount.length && chunk.length < DESK_CHUNK_SIZE) {
            const card = toMount[cursor++];
            if (_deskNodeMap.has(card.id)) continue;
            const el = createDeskCardNode(card, defaultScale, chunkPending);
            _deskNodeMap.set(card.id, el);
            chunk.push(el);
            if (frag) frag.appendChild(el);
            else cardsLayer.appendChild(el);
            const nowMs = (typeof performance !== 'undefined' && typeof performance.now === 'function')
              ? performance.now()
              : Date.now();
            if (nowMs - startMs >= DESK_FRAME_BUDGET_MS) break;
          }
          if (frag) cardsLayer.appendChild(frag);
          if (chunkPending.length > 0 && typeof window.prioritizeChekiThumbGeneration === 'function') {
            window.prioritizeChekiThumbGeneration(chunkPending);
          }
          if (cursor < toMount.length) {
            _deskRenderRafId = requestAnimationFrame(streamChunk);
          } else {
            _deskRenderRafId = null;
          }
        };
        _deskRenderRafId = requestAnimationFrame(streamChunk);
      }
    }

    window.patchDeskCardThumbInPlace = function(cardId, thumbUrl) {
      if (cardId == null || !thumbUrl) return;
      const el = _deskNodeMap.get(cardId);
      if (!el) return;
      const imgEl = el.querySelector('.desk-card-img');
      if (!imgEl) return;
      if (imgEl.dataset) delete imgEl.dataset.thumbPending;
      if (typeof imgEl.removeAttribute === 'function') imgEl.removeAttribute('data-thumb-pending');
      if (imgEl.src !== thumbUrl) imgEl.src = thumbUrl;
      if (el._deskCard) el._deskImgSig = getDeskImgSig(el._deskCard);
    };

    window.patchAllMountedDeskThumbs = function() {
      if (typeof window.getChekiThumbDisplayUrl !== 'function') return;
      const pending = [];
      for (const [id, el] of _deskNodeMap.entries()) {
        const card = el._deskCard;
        if (!card) continue;
        const displayUrl = window.getChekiThumbDisplayUrl(card);
        if (displayUrl !== null) {
          window.patchDeskCardThumbInPlace(id, displayUrl);
        } else {
          pending.push(id);
        }
      }
      if (pending.length > 0 && typeof window.prioritizeChekiThumbGeneration === 'function') {
        window.prioritizeChekiThumbGeneration(pending);
      }
    };

    window.syncDeskViewportNow = function() {
      if (typeof currentTab !== 'undefined' && currentTab !== 'desk') return;
      const canvas = document.getElementById('deskCanvas');
      const cardsLayer = document.getElementById('deskCardsLayer');
      if (!canvas || !cardsLayer) return;
      if (!_deskActiveDisplayCards || _deskActiveDisplayCards.length === 0) return;
      const rect = canvas.getBoundingClientRect();
      const cw = rect.width || 360;
      const ch = rect.height || 480;
      const defaultScale = (deskBgConfig.defaultCardScale || 100) / 100;
      const visible = computeDeskVisibleCards(_deskActiveDisplayCards, cw, ch);
      mountOrUpdateDeskCards(visible, _deskActiveDisplayCards.length, defaultScale);
    };

    window.scheduleDeskViewportSync = function() {
      if (_deskViewportSyncTimer) clearTimeout(_deskViewportSyncTimer);
      _deskViewportSyncTimer = setTimeout(() => {
        _deskViewportSyncTimer = null;
        window.syncDeskViewportNow();
      }, 90);
    };

    function renderDesk() {
      applyDeskBgVisuals();
      const canvas = document.getElementById('deskCanvas');
      const cardsLayer = document.getElementById('deskCardsLayer');
      if (!canvas || !cardsLayer) return;

      const rect = canvas.getBoundingClientRect();
      const cw = rect.width || 360;
      const ch = rect.height || 480;
      const defaultScale = (deskBgConfig.defaultCardScale || 100) / 100;

      const useFastEngine = (
        typeof getDeskFilteredAndLimitedCards === 'function' &&
        typeof mountOrUpdateDeskCards === 'function' &&
        typeof computeDeskVisibleCards === 'function' &&
        typeof document.createDocumentFragment === 'function'
      );

      if (useFastEngine) {
        const res = getDeskFilteredAndLimitedCards();
        const displayCards = res.displayCards;
        let maxBottomY = ch;
        let maxZ = 0;

        for (let idx = 0; idx < displayCards.length; idx++) {
          const card = displayCards[idx];
          if (typeof card.deskX !== 'number') {
            card.deskX = 20 + ((idx * 45) % Math.max(80, cw - 150));
            card.deskY = 20 + ((idx * 55) % Math.max(100, ch - 190));
            card.deskRot = (idx % 2 === 0 ? 1 : -1) * (4 + (idx * 3) % 10);
            card.deskScale = defaultScale;
            card.deskZ = idx + 1;
          }
          if (typeof card.deskFlipped !== 'boolean') card.deskFlipped = false;
          if ((card.deskZ || 0) > maxZ) maxZ = card.deskZ || 0;

          const curScale = card.deskScale || defaultScale;
          const baseH = getDeskCardBaseHeight(card);
          const bottomY = card.deskY + Math.round(baseH * curScale) + 20;
          if (bottomY > maxBottomY) maxBottomY = bottomY;
        }
        if (maxZ > _deskMaxZ) _deskMaxZ = maxZ;

        _deskActiveDisplayCards = displayCards;
        cardsLayer.style.height = `${Math.max(ch, maxBottomY + 60)}px`;
        updateDeskPerfFilterBar(displayCards.length, res.matchedCount);

        const visibleCards = computeDeskVisibleCards(displayCards, cw, ch);
        mountOrUpdateDeskCards(visibleCards, displayCards.length, defaultScale);
        return;
      }

      // Standalone fallback for minimal VM environments without DocumentFragment/helpers
      cardsLayer.innerHTML = '';
      const q = (document.getElementById('searchInput')?.value || '').trim();
      const deskCards = q ? cards.filter(c => cardMatchesSearchQuery(c, q)) : cards;

      let maxBottomY = ch;

      deskCards.forEach((card, idx) => {
        if (typeof card.deskX !== 'number') {
          card.deskX = 20 + ((idx * 45) % Math.max(80, cw - 150));
          card.deskY = 20 + ((idx * 55) % Math.max(100, ch - 190));
          card.deskRot = (idx % 2 === 0 ? 1 : -1) * (4 + (idx * 3) % 10);
          card.deskScale = defaultScale;
          card.deskZ = idx + 1;
        }
        if (typeof card.deskFlipped !== 'boolean') card.deskFlipped = false;

        const curScale = card.deskScale || defaultScale;
        const baseW = getDeskCardBaseWidth(card);
        const baseH = getDeskCardBaseHeight(card);

        if (card.deskY + Math.round(baseH * curScale) + 20 > maxBottomY) {
          maxBottomY = card.deskY + Math.round(baseH * curScale) + 20;
        }

        const el = document.createElement('div');
        el.dataset.id = card.id;
        el.dataset.landscape = card.isLandscape ? '1' : '0';
        el.className = `desk-card-node absolute perspective-1000 select-none touch-none cursor-grab origin-top-left ${selectedDeskCardId === card.id ? 'desk-card-selected' : ''}`;
        el.style.width = `${baseW}px`;
        el.style.left = `${card.deskX}px`;
        el.style.top = `${card.deskY}px`;
        el.style.zIndex = card.deskZ || 1;
        el.style.transform = `rotate(${card.deskRot || 0}deg) scale(${curScale})`;

        const backColor = card.backColor || '#60A5FA';
        const textColor = getContrastTextColor(backColor);
        const backText = (card.note && card.note.trim()) ? card.note : `${card.member || 'Cheki'}`;

        el.innerHTML = `
          <div class="desk-flip-inner transform-style-3d relative w-full ${card.deskFlipped ? 'rotate-y-180' : ''}">
            <div class="backface-hidden w-full">
              <img src="${escHtml(card.image)}" loading="lazy" decoding="async" draggable="false" class="desk-card-img w-full h-auto block rounded-lg shadow-xl pointer-events-none">
            </div>
            <div class="desk-card-back backface-hidden rotate-y-180 absolute inset-0 rounded-xl shadow-xl p-3 flex flex-col justify-between items-center text-center pointer-events-none border border-white/40" style="background-color: ${escHtml(backColor)}; color: ${escHtml(textColor)};">
              <div class="text-[9px] font-bold opacity-85 w-full flex justify-between gap-1">
                <span>${escHtml(card.date || '')}</span>
                <span class="truncate">${card.locationName ? `📍${escHtml(card.locationName)}` : ''}</span>
              </div>
              <div class="font-marker font-bold text-sm leading-snug line-clamp-4 break-words my-auto px-1">${escHtml(backText)}</div>
              <div class="text-[10px] font-black opacity-90 w-full text-right">${escHtml(card.member || '')}</div>
            </div>
          </div>
        `;

        const imgEl = el.querySelector('.desk-card-img');
        const syncDeskCardAspect = () => {
          if (!imgEl || !imgEl.naturalWidth || !imgEl.naturalHeight) return;
          const rawRatio = imgEl.naturalWidth / imgEl.naturalHeight;
          const clampedRatio = Math.min(1.85, Math.max(0.55, rawRatio));
          el.style.setProperty('--desk-card-ratio', clampedRatio.toFixed(4));
          const isLand = imgEl.naturalWidth > imgEl.naturalHeight * 1.05;
          el.dataset.landscape = isLand ? '1' : '0';
          if (card.isLandscape !== isLand) {
            card.isLandscape = isLand;
            el.style.width = `${getDeskCardBaseWidth(card)}px`;
            saveCardToDB(card);
          }
        };
        imgEl.onload = syncDeskCardAspect;
        if (imgEl.complete && imgEl.naturalWidth > 0) syncDeskCardAspect();

        attachDeskCardInteractions(el, card);
        cardsLayer.appendChild(el);
      });

      cardsLayer.style.height = `${Math.max(ch, maxBottomY + 60)}px`;
    }
    renderDesk._wrappedThumbProxy = true;
    renderDesk._wrappedAsyncDecode = true;

    function bringCardToFront(card, el) {
      selectedDeskCardId = card.id;
      if (!_deskMaxZ) {
        _deskMaxZ = cards.reduce((m, c) => Math.max(m, c.deskZ || 1), 1);
      }
      _deskMaxZ = Math.max(_deskMaxZ, card.deskZ || 1) + 1;
      card.deskZ = _deskMaxZ;
      el.style.zIndex = card.deskZ;

      const cardsLayer = document.getElementById('deskCardsLayer');
      if (cardsLayer && typeof cardsLayer.querySelector === 'function') {
        const prevSelected = cardsLayer.querySelector('.desk-card-selected');
        if (prevSelected && prevSelected !== el) prevSelected.classList.remove('desk-card-selected');
      } else {
        document.querySelectorAll('#deskCardsLayer > .desk-card-node').forEach(node => {
          node.classList.toggle('desk-card-selected', Number(node.dataset.id) === card.id);
        });
      }
      el.classList.add('desk-card-selected');
      const nameEl = document.getElementById('deskSelectedName');
      if (nameEl) nameEl.textContent = card.member || '未命名';
      const selBadge = document.getElementById('deskSelectedScaleBadge');
      if (selBadge) selBadge.textContent = `${Math.round((card.deskScale || 1) * 100)}%`;
    }

    function flipSelectedDeskCard() {
      if (!selectedDeskCardId) return;
      const card = cards.find(c => c.id === selectedDeskCardId);
      if (!card) return;
      card.deskFlipped = !card.deskFlipped;
      const node = _deskNodeMap.get(card.id) || document.querySelector(`#deskCardsLayer > div[data-id="${card.id}"]`);
      if (node) {
        if (card.deskFlipped && typeof window.ensureDeskCardBackFace === 'function') {
          window.ensureDeskCardBackFace(node, card);
        }
        const el = node.querySelector('.desk-flip-inner');
        if (el) el.classList.toggle('rotate-y-180', card.deskFlipped);
      }
      saveCardToDB(card);
    }

    function scatterDeskCards() {
      const canvas = document.getElementById('deskCanvas');
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const targetList = getDeskFilteredAndLimitedCards().displayCards;
      const total = targetList.length;
      if (total === 0) return;

      // 1. 根據目前桌布實際大小與縮放比例 (Zoom & Pan)，計算整個可視桌布座標範圍
      const zoomRatio = (deskBgConfig.zoom || 100) / 100;
      const panX = deskBgConfig.panX || 0;
      const panY = deskBgConfig.panY || 0;
      const viewLeft = -panX / zoomRatio;
      const viewTop = -panY / zoomRatio;
      const viewW = (rect.width || 360) / zoomRatio;
      const viewH = (rect.height || 480) / zoomRatio;

      // 2. 採用「均勻網格分區 + 隨機微調」演算法，令 Cheki 平均散佈在整張桌布，不再擠在中間
      const aspect = viewW / Math.max(1, viewH);
      const cols = Math.max(2, Math.ceil(Math.sqrt(total * aspect)));
      const rows = Math.max(2, Math.ceil(total / cols));

      const slots = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          slots.push({ r, c });
        }
      }
      // 隨機洗牌分區位置
      for (let i = slots.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [slots[i], slots[j]] = [slots[j], slots[i]];
      }

      const defaultScale = (deskBgConfig.defaultCardScale || 100) / 100;
      const pad = Math.round(10 / zoomRatio);
      const targetIdSet = new Set(targetList.map(c => c.id));
      const zBase = cards.reduce((m, c) => (targetIdSet.has(c.id) ? m : Math.max(m, c.deskZ || 0)), 0);

      targetList.forEach((card, i) => {
        const sc = card.deskScale || defaultScale;
        const cardW = Math.round(getDeskCardBaseWidth(card) * sc);
        const cardH = Math.round(getDeskCardBaseHeight(card) * sc);

        const usableW = Math.max(20, viewW - cardW - pad * 2);
        const usableH = Math.max(20, viewH - cardH - pad * 2);
        const cellW = usableW / cols;
        const cellH = usableH / rows;

        const slot = slots[i % slots.length];
        const jitterX = (Math.random() - 0.5) * cellW * 0.85;
        const jitterY = (Math.random() - 0.5) * cellH * 0.85;

        const rawX = viewLeft + pad + (slot.c + 0.5) * cellW + jitterX;
        const rawY = viewTop + pad + (slot.r + 0.5) * cellH + jitterY;

        card.deskX = Math.round(Math.max(viewLeft + pad, Math.min(viewLeft + pad + usableW, rawX)));
        card.deskY = Math.round(Math.max(viewTop + pad, Math.min(viewTop + pad + usableH, rawY)));
        card.deskRot = Math.floor(Math.random() * 32) - 16;
        card.deskZ = zBase + i + 1;
      });
      _deskMaxZ = Math.max(_deskMaxZ, zBase + total);
      if (typeof window.saveCardsBatchToDB === 'function') {
        window.saveCardsBatchToDB(targetList);
      } else {
        targetList.forEach(card => saveCardToDB(card));
      }
      renderDesk();
    }

    function neatArrangeDeskCards() {
      const targetList = getDeskFilteredAndLimitedCards().displayCards;
      if (targetList.length === 0) return;

      const canvas = document.getElementById('deskCanvas');
      const rect = canvas.getBoundingClientRect();
      const zoomRatio = (deskBgConfig.zoom || 100) / 100;
      const panX = deskBgConfig.panX || 0;
      const panY = deskBgConfig.panY || 0;

      // 根據目前桌布可視寬度與左上角起點進行整齊排列
      const viewLeft = Math.round(-panX / zoomRatio);
      const viewTop = Math.round(-panY / zoomRatio);
      const viewW = (rect.width || 360) / zoomRatio;

      const targetScale = (deskBgConfig.defaultCardScale || 100) / 100;
      const gap = Math.max(6, Math.round(10 * targetScale));
      const padX = Math.round(10 / zoomRatio);
      let curX = viewLeft + padX;
      let curY = viewTop + Math.round(12 / zoomRatio);
      let rowMaxH = 0;

      const targetIdSet = new Set(targetList.map(c => c.id));
      const zBase = cards.reduce((m, c) => (targetIdSet.has(c.id) ? m : Math.max(m, c.deskZ || 0)), 0);

      targetList.forEach((c, i) => {
        c.deskScale = targetScale;
        const cardW = Math.round(getDeskCardBaseWidth(c) * targetScale);
        const cardH = Math.round(getDeskCardBaseHeight(c) * targetScale);

        if (curX > viewLeft + padX && curX + cardW > viewLeft + viewW - padX) {
          curX = viewLeft + padX;
          curY += rowMaxH + gap;
          rowMaxH = 0;
        }

        c.deskX = Math.round(curX);
        c.deskY = Math.round(curY);
        c.deskRot = 0;
        c.deskZ = zBase + i + 1;

        curX += cardW + gap;
        if (cardH > rowMaxH) rowMaxH = cardH;
      });
      _deskMaxZ = Math.max(_deskMaxZ, zBase + targetList.length);
      if (typeof window.saveCardsBatchToDB === 'function') {
        window.saveCardsBatchToDB(targetList);
      } else {
        targetList.forEach(c => saveCardToDB(c));
      }
      renderDesk();
    }

    // =========================================================================
    // 📸 LIVE CAMERA SCANNER
    // =========================================================================
    async function openLiveCameraScanner() {
      const modal = document.getElementById('liveCameraModal');
      modal.classList.remove('hidden');
      dualShotFirstCanvas = null;
      document.getElementById('dualShotGhostImg').classList.add('hidden');
      document.getElementById('dualShotStepHint').textContent = dualShotEnabled ? '第 1 步：微傾拍第 1 張' : '';
      await startCameraStream();
    }

    async function startCameraStream() {
      stopCameraStream();
      const reqSeq = _cameraStreamReqSeq;
      const isCameraStale = () => {
        const m = document.getElementById('liveCameraModal');
        return reqSeq !== _cameraStreamReqSeq || !m || m.classList.contains('hidden');
      };
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!isCameraStale()) {
          closeLiveCameraScanner();
          triggerSystemCameraInput();
        }
        return;
      }

      const preferredFacing = useFrontCamera ? 'user' : { ideal: 'environment' };
      const constraintTiers = [
        { video: { facingMode: preferredFacing, width: { ideal: 2560 }, height: { ideal: 1920 } }, audio: false },
        { video: { facingMode: preferredFacing }, audio: false },
        { video: true, audio: false }
      ];

      let stream = null;
      let lastErr = null;
      for (let i = 0; i < constraintTiers.length; i++) {
        if (isCameraStale()) return;
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraintTiers[i]);
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const errName = String(err?.name || '');
          const isConstraintErr = /OverconstrainedError|ConstraintNotSatisfiedError|TypeError/i.test(errName);
          if (!isConstraintErr) break;
        }
      }

      if (!stream || lastErr) {
        if (!isCameraStale()) {
          closeLiveCameraScanner();
          const msg = typeof window.t === 'function'
            ? window.t('edit.camPermDeniedToast')
            : '⚠️ 未取得相機權限，請於瀏覽器設定允許相機，或改用「🖼️ 從相簿選取原圖」。';
          if (typeof window.showChekiToast === 'function') window.showChekiToast(msg, 4500);
          else alert(msg);
        }
        return;
      }

      try {
        if (isCameraStale()) {
          try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
          return;
        }
        cameraStream = stream;
        const videoTrack = stream.getVideoTracks?.()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function' && typeof videoTrack.applyConstraints === 'function') {
          try {
            const caps = videoTrack.getCapabilities();
            if (Array.isArray(caps?.focusMode) && caps.focusMode.includes('continuous')) {
              videoTrack.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
            }
          } catch (_) {}
        }
        const video = document.getElementById('cameraVideo');
        if (!video) {
          try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
          cameraStream = null;
          return;
        }
        video.srcObject = stream;
        video.onloadedmetadata = () => {
          if (isCameraStale() || cameraStream !== stream) return;
          setCameraZoom(currentCameraZoom);
          startLiveGlareCheckLoop();
        };
      } catch (err) {
        try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
        if (cameraStream === stream) cameraStream = null;
        if (!isCameraStale()) {
          closeLiveCameraScanner();
          const msg = typeof window.t === 'function'
            ? window.t('edit.camPermDeniedToast')
            : '⚠️ 未取得相機權限，請於瀏覽器設定允許相機，或改用「🖼️ 從相簿選取原圖」。';
          if (typeof window.showChekiToast === 'function') window.showChekiToast(msg, 4500);
          else alert(msg);
        }
      }
    }

    async function setCameraZoom(z) {
      currentCameraZoom = z;
      [1, 1.5, 2].forEach(lvl => {
        const id = lvl === 1.5 ? 'camZoomBtn15' : `camZoomBtn${lvl}`;
        const btn = document.getElementById(id);
        if (btn) {
          btn.className = (lvl === z)
            ? 'px-2.5 py-1 rounded-lg text-[11px] font-black bg-emerald-400 text-zinc-950'
            : 'px-2.5 py-1 rounded-lg text-[11px] font-black text-white';
        }
      });

      const video = document.getElementById('cameraVideo');
      hardwareZoomSupported = false;
      if (cameraStream) {
        const track = cameraStream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === 'function') {
          try {
            const caps = track.getCapabilities();
            if (caps.zoom) {
              const targetZ = Math.min(caps.zoom.max, Math.max(caps.zoom.min, z));
              await track.applyConstraints({ advanced: [{ zoom: targetZ }] });
              hardwareZoomSupported = true;
              if (video) video.style.transform = 'scale(1)';
              return;
            }
          } catch (_) {}
        }
      }
      if (video) {
        video.style.transform = `scale(${z})`;
      }
    }

    function toggleDualShotAntiGlare() {
      dualShotEnabled = !dualShotEnabled;
      dualShotFirstCanvas = null;
      document.getElementById('dualShotGhostImg').classList.add('hidden');
      const btn = document.getElementById('dualShotToggleBtn');
      const hint = document.getElementById('dualShotStepHint');
      if (dualShotEnabled) {
        btn.textContent = '✨ 雙拍消反光: 開啟';
        btn.className = 'px-3 py-1.5 rounded-xl bg-amber-400 text-zinc-950 border border-amber-200 text-[11px] font-black';
        hint.textContent = '第 1 步：微傾拍第 1 張';
      } else {
        btn.textContent = '✨ 雙拍消反光: 關';
        btn.className = 'px-3 py-1.5 rounded-xl bg-zinc-800 border border-zinc-600 text-white text-[11px] font-black';
        hint.textContent = '';
      }
    }

    function captureZoomedVideoFrame(video) {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const z = hardwareZoomSupported ? 1 : (currentCameraZoom || 1);
      const cropW = Math.round(vw / z);
      const cropH = Math.round(vh / z);
      const sx = Math.round((vw - cropW) / 2);
      const sy = Math.round((vh - cropH) / 2);

      const canvas = document.createElement('canvas');
      canvas.width = cropW;
      canvas.height = cropH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, cropW, cropH);
      return canvas;
    }

    function startLiveGlareCheckLoop() {
      if (liveGlareInterval) clearInterval(liveGlareInterval);
      const video = document.getElementById('cameraVideo');
      const glareBadge = document.getElementById('glareWarningBadge');

      liveGlareInterval = setInterval(() => {
        if (!video || !video.videoWidth || !video.videoHeight) return;
        const sw = 120, sh = 120;
        const c = document.createElement('canvas');
        c.width = sw; c.height = sh;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(video, 0, 0, sw, sh);
        const data = ctx.getImageData(30, 25, 60, 70).data;

        let glareCount = 0;
        const total = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          if (lum > 246) glareCount++;
        }
        const hasGlare = (glareCount / total) > 0.05;

        if (glareBadge) {
          if (hasGlare) {
            glareBadge.textContent = '⚠️ 偵測到反光亮斑！請微傾手機 15° 避開眩光';
            glareBadge.className = 'w-full py-1 px-3 rounded-xl bg-amber-500 text-zinc-950 border border-amber-200 text-[11px] font-black text-center animate-pulse';
          } else {
            glareBadge.textContent = '✨ 光線理想（無明顯眩光，拍後可四點拉直對齊白邊）';
            glareBadge.className = 'w-full py-1 px-3 rounded-xl bg-zinc-800/90 text-emerald-300 border border-zinc-700 text-[11px] font-black text-center';
          }
        }
      }, 300);
    }

    function stopCameraStream() {
      _cameraStreamReqSeq++;
      if (liveGlareInterval) {
        clearInterval(liveGlareInterval);
        liveGlareInterval = null;
      }
      if (cameraStream) {
        cameraStream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
        cameraStream = null;
      }
      const video = document.getElementById('cameraVideo');
      if (video) {
        video.onloadedmetadata = null;
        video.srcObject = null;
      }
    }

    function closeLiveCameraScanner() {
      stopCameraStream();
      dualShotFirstCanvas = null;
      document.getElementById('liveCameraModal').classList.add('hidden');
    }

    window.addEventListener('pagehide', () => {
      stopCameraStream();
    });

    function switchCameraFacing() {
      useFrontCamera = !useFrontCamera;
      startCameraStream();
    }

    

    function canvasToBoundedDataUrl(srcCanvas, maxSide = 2048, quality = 0.92) {
      if (!srcCanvas || !srcCanvas.width || !srcCanvas.height) return '';
      if (srcCanvas.width <= maxSide && srcCanvas.height <= maxSide) {
        return srcCanvas.toDataURL('image/jpeg', quality);
      }
      const scale = maxSide / Math.max(srcCanvas.width, srcCanvas.height);
      const outW = Math.max(1, Math.round(srcCanvas.width * scale));
      const outH = Math.max(1, Math.round(srcCanvas.height * scale));
      const tmp = document.createElement('canvas');
      tmp.width = outW;
      tmp.height = outH;
      const tCtx = tmp.getContext('2d');
      tCtx.imageSmoothingEnabled = true;
      tCtx.imageSmoothingQuality = 'high';
      tCtx.drawImage(srcCanvas, 0, 0, outW, outH);
      const out = tmp.toDataURL('image/jpeg', quality);
      tmp.width = 0;
      tmp.height = 0;
      return out;
    }

    function captureLivePhoto() {
      const video = document.getElementById('cameraVideo');
      if (!video || !video.videoWidth) return;
      const frameCanvas = captureZoomedVideoFrame(video);

      if (dualShotEnabled) {
        if (!dualShotFirstCanvas) {
          dualShotFirstCanvas = frameCanvas;
          const ghost = document.getElementById('dualShotGhostImg');
          ghost.src = canvasToBoundedDataUrl(frameCanvas, 1280, 0.85);
          ghost.classList.remove('hidden');
          document.getElementById('dualShotStepHint').textContent = '📸 已拍第1張！請微調角度避開反光，再按快門合成';
          return;
        } else {
          const firstCanvas = dualShotFirstCanvas;
          const blended = blendDualShotAntiGlare(firstCanvas, frameCanvas);
          dualShotFirstCanvas = null;
          firstCanvas.width = 0; firstCanvas.height = 0;
          frameCanvas.width = 0; frameCanvas.height = 0;
          document.getElementById('dualShotGhostImg').classList.add('hidden');
          const dataUrl = canvasToBoundedDataUrl(blended, 2048, 0.92);
          blended.width = 0; blended.height = 0;
          closeLiveCameraScanner();
          compressAndSetImage(dataUrl, true);
          return;
        }
      }

      const dataUrl = canvasToBoundedDataUrl(frameCanvas, 2048, 0.92);
      frameCanvas.width = 0; frameCanvas.height = 0;
      closeLiveCameraScanner();
      compressAndSetImage(dataUrl, true);
    }

    // =========================================================================
    // 📐 4-POINT PERSPECTIVE HOMOGRAPHY WARP
    // =========================================================================
    function setRectToQuadCorners(left, top, right, bottom) {
      cropCorners = {
        nw: { x: left, y: top },
        ne: { x: right, y: top },
        se: { x: right, y: bottom },
        sw: { x: left, y: bottom }
      };
    }

    function openCropperModal() {
      const baseSrc = uncroppedOriginalDataUrl || rawUploadDataUrl || currentUploadDataUrl;
      if (!baseSrc) return;
      const modal = document.getElementById('cropperModal');
      const img = document.getElementById('cropTargetImg');
      cropFineRotDeg = 0;
      const rotSlider = document.getElementById('cropFineRotSlider');
      const rotLabel = document.getElementById('fineRotLabel');
      if (rotSlider) rotSlider.value = 0;
      if (rotLabel) rotLabel.textContent = '0°';

      const baseImg = new Image();
      baseImg.onload = () => {
        cropBaseUnrotatedImg = baseImg;
        img.onload = () => {
          setCropPresetRatio(54, 86);
        };
        img.src = baseSrc;
      };
      baseImg.src = baseSrc;
      modal.classList.remove('hidden');
    }

    
    function setCropPresetRatio(wRatio, hRatio) {
      const img = document.getElementById('cropTargetImg');
      if (!img || !img.naturalWidth) return;
      const targetAspect = wRatio / hRatio;
      const imgAspect = img.naturalWidth / img.naturalHeight;

      let boxWPercent, boxHPercent;
      if (imgAspect > targetAspect) {
        boxHPercent = 80;
        boxWPercent = (boxHPercent * targetAspect) / imgAspect;
      } else {
        boxWPercent = 80;
        boxHPercent = (boxWPercent * imgAspect) / targetAspect;
      }
      boxWPercent = Math.min(92, Math.max(25, boxWPercent));
      boxHPercent = Math.min(92, Math.max(25, boxHPercent));

      const left = Math.round((50 - boxWPercent / 2) * 10) / 10;
      const right = Math.round((50 + boxWPercent / 2) * 10) / 10;
      const top = Math.round((50 - boxHPercent / 2) * 10) / 10;
      const bottom = Math.round((50 + boxHPercent / 2) * 10) / 10;
      setRectToQuadCorners(left, top, right, bottom);
      updateCropBoxUI(`📏 標準 ${wRatio}×${hRatio}mm 比例（拉動四角對準白邊）`);
    }

    function setCropFullImage() {
      setRectToQuadCorners(0.5, 0.5, 99.5, 99.5);
      updateCropBoxUI('🔲 原圖 100% 範圍（不裁切）');
    }

    function closeCropperModal() {
      document.getElementById('cropperModal').classList.add('hidden');
      document.getElementById('cropLoupe').classList.add('hidden');
    }

    function lerpPoint(pA, pB, t) {
      return { x: pA.x + (pB.x - pA.x) * t, y: pA.y + (pB.y - pA.y) * t };
    }

    function bilerpQuad(nw, ne, se, sw, u, v) {
      const topP = lerpPoint(nw, ne, u);
      const botP = lerpPoint(sw, se, u);
      return lerpPoint(topP, botP, v);
    }

    function updateCropBoxUI(customLabel) {
      const { nw, ne, se, sw } = cropCorners;

      const maskPath = document.getElementById('cropMaskPath');
      const outerPoly = document.getElementById('cropOuterPoly');
      const innerPoly = document.getElementById('cropInnerGuidePoly');

      if (maskPath) {
        maskPath.setAttribute('d', `M0,0 L100,0 L100,100 L0,100 Z M${nw.x},${nw.y} L${ne.x},${ne.y} L${se.x},${se.y} L${sw.x},${sw.y} Z`);
      }
      if (outerPoly) {
        outerPoly.setAttribute('points', `${nw.x},${nw.y} ${ne.x},${ne.y} ${se.x},${se.y} ${sw.x},${sw.y}`);
      }
      if (innerPoly) {
        const inNW = bilerpQuad(nw, ne, se, sw, 0.075, 0.08);
        const inNE = bilerpQuad(nw, ne, se, sw, 0.925, 0.08);
        const inSE = bilerpQuad(nw, ne, se, sw, 0.925, 0.79);
        const inSW = bilerpQuad(nw, ne, se, sw, 0.075, 0.79);
        innerPoly.setAttribute('points', `${inNW.x.toFixed(1)},${inNW.y.toFixed(1)} ${inNE.x.toFixed(1)},${inNE.y.toFixed(1)} ${inSE.x.toFixed(1)},${inSE.y.toFixed(1)} ${inSW.x.toFixed(1)},${inSW.y.toFixed(1)}`);
      }

      const setPos = (id, pt) => {
        const el = document.getElementById(id);
        if (el) { el.style.left = `${pt.x}%`; el.style.top = `${pt.y}%`; }
      };
      setPos('handleNW', nw);
      setPos('handleNE', ne);
      setPos('handleSE', se);
      setPos('handleSW', sw);

      setPos('handleN', lerpPoint(nw, ne, 0.5));
      setPos('handleS', lerpPoint(sw, se, 0.5));
      setPos('handleW', lerpPoint(nw, sw, 0.5));
      setPos('handleE', lerpPoint(ne, se, 0.5));

      const centerHandle = document.getElementById('cropCenterMoveHandle');
      if (centerHandle) {
        const minX = Math.max(nw.x, sw.x) + 6;
        const maxX = Math.min(ne.x, se.x) - 6;
        const minY = Math.max(nw.y, ne.y) + 6;
        const maxY = Math.min(sw.y, se.y) - 6;
        if (maxX > minX && maxY > minY) {
          centerHandle.style.left = `${minX}%`;
          centerHandle.style.top = `${minY}%`;
          centerHandle.style.width = `${maxX - minX}%`;
          centerHandle.style.height = `${maxY - minY}%`;
        }
      }

      const img = document.getElementById('cropTargetImg');
      const indicator = document.getElementById('cropSizeIndicator');
      if (img && img.naturalWidth && indicator) {
        const topW = Math.hypot((ne.x - nw.x) * img.naturalWidth, (ne.y - nw.y) * img.naturalHeight) / 100;
        const leftH = Math.hypot((sw.x - nw.x) * img.naturalWidth, (sw.y - nw.y) * img.naturalHeight) / 100;
        const sizeDesc = classifyChekiDimension(topW, leftH);
        indicator.textContent = customLabel || `💎 輸出畫質：${sizeDesc}`;
      }
    }

    function updateMagnifierLoupe(pctX, pctY, labelText) {
      const loupe = document.getElementById('cropLoupe');
      const canvas = document.getElementById('cropLoupeCanvas');
      const img = document.getElementById('cropTargetImg');
      if (!loupe || !canvas || !img || !img.naturalWidth) return;

      loupe.classList.remove('hidden');
      if (pctX < 45 && pctY < 45) {
        loupe.style.left = 'auto';
        loupe.style.right = '8px';
      } else {
        loupe.style.right = 'auto';
        loupe.style.left = '8px';
      }

      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, 112, 112);

      const srcX = (pctX / 100) * img.naturalWidth;
      const srcY = (pctY / 100) * img.naturalHeight;
      const radius = Math.max(28, Math.round(Math.min(img.naturalWidth, img.naturalHeight) * 0.06));

      ctx.drawImage(
        img,
        srcX - radius, srcY - radius, radius * 2, radius * 2,
        0, 0, 112, 112
      );
      const tag = document.getElementById('cropLoupeCornerTag');
      if (tag) tag.textContent = labelText || '';
    }

    (function initCropHandles() {
      let activeHandle = null;
      let startMouseX = 0, startMouseY = 0;
      let startCorners = null;

      const workspace = document.getElementById('cropWorkspace');
      if (workspace) {
        workspace.addEventListener('touchstart', (e) => {
          if (e.target.closest('.crop-handle')) {
            e.preventDefault();
          }
        }, { passive: false });
      }

      window.addEventListener('pointerdown', (e) => {
        const handleEl = e.target.closest('.crop-handle');
        if (!handleEl) return;
        e.preventDefault();
        e.stopPropagation();
        activeHandle = handleEl.dataset.handle;
        startMouseX = e.clientX;
        startMouseY = e.clientY;
        startCorners = JSON.parse(JSON.stringify(cropCorners));
        try { handleEl.setPointerCapture(e.pointerId); } catch (_) {}
      }, { passive: false });

      window.addEventListener('pointermove', (e) => {
        if (!activeHandle) return;
        e.preventDefault();
        const wrapper = document.getElementById('cropImgWrapper');
        const rect = wrapper.getBoundingClientRect();
        if (!rect.width || !rect.height) return;

        const px = Math.max(0.5, Math.min(99.5, ((e.clientX - rect.left) / rect.width) * 100));
        const py = Math.max(0.5, Math.min(99.5, ((e.clientY - rect.top) / rect.height) * 100));
        const dxPct = ((e.clientX - startMouseX) / rect.width) * 100;
        const dyPct = ((e.clientY - startMouseY) / rect.height) * 100;

        if (activeHandle === 'nw' || activeHandle === 'ne' || activeHandle === 'se' || activeHandle === 'sw') {
          cropCorners[activeHandle] = { x: Math.round(px * 10) / 10, y: Math.round(py * 10) / 10 };
          updateMagnifierLoupe(px, py, activeHandle.toUpperCase());
        } else if (activeHandle === 'n') {
          cropCorners.nw.y = Math.max(0.5, Math.min(95, startCorners.nw.y + dyPct));
          cropCorners.ne.y = Math.max(0.5, Math.min(95, startCorners.ne.y + dyPct));
          updateMagnifierLoupe((cropCorners.nw.x + cropCorners.ne.x) / 2, cropCorners.nw.y, 'TOP');
        } else if (activeHandle === 's') {
          cropCorners.sw.y = Math.max(5, Math.min(99.5, startCorners.sw.y + dyPct));
          cropCorners.se.y = Math.max(5, Math.min(99.5, startCorners.se.y + dyPct));
          updateMagnifierLoupe((cropCorners.sw.x + cropCorners.se.x) / 2, cropCorners.sw.y, 'BOT');
        } else if (activeHandle === 'w') {
          cropCorners.nw.x = Math.max(0.5, Math.min(95, startCorners.nw.x + dxPct));
          cropCorners.sw.x = Math.max(0.5, Math.min(95, startCorners.sw.x + dxPct));
          updateMagnifierLoupe(cropCorners.nw.x, (cropCorners.nw.y + cropCorners.sw.y) / 2, 'LEFT');
        } else if (activeHandle === 'e') {
          cropCorners.ne.x = Math.max(5, Math.min(99.5, startCorners.ne.x + dxPct));
          cropCorners.se.x = Math.max(5, Math.min(99.5, startCorners.se.x + dxPct));
          updateMagnifierLoupe(cropCorners.ne.x, (cropCorners.ne.y + cropCorners.se.y) / 2, 'RIGHT');
        } else if (activeHandle === 'move') {
          ['nw', 'ne', 'se', 'sw'].forEach(k => {
            cropCorners[k].x = Math.max(0.5, Math.min(99.5, startCorners[k].x + dxPct));
            cropCorners[k].y = Math.max(0.5, Math.min(99.5, startCorners[k].y + dyPct));
          });
        }

        updateCropBoxUI();
      }, { passive: false });

      const endDrag = () => {
        activeHandle = null;
        const loupe = document.getElementById('cropLoupe');
        if (loupe) loupe.classList.add('hidden');
      };
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
    })();

    let filterDebounceTimer = null;
    let _filterPreviewSeq = 0;
    let _filterPreviewPendingPromise = null;
    let _isSavingCard = false;

    function cancelPendingFilterPreview() {
      _filterPreviewSeq++;
      if (filterDebounceTimer) {
        clearTimeout(filterDebounceTimer);
        filterDebounceTimer = null;
      }
      _filterPreviewPendingPromise = null;
    }
    // --- INSPECT MODAL ---
    let _editHydrateSeq = 0;
    let _editHydratePromise = null;

    function openInspectModal(id) {
      const card = cards.find(c => c.id === id);
      if (!card) return;
      inspectingCardId = id;
      document.getElementById('inspectMemberTitle').textContent = card.member || '未命名';
      const inspectImgEl = document.getElementById('inspectImg');
      if (inspectImgEl) {
        inspectImgEl.src = (typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(card) : (card?.image || ''));
        if (!card.image && card.hasExternalImage && typeof window.getCardFullImage === 'function') {
          window.getCardFullImage(card).then((fullImg) => {
            if (fullImg && inspectingCardId === id) {
              const curEl = document.getElementById('inspectImg');
              if (curEl) curEl.src = fullImg;
            }
          });
        }
      }
      document.getElementById('inspectBackDate').textContent = card.date || '';
      document.getElementById('inspectBackLocation').textContent = card.locationName ? `📍 ${card.locationName}` : '';
      document.getElementById('inspectBackNote').textContent = card.note || '（尚無背面筆記）';
      document.getElementById('inspectBackMember').textContent = card.member || '';

      const backCard = document.getElementById('inspectBackCard');
      const bg = card.backColor || '#60A5FA';
      backCard.style.backgroundColor = bg;
      backCard.style.color = getContrastTextColor(bg);

      renderInspectAlbumBadges(card);

      const locBox = document.getElementById('inspectLocationBadgeBox');
      if (card.locationName || (typeof card.lat === 'number' && typeof card.lng === 'number')) {
        const query = (typeof card.lat === 'number' && typeof card.lng === 'number')
          ? `${card.lat},${card.lng}`
          : encodeURIComponent(card.locationName);
        const label = card.locationName || `${card.lat}, ${card.lng}`;
        locBox.innerHTML = `
          <a href="https://www.google.com/maps/search/?api=1&query=${escHtml(query)}" target="_blank" class="inline-flex items-center gap-1 px-3 py-0.5 rounded-full bg-blue-500/80 text-white border border-blue-300 text-[11px] font-black">
            📍 ${escHtml(label)} (點此開啟地圖)
          </a>
        `;
      } else {
        locBox.innerHTML = '';
      }

      document.getElementById('inspectFlipInner').classList.remove('rotate-y-180');
      document.getElementById('inspectFavBtn').style.opacity = card.fav ? '1' : '0.4';
      document.getElementById('inspectModal').classList.remove('hidden');
    }

    function renderInspectAlbumBadges(card) {
      const box = document.getElementById('inspectAlbumsBadges');
      if (!box) return;
      const cardAlbs = getCardAlbums(card);
      box.innerHTML = cardAlbs.map(a => `
        <span onclick="openQuickMoveAlbumsModal()" class="cursor-pointer px-2.5 py-0.5 rounded-full bg-white/20 text-white border border-white/40 text-[11px] font-bold">
          📁 ${escHtml(a)}
        </span>
      `).join('');
    }

    function closeInspectModal() {
      document.getElementById('inspectModal').classList.add('hidden');
      inspectingCardId = null;
    }

    function toggleInspectFlip() {
      document.getElementById('inspectFlipInner').classList.toggle('rotate-y-180');
    }

    async function toggleInspectFav() {
      const card = cards.find(c => c.id === inspectingCardId);
      if (!card) return;
      card.fav = !card.fav;
      document.getElementById('inspectFavBtn').style.opacity = card.fav ? '1' : '0.4';
      await saveCardToDB(card);
      updateHeaderStats();
      renderCurrentTab();
    }

    async function deleteInspectCard() {
      if (!confirm('確定要刪除這張拍立得嗎？')) return;
      const ok = await deleteCardFromDB(inspectingCardId);
      if (!ok) return;
      cards = cards.filter(c => c.id !== inspectingCardId);
      closeInspectModal();
      updateHeaderStats();
      renderCurrentTab();
    }
    
    // --- ADD / EDIT MODAL ---
    function renderEditAlbumPills() {
      const container = document.getElementById('editAlbumPillsContainer');
      container.innerHTML = '';
      albums.forEach(alb => {
        const active = editingSelectedAlbums.has(alb);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `px-3 py-1 rounded-full text-xs font-black border-2 border-cheki-dark transition ${active ? 'bg-cheki-accent text-white' : 'bg-zinc-100 text-zinc-600'}`;
        btn.textContent = `${active ? '✓ ' : ''}${alb}`;
        btn.onclick = () => {
          if (editingSelectedAlbums.has(alb)) {
            if (editingSelectedAlbums.size > 1) editingSelectedAlbums.delete(alb);
          } else {
            editingSelectedAlbums.add(alb);
          }
          renderEditAlbumPills();
        };
        container.appendChild(btn);
      });
    }

    function populateMemberSuggestions() {
      const sugBox = document.getElementById('quickMemberSuggestions');
      const defaultPref = (typeof userOshiProfile !== 'undefined' && userOshiProfile?.defaultOshi) ? [userOshiProfile.defaultOshi] : [];
      const existingNames = [...new Set([...defaultPref, ...cards.map(c => (c.member || '').trim()).filter(Boolean)])];
      sugBox.innerHTML = existingNames.map(name => `
        <button type="button" onclick="document.getElementById('cardMemberInput').value='${escJsAttr(name)}'" class="px-2.5 py-0.5 rounded-full bg-pink-100 border border-pink-300 text-[11px] font-bold shrink-0">
          ${escHtml(name)}
        </button>
      `).join('');
    }

    function openAddModal() {
      cancelPendingFilterPreview();
      editingCardId = null;
      uncroppedOriginalDataUrl = '';
      rawUploadDataUrl = '';
      currentUploadDataUrl = '';
      const defaultAlb = (selectedAlbumFilter !== 'ALL' && albums.includes(selectedAlbumFilter)) ? selectedAlbumFilter : (albums[0] || '預設相簿');
      editingSelectedAlbums = new Set([defaultAlb]);
      renderEditAlbumPills();
      populateMemberSuggestions();
      renderQuickVenuePills();

      document.getElementById('modalTitle').textContent = typeof window.t === 'function' ? window.t('edit.addTitle') : '✨ 新增拍立得';
      document.getElementById('cardMemberInput').value = (typeof userOshiProfile !== 'undefined' && userOshiProfile?.defaultOshi) ? userOshiProfile.defaultOshi : '';
      document.getElementById('cardDateInput').value = getLocalDateISO();
      document.getElementById('cardLocationInput').value = '';
      clearEditLocationPin();
      toggleEditMapPicker(false);

      document.getElementById('cardNoteInput').value = '';
      initFilterHistory({ sharpen: 0, deglare: 0, brightness: 100, contrast: 100 });
      document.getElementById('previewContainer').classList.add('hidden');
      selectBackColor('#60A5FA');
      document.getElementById('editCardModal').classList.remove('hidden');
    }

    function createNeutralFilterConfig() {
      return { sharpen: 0, deglare: 0, brightness: 100, contrast: 100 };
    }

    function isNeutralFilterConfig(cfg) {
      if (!cfg || typeof cfg !== 'object') return true;
      return (Number(cfg.sharpen) || 0) === 0 &&
             (Number(cfg.deglare) || 0) === 0 &&
             (cfg.brightness === undefined || Number(cfg.brightness) === 100) &&
             (cfg.contrast === undefined || Number(cfg.contrast) === 100);
    }

    function openEditFromInspect() {
      const card = cards.find(c => c.id === inspectingCardId);
      if (!card) return;
      cancelPendingFilterPreview();
      const targetId = card.id;
      closeInspectModal();

      editingCardId = targetId;
      const mainSaveBtn = document.getElementById('mainSaveCardBtn') || document.querySelector('#editCardModal button[onclick="saveCard()"]');
      const nextSaveBtn = document.getElementById('saveAndNextCardBtn');
      const sizeTag = document.getElementById('detectedSizeTag');
      const seq = ++_editHydrateSeq;
      _editHydratePromise = null;

      editingSelectedAlbums = new Set(getCardAlbums(card));
      renderEditAlbumPills();
      populateMemberSuggestions();
      renderQuickVenuePills();

      document.getElementById('modalTitle').textContent = '✏️ 編輯拍立得與地點';
      document.getElementById('cardMemberInput').value = card.member || '';
      document.getElementById('cardDateInput').value = card.date || '';
      document.getElementById('cardLocationInput').value = card.locationName || '';

      if (typeof card.lat === 'number' && typeof card.lng === 'number') {
        setEditLocationPin(card.lat, card.lng, true);
      } else {
        clearEditLocationPin();
        toggleEditMapPicker(false);
      }

      document.getElementById('cardNoteInput').value = card.note || '';
      const previewImg = document.getElementById('editPreviewImg');
      document.getElementById('previewContainer').classList.remove('hidden');
      selectBackColor(card.backColor || '#60A5FA');

      if (card.image) {
        const hasDistinctBase = Boolean(card.baseImage && card.baseImage !== card.image);
        rawUploadDataUrl = hasDistinctBase ? card.baseImage : card.image;
        uncroppedOriginalDataUrl = card.uncroppedImage || rawUploadDataUrl;
        currentUploadDataUrl = card.image;
        initFilterHistory(hasDistinctBase ? (card.filterConfig || createNeutralFilterConfig()) : createNeutralFilterConfig());
        if (previewImg) previewImg.src = card.image;
        if (mainSaveBtn) mainSaveBtn.disabled = false;
        if (nextSaveBtn) nextSaveBtn.disabled = false;
      } else {
        rawUploadDataUrl = '';
        uncroppedOriginalDataUrl = '';
        currentUploadDataUrl = '';
        initFilterHistory(createNeutralFilterConfig());
        if (previewImg) previewImg.src = (typeof window.getCardDisplaySrc === 'function' ? window.getCardDisplaySrc(card) : (card?.image || ''));
        if (mainSaveBtn) mainSaveBtn.disabled = true;
        if (nextSaveBtn) nextSaveBtn.disabled = true;
        if (sizeTag) sizeTag.textContent = '⏳ 載入高畫質原圖中...';

        if (typeof window.getCardImageRecord === 'function') {
          const p = window.getCardImageRecord(card).then((rec) => {
            if (seq !== _editHydrateSeq || editingCardId !== targetId) return;
            const fullImg = (rec && rec.image) || '';
            if (!fullImg) {
              if (sizeTag) sizeTag.textContent = '⚠️ 找不到原圖紀錄';
              return;
            }
            const hasDistinctBase = Boolean(rec.baseImage && rec.baseImage !== fullImg);
            rawUploadDataUrl = hasDistinctBase ? rec.baseImage : fullImg;
            uncroppedOriginalDataUrl = rec.uncroppedImage || rawUploadDataUrl;
            currentUploadDataUrl = fullImg;
            initFilterHistory(hasDistinctBase ? (card.filterConfig || createNeutralFilterConfig()) : createNeutralFilterConfig());
            if (previewImg) previewImg.src = fullImg;
            if (sizeTag) sizeTag.textContent = '💎 已載入高畫質原圖';
            if (typeof window._onEditCardImageHydrated === 'function') {
              window._onEditCardImageHydrated(card, rec);
            }
          }).finally(() => {
            if (seq === _editHydrateSeq) {
              _editHydratePromise = null;
              if (mainSaveBtn) mainSaveBtn.disabled = false;
              if (nextSaveBtn) nextSaveBtn.disabled = false;
            }
          });
          _editHydratePromise = p;
        }
      }
      document.getElementById('editCardModal').classList.remove('hidden');
    }

    function closeEditModal() {
      cancelPendingFilterPreview();
      if (typeof _editHydrateSeq !== 'undefined') _editHydrateSeq++;
      if (typeof _editHydratePromise !== 'undefined') _editHydratePromise = null;
      const mainSaveBtn = document.getElementById('mainSaveCardBtn') || document.querySelector('#editCardModal button[onclick="saveCard()"]');
      const nextSaveBtn = document.getElementById('saveAndNextCardBtn');
      if (mainSaveBtn) mainSaveBtn.disabled = false;
      if (nextSaveBtn) nextSaveBtn.disabled = false;
      if (typeof window.clearPendingCameraDraft === 'function') window.clearPendingCameraDraft();
      document.getElementById('editCardModal').classList.add('hidden');
      uncroppedOriginalDataUrl = '';
      rawUploadDataUrl = '';
      currentUploadDataUrl = '';
      if (typeof _preRemasterTrueOriginal !== 'undefined') _preRemasterTrueOriginal = '';
      const prevImg = document.getElementById('editPreviewImg');
      if (prevImg) prevImg.removeAttribute('src');
      const cropImg = document.getElementById('cropTargetImg');
      if (cropImg) cropImg.removeAttribute('src');
    }

    // 🎨 選取背面卡紙顏色（支援 16 款預設應援色 + 自訂調色盤 + 即時顯示顏色名稱與最佳文字對比）
    function selectBackColor(color, customLabel) {
      const upperColor = (color || '#60A5FA').toUpperCase();
      selectedBackColor = upperColor;

      document.querySelectorAll('#backColorPicker button').forEach(btn => {
        const isMatch = (btn.dataset.color || '').toUpperCase() === upperColor;
        btn.style.transform = isMatch ? 'scale(1.22)' : 'scale(1)';
        btn.style.boxShadow = isMatch ? '0 0 0 2.5px #FF5C8A' : 'none';
      });

      const customInput = document.getElementById('customBackColorInput');
      if (customInput && /^#[0-9A-F]{6}$/i.test(upperColor)) {
        customInput.value = upperColor;
      }

      const badge = document.getElementById('selectedColorNameBadge');
      if (badge) {
        const name = customLabel || BACK_COLOR_NAMES[upperColor] || `自訂色 (${upperColor})`;
        badge.textContent = `🎨 ${name}`;
        badge.style.backgroundColor = upperColor;
        badge.style.color = getContrastTextColor(upperColor);
      }
    }

    const CAMERA_DRAFT_STORAGE_KEY = 'cheki_pending_camera_draft';

    function savePendingCameraDraft(context = 'cheki', extra = {}) {
      try {
        if (typeof sessionStorage === 'undefined') return;
        const payload = {
          ts: Date.now(),
          context: context || 'cheki',
          tab: typeof currentTab === 'string' ? currentTab : 'desk',
          editingCardId: editingCardId ?? null,
          member: document.getElementById('cardMemberInput')?.value || '',
          date: document.getElementById('cardDateInput')?.value || '',
          locationName: document.getElementById('cardLocationInput')?.value || '',
          note: document.getElementById('cardNoteInput')?.value || '',
          albums: typeof editingSelectedAlbums !== 'undefined' && editingSelectedAlbums ? [...editingSelectedAlbums] : [],
          backColor: typeof selectedBackColor === 'string' ? selectedBackColor : '#60A5FA',
          priceAmount: document.getElementById('cardPriceAmountInput')?.value || '',
          priceCurrency: document.getElementById('cardPriceCurrencySelect')?.value || '',
          ...extra
        };
        sessionStorage.setItem(CAMERA_DRAFT_STORAGE_KEY, JSON.stringify(payload));
      } catch (_) {}
    }

    function readPendingCameraDraft() {
      try {
        if (typeof sessionStorage === 'undefined') return null;
        const raw = sessionStorage.getItem(CAMERA_DRAFT_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        const age = Date.now() - Number(parsed.ts || 0);
        if (!Number.isFinite(age) || age < 0 || age > 5 * 60 * 1000) {
          sessionStorage.removeItem(CAMERA_DRAFT_STORAGE_KEY);
          return null;
        }
        return parsed;
      } catch (_) {
        return null;
      }
    }

    function clearPendingCameraDraft() {
      try {
        if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(CAMERA_DRAFT_STORAGE_KEY);
      } catch (_) {}
    }

    function triggerSystemCameraInput() {
      savePendingCameraDraft('cheki');
      if (window.ChekiNative?.isNative?.() && typeof window.ChekiNative.captureCameraPhoto === 'function') {
        Promise.resolve(window.ChekiNative.captureCameraPhoto('cheki'))
          .then((handled) => {
            if (!handled) document.getElementById('cameraDirectInput')?.click();
          })
          .catch(() => {
            document.getElementById('cameraDirectInput')?.click();
          });
        return;
      }
      document.getElementById('cameraDirectInput')?.click();
    }

    function restorePendingCameraDraftIfAny() {
      const draft = readPendingCameraDraft();
      if (!draft || (draft.context && draft.context !== 'cheki')) return false;
      clearPendingCameraDraft();

      try {
        if (draft.tab && ['albums', 'binder', 'calendar', 'stats', 'desk'].includes(draft.tab) && draft.tab !== currentTab && typeof switchTab === 'function') {
          switchTab(draft.tab);
        }
        if (draft.editingCardId && Array.isArray(cards) && cards.some(c => c.id === draft.editingCardId) && typeof window.openEditFromInspect === 'function') {
          inspectingCardId = draft.editingCardId;
          window.openEditFromInspect();
        } else if (typeof window.openAddModal === 'function') {
          window.openAddModal();
        } else {
          document.getElementById('editCardModal')?.classList.remove('hidden');
        }

        const memEl = document.getElementById('cardMemberInput');
        if (memEl && typeof draft.member === 'string') memEl.value = draft.member;
        const dateEl = document.getElementById('cardDateInput');
        if (dateEl && typeof draft.date === 'string' && draft.date) dateEl.value = draft.date;
        const locEl = document.getElementById('cardLocationInput');
        if (locEl && typeof draft.locationName === 'string') locEl.value = draft.locationName;
        const noteEl = document.getElementById('cardNoteInput');
        if (noteEl && typeof draft.note === 'string') noteEl.value = draft.note;
        if (Array.isArray(draft.albums) && draft.albums.length > 0) {
          editingSelectedAlbums = new Set(draft.albums);
          if (typeof renderEditAlbumPills === 'function') renderEditAlbumPills();
        }
        if (draft.backColor && typeof selectBackColor === 'function') {
          selectBackColor(draft.backColor);
        }
        const priceEl = document.getElementById('cardPriceAmountInput');
        if (priceEl && draft.priceAmount !== undefined) priceEl.value = String(draft.priceAmount);
        const curEl = document.getElementById('cardPriceCurrencySelect');
        if (curEl && draft.priceCurrency) curEl.value = draft.priceCurrency;

        const restoredPhoto = window.__chekiRestoredCameraPhoto;
        if (restoredPhoto) {
          window.__chekiRestoredCameraPhoto = null;
          if (typeof window.compressAndSetImage === 'function') {
            window.compressAndSetImage(restoredPhoto, true);
          }
          const okMsg = typeof window.t === 'function' ? window.t('edit.camPhotoRestoredToast') : '📸 已自動還原剛才拍攝的相片！';
          if (typeof window.showChekiToast === 'function') window.showChekiToast(okMsg, 4000);
        } else {
          const recMsg = typeof window.t === 'function'
            ? window.t('edit.camReloadRecoveredToast')
            : '🔄 系統相機剛才佔用過多記憶體令頁面重整，已自動幫你還原編輯畫面！建議改用「📸 內建相機拍照」就不會彈回首頁。';
          if (typeof window.showChekiToast === 'function') window.showChekiToast(recMsg, 5500);
        }
        return true;
      } catch (err) {
        console.warn('[ChekiPocket] restorePendingCameraDraftIfAny error:', err);
        return false;
      }
    }

    window.savePendingCameraDraft = savePendingCameraDraft;
    window.readPendingCameraDraft = readPendingCameraDraft;
    window.clearPendingCameraDraft = clearPendingCameraDraft;
    window.triggerSystemCameraInput = triggerSystemCameraInput;
    window.restorePendingCameraDraftIfAny = restorePendingCameraDraftIfAny;

    function handlePhotoUpload(e) {
      const inputEl = e?.target;
      const file = inputEl?.files?.[0];
      if (!file) return;
      clearPendingCameraDraft();

      const clearInput = () => {
        try { if (inputEl) inputEl.value = ''; } catch (_) {}
      };
      const showDecodeErr = () => {
        const msg = typeof window.t === 'function'
          ? window.t('edit.photoDecodeError')
          : '❌ 無法讀取或解碼這張相片（檔案可能過大或格式不支援），請重試或改用內建相機。';
        if (typeof window.showChekiToast === 'function') window.showChekiToast(msg, 4500);
        else alert(msg);
      };

      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const objUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          try {
            const maxSide = 2048;
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            if (!w || !h) throw new Error('Invalid image dimensions');
            if (w > maxSide || h > maxSide) {
              if (w > h) { h = Math.round(h * (maxSide / w)); w = maxSide; }
              else { w = Math.round(w * (maxSide / h)); h = maxSide; }
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, w, h);
            const outDataUrl = canvas.toDataURL('image/jpeg', 0.92);
            canvas.width = 0;
            canvas.height = 0;
            compressAndSetImage(outDataUrl, true);
          } catch (_) {
            showDecodeErr();
          } finally {
            try { URL.revokeObjectURL(objUrl); } catch (_) {}
            clearInput();
          }
        };
        img.onerror = () => {
          try { URL.revokeObjectURL(objUrl); } catch (_) {}
          clearInput();
          showDecodeErr();
        };
        img.src = objUrl;
        return;
      }

      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          compressAndSetImage(ev.target.result, true);
        } finally {
          clearInput();
        }
      };
      reader.onerror = () => {
        clearInput();
        showDecodeErr();
      };
      reader.readAsDataURL(file);
    }

    

    function rotateUploadImage(deg) {
      if (!rawUploadDataUrl) return;
      const srcSnap = rawUploadDataUrl;
      const seq = ++_filterPreviewSeq;
      if (filterDebounceTimer) {
        clearTimeout(filterDebounceTimer);
        filterDebounceTimer = null;
      }
      _filterPreviewPendingPromise = null;
      const img = new Image();
      img.onload = () => {
        if (seq !== _filterPreviewSeq || rawUploadDataUrl !== srcSnap) return;
        const canvas = document.createElement('canvas');
        canvas.width = img.height;
        canvas.height = img.width;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((deg * Math.PI) / 180);
        ctx.drawImage(img, -img.width / 2, -img.height / 2);
        rawUploadDataUrl = canvas.toDataURL('image/jpeg', 0.96);
        uncroppedOriginalDataUrl = rawUploadDataUrl;
        const sizeTag = document.getElementById('detectedSizeTag');
        if (sizeTag) sizeTag.textContent = `💎 ${classifyChekiDimension(canvas.width, canvas.height)}`;
        applyImageFilterPreview(true);
      };
      img.src = srcSnap;
    }

    function checkImageIsLandscape(dataUrl) {
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img.naturalWidth > img.naturalHeight * 1.05);
        img.onerror = () => resolve(false);
        img.src = dataUrl;
      });
    }

    async function saveCard() {
      if (_isSavingCard) return false;
      _isSavingCard = true;
      window._lastSaveCardSucceeded = false;

      const mainSaveBtn = document.getElementById('mainSaveCardBtn') || document.querySelector('#editCardModal button[onclick="saveCard()"]');
      const nextSaveBtn = document.getElementById('saveAndNextCardBtn');
      const prevMainDisabled = mainSaveBtn ? Boolean(mainSaveBtn.disabled) : false;
      const prevNextDisabled = nextSaveBtn ? Boolean(nextSaveBtn.disabled) : false;
      if (mainSaveBtn) mainSaveBtn.disabled = true;
      if (nextSaveBtn) nextSaveBtn.disabled = true;

      try {
        if (typeof _editHydratePromise !== 'undefined' && _editHydratePromise) {
          try { await _editHydratePromise; } catch (_) {}
        }
        if (filterDebounceTimer && typeof window.applyImageFilterPreview === 'function') {
          await window.applyImageFilterPreview(true);
        } else if (_filterPreviewPendingPromise) {
          await _filterPreviewPendingPromise;
        }

        if (!currentUploadDataUrl) {
          alert('請先拍攝或選擇一張拍立得相片！');
          return false;
        }
        const fallbackMem = (typeof userOshiProfile !== 'undefined' && userOshiProfile?.defaultOshi) || (typeof window.t === 'function' ? window.t('binder.unnamed') : '未命名');
        const member = document.getElementById('cardMemberInput').value.trim() || fallbackMem;
        const date = document.getElementById('cardDateInput').value;
        const locationName = document.getElementById('cardLocationInput').value.trim();
        const chosenAlbums = [...editingSelectedAlbums];
        const note = document.getElementById('cardNoteInput').value;
        const isLandscape = await checkImageIsLandscape(currentUploadDataUrl);
        const filterConfig = getCurrentFilterConfig();
        const hasDistinctBase = !isNeutralFilterConfig(filterConfig) && Boolean(rawUploadDataUrl) && rawUploadDataUrl !== currentUploadDataUrl;
        const effectiveFilterConfig = hasDistinctBase ? filterConfig : createNeutralFilterConfig();
        const resolvedTags = (typeof editingChekiTags !== 'undefined' && editingChekiTags) ? [...editingChekiTags] : null;
        const resolvedRemasterMode = typeof _remasterMode !== 'undefined' ? (_remasterMode || 0) : null;

        const priceInputEl = document.getElementById('cardPriceAmountInput');
        const hasPriceInput = Boolean(priceInputEl);
        const rawPriceStr = hasPriceInput ? (priceInputEl.value ?? '').trim() : '';
        const parsedPriceAmount = Number(rawPriceStr);
        const hasValidPrice = hasPriceInput && rawPriceStr !== '' && !Number.isNaN(parsedPriceAmount) && parsedPriceAmount >= 0;
        const rawCurrency = document.getElementById('cardPriceCurrencySelect')?.value === 'HKD' ? 'HKD' : 'JPY';

        if (locationName && typeof editingLat !== 'number') {
          const match = PRESET_VENUES.find(v => v.name.toLowerCase().includes(locationName.toLowerCase()));
          if (match) {
            editingLat = match.lat;
            editingLng = match.lng;
          }
        }

        if (editingCardId) {
          const idx = cards.findIndex(c => c.id === editingCardId);
          if (idx > -1) {
            const prevCard = cards[idx];
            const nextCard = {
              ...prevCard,
              member, date, note,
              locationName,
              lat: editingLat,
              lng: editingLng,
              image: currentUploadDataUrl,
              filterConfig: effectiveFilterConfig,
              isLandscape,
              backColor: selectedBackColor,
              chekiTags: resolvedTags !== null ? resolvedTags : (Array.isArray(prevCard.chekiTags) ? prevCard.chekiTags : []),
              isRemastered: resolvedRemasterMode !== null ? resolvedRemasterMode > 0 : Boolean(prevCard.isRemastered),
              remasterMode: resolvedRemasterMode !== null ? resolvedRemasterMode : (prevCard.remasterMode || 0)
            };
            if (hasDistinctBase) {
              nextCard.baseImage = rawUploadDataUrl;
            } else {
              delete nextCard.baseImage;
            }
            delete nextCard.uncroppedImage;
            delete nextCard.preRemasterOriginal;
            if (hasPriceInput) {
              if (hasValidPrice) {
                nextCard.priceAmount = parsedPriceAmount;
                nextCard.priceCurrency = rawCurrency;
              } else {
                delete nextCard.priceAmount;
                delete nextCard.priceCurrency;
              }
            }
            setCardAlbums(nextCard, chosenAlbums);
            cards[idx] = nextCard;
            const savedOk = await saveCardToDB(cards[idx]);
            if (!savedOk) {
              cards[idx] = prevCard;
              return false;
            }
          }
        } else {
          const defaultScale = (deskBgConfig.defaultCardScale || 100) / 100;
          const nextId = Math.max(Date.now(), cards.reduce((m, c) => Math.max(m, Number(c.id) || 0), 0) + 1);
          const nowTs = Date.now();
          const newCard = {
            id: nextId,
            createdAt: nowTs,
            member, date, note,
            locationName,
            lat: editingLat,
            lng: editingLng,
            image: currentUploadDataUrl,
            filterConfig: effectiveFilterConfig,
            isLandscape,
            backColor: selectedBackColor,
            fav: false,
            deskX: 30 + (cards.length * 35) % 160,
            deskY: 30 + (cards.length * 45) % 180,
            deskRot: (cards.length % 2 === 0 ? 1 : -1) * 6,
            deskScale: defaultScale,
            deskZ: cards.length + 1,
            deskFlipped: false,
            chekiTags: resolvedTags !== null ? resolvedTags : [],
            isRemastered: resolvedRemasterMode !== null ? resolvedRemasterMode > 0 : false,
            remasterMode: resolvedRemasterMode !== null ? resolvedRemasterMode : 0
          };
          if (hasDistinctBase) {
            newCard.baseImage = rawUploadDataUrl;
          }
          if (hasValidPrice) {
            newCard.priceAmount = parsedPriceAmount;
            newCard.priceCurrency = rawCurrency;
          }
          setCardAlbums(newCard, chosenAlbums);
          cards.unshift(newCard);
          const savedOk = await saveCardToDB(newCard);
          if (!savedOk) {
            if (cards[0] === newCard) cards.shift();
            else cards = cards.filter(c => c !== newCard);
            return false;
          }
        }

        window._lastSaveCardSucceeded = true;
        closeEditModal();
        updateHeaderStats();
        renderSearchQuickTags();
        renderCurrentTab();
        return true;
      } finally {
        _isSavingCard = false;
        if (mainSaveBtn) mainSaveBtn.disabled = prevMainDisabled;
        if (nextSaveBtn) nextSaveBtn.disabled = prevNextDisabled;
      }
    }

    // --- BACKUP & RESTORE ---
    function openBackupModal() {
      updateHeaderStats();
      document.getElementById('backupModal').classList.remove('hidden');
    }

    function closeBackupModal() {
      document.getElementById('backupModal').classList.add('hidden');
    }

    async function exportAllData() {
      const chunkSize = 25;
      const blobParts = ['{"cards":['];
      for (let i = 0; i < cards.length; i += chunkSize) {
        const end = Math.min(cards.length, i + chunkSize);
        const batchParts = [];
        for (let j = i; j < end; j++) {
          const c = cards[j];
          const fullImg = c.image || (typeof window.getCardFullImage === 'function' ? await window.getCardFullImage(c, { bypassLru: true }) : '');
          const exportCard = { ...c, image: fullImg };
          delete exportCard.hasExternalImage;
          delete exportCard.imageSig;
          delete exportCard.cloudImageSig;
          delete exportCard.imageBytes;
          delete exportCard.hasBaseImage;
          delete exportCard.redundantBytes;
          batchParts.push((j > 0 ? ',' : '') + JSON.stringify(exportCard));
        }
        blobParts.push(new Blob([batchParts.join('')]));
      }
      blobParts.push('],"albums":', JSON.stringify(albums));
      blobParts.push(',"deskBgConfig":', JSON.stringify(deskBgConfig));
      blobParts.push(',"customChekiTags":', JSON.stringify(typeof customChekiTags !== 'undefined' ? customChekiTags : []));
      blobParts.push(',"cheerEvents":', JSON.stringify(typeof cheerEvents !== 'undefined' ? cheerEvents : []));
      blobParts.push(',"cheerTopics":', JSON.stringify(typeof cheerTopics !== 'undefined' ? cheerTopics : []));
      blobParts.push(',"exportedAt":', JSON.stringify(new Date().toISOString()), '}');
      const blob = new Blob(blobParts, { type: 'application/json' });
      const fname = `ChekiPocket_Backup_${getLocalDateISO()}.json`;
      if (window.ChekiNative?.isNative?.()) {
        window.ChekiNative.exportOrShareFile({ blob, filename: fname, title: fname });
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fname;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function importAllData(e) {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          const importedCards = Array.isArray(parsed) ? parsed : (parsed.cards || parsed.chekis || []);
          const importedAlbums = Array.isArray(parsed.albums) ? parsed.albums : [];

          if (parsed.deskBgConfig && typeof parsed.deskBgConfig === 'object') {
            deskBgConfig = { ...deskBgConfig, ...parsed.deskBgConfig };
            await saveDeskBgConfigToDB();
          }

          // 1. 還原自訂標籤清單 (customChekiTags)
          if (Array.isArray(parsed.customChekiTags) && typeof customChekiTags !== 'undefined') {
            parsed.customChekiTags.forEach(tagObj => {
              if (tagObj && tagObj.id && !customChekiTags.some(t => t.id === tagObj.id)) {
                customChekiTags.push(tagObj);
              }
            });
            if (typeof saveCustomTagsToDB === 'function') saveCustomTagsToDB();
          }

          // 2. 還原應援倒數行程與特典會話題備忘錄 (cheerEvents & cheerTopics)
          if (Array.isArray(parsed.cheerEvents) && parsed.cheerEvents.length > 0 && typeof cheerEvents !== 'undefined') {
            cheerEvents = parsed.cheerEvents;
          }
          if (Array.isArray(parsed.cheerTopics) && typeof cheerTopics !== 'undefined') {
            cheerTopics = parsed.cheerTopics;
          }
          if (typeof saveCheerDataToDB === 'function') saveCheerDataToDB();
          if (typeof updateCountdownDisplays === 'function') updateCountdownDisplays();

          const incomingLegacyBudget = (parsed.oshiBudgetState && typeof parsed.oshiBudgetState === 'object')
            ? parsed.oshiBudgetState
            : (parsed.userOshiProfile && parsed.userOshiProfile.oshiLedger ? parsed.userOshiProfile.oshiLedger : null);
          if (incomingLegacyBudget && typeof window.restoreOshiBudgetFromPayload === 'function') {
            await window.restoreOshiBudgetFromPayload(incomingLegacyBudget, false);
          }

          let legacyPcCount = 0;
          const legacyPcList = Array.isArray(parsed.photocardSeries)
            ? parsed.photocardSeries
            : (Array.isArray(parsed.seriesList) ? parsed.seriesList : []);
          if (legacyPcList.length > 0 && window.PCApp && typeof window.PCApp.saveSeries === 'function') {
            for (const s of legacyPcList) {
              if (s && s.id && Array.isArray(s.slots)) {
                await window.PCApp.saveSeries(s);
                legacyPcCount++;
              }
            }
          }

          for (const alb of importedAlbums) {
            if (alb && !albums.includes(alb)) albums.push(alb);
          }

          let count = 0;
          const pendingBatch = [];
          const flushImportBatch = async () => {
            if (pendingBatch.length === 0) return;
            const slice = pendingBatch.splice(0, pendingBatch.length);
            if (typeof window.saveCardsBatchToDB === 'function') {
              await window.saveCardsBatchToDB(slice, { skipLru: true });
            } else {
              for (const sc of slice) await saveCardToDB(sc);
            }
          };

          for (const raw of importedCards) {
            const rawAlbs = Array.isArray(raw.albums) && raw.albums.length > 0
              ? raw.albums
              : [raw.album || albums[0] || '預設相簿'];

            const imgStr = raw.image || raw.img || raw.dataUrl || '';
            const rawTags = Array.isArray(raw.chekiTags)
              ? raw.chekiTags
              : (Array.isArray(raw.tags) ? raw.tags : []);

            const hasDistinctRawBase = Boolean(raw.baseImage && typeof raw.baseImage === 'string' && raw.baseImage !== imgStr);

            // 精簡保留擴充欄位，避免冗餘重複 baseImage / uncroppedImage / preRemasterOriginal 與二次套用濾鏡
            const normalized = {
              ...raw,
              id: raw.id || (Date.now() + Math.floor(Math.random() * 100000)),
              createdAt: raw.createdAt || Date.now(),
              member: raw.member || raw.idol || raw.name || (typeof window.t === 'function' ? window.t('binder.unnamed') : '未命名'),
              date: raw.date || getLocalDateISO(),
              locationName: raw.locationName || raw.location || '',
              lat: typeof raw.lat === 'number' ? raw.lat : null,
              lng: typeof raw.lng === 'number' ? raw.lng : null,
              note: raw.note || raw.memo || '',
              image: imgStr,
              filterConfig: hasDistinctRawBase ? (raw.filterConfig || createNeutralFilterConfig()) : createNeutralFilterConfig(),
              isLandscape: Boolean(raw.isLandscape),
              backColor: raw.backColor || '#60A5FA',
              fav: Boolean(raw.fav || raw.favorite),
              deskX: typeof raw.deskX === 'number' ? raw.deskX : 45 + (count * 35) % 150,
              deskY: typeof raw.deskY === 'number' ? raw.deskY : 45 + (count * 45) % 170,
              deskRot: typeof raw.deskRot === 'number' ? raw.deskRot : (count % 2 === 0 ? 5 : -5),
              deskScale: raw.deskScale || 1,
              deskZ: raw.deskZ || (count + 1),
              deskFlipped: Boolean(raw.deskFlipped),
              chekiTags: rawTags
            };
            if (hasDistinctRawBase) {
              normalized.baseImage = raw.baseImage;
            } else {
              delete normalized.baseImage;
            }
            delete normalized.uncroppedImage;
            delete normalized.preRemasterOriginal;

            setCardAlbums(normalized, rawAlbs);
            getCardAlbums(normalized).forEach(a => {
              if (a && !albums.includes(a)) albums.push(a);
            });

            if (normalized.image) {
              pendingBatch.push(normalized);
              count++;
              if (pendingBatch.length >= 25) await flushImportBatch();
            }
          }
          await flushImportBatch();

          await saveAlbumsToDB();
          await loadDataFromDB();
          if (typeof syncFastCacheToLocalStorage === 'function') syncFastCacheToLocalStorage();
          if (legacyPcCount > 0 && window.PCApp && typeof window.PCApp.loadSeriesList === 'function') {
            await window.PCApp.loadSeriesList();
            if (window.PCApp.state.mode === 'pc' && document.getElementById('pcDexRoot')) window.PCApp.renderDex();
          }
          closeBackupModal();
          e.target.value = '';
          alert(`✅ 成功匯入還原 ${count} 張拍立得${legacyPcCount > 0 ? ` · ${legacyPcCount} 套小卡圖鑑` : ''}（含所有類型標籤、相簿與設定）！`);
        } catch (err) {
          alert('❌ 備份檔案格式不正確，請確認選取的是 .json 備份檔！');
        }
      };
      reader.readAsText(file);
    }
